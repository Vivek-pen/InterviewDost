import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app import store
from app.analysis import (
    ats_summary,
    estimate_experience_match,
    extract_pdf_text,
    industry_for,
    score_resume,
)
from app.semantic import semantic_similarity
from app.services import (
    first_question,
    generate_github_analysis,
    github_context,
    github_profile,
    interview_plan,
    next_question,
    openrouter_chat,
    semantic_resume_comparison,
    score_interview,
)

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
store.initialize()

app = FastAPI(title="InterviewDost ATS Demo API", version="1.0.0")
ACTIVE_CONTEXT: dict[str, dict[str, object]] = {}
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv(
        "FRONTEND_ORIGIN",
        "http://127.0.0.1:5173,http://localhost:5173",
    ).split(","),
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


class AnswerRequest(BaseModel):
    text: str = Field(min_length=1, max_length=12000)


class FinishRequest(BaseModel):
    pass


class GitHubRequest(BaseModel):
    username: str = Field(min_length=1, max_length=39)
    user_id: str = "demo:default"
    resume_text: str = ""
    job_description: str = ""


def _http_error(error):
    if isinstance(error, ValueError):
        raise HTTPException(status_code=400, detail=str(error))
    if isinstance(error, RuntimeError):
        raise HTTPException(status_code=502, detail=str(error))
    raise error


def _read_optional_resume(resume, resume_text):
    if resume is not None and resume.filename:
        content = resume.file.read(8 * 1024 * 1024 + 1)
        return extract_pdf_text(resume.filename, content)
    return resume_text.strip()[:30000]


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "ai_configured": bool(os.getenv("API_KEY")),
        "voice_configured": bool(os.getenv("DEEPGRAM_API_KEY")),
        "github_token_configured": bool(os.getenv("GITHUB_TOKEN")),
    }


@app.get("/api/dashboard/{user_id}")
def get_dashboard(user_id: str):
    return store.dashboard(user_id)


@app.get("/api/history/{user_id}")
def get_history(user_id: str):
    return store.history(user_id)


@app.delete("/api/history/{user_id}")
def clear_history(user_id: str):
    store.delete_history(user_id)
    return {"deleted": True}


@app.post("/api/ats/analyze")
def analyze_resume(
    user_id: str = Form("demo:default"),
    role_title: str = Form("Untitled role"),
    job_description: str = Form(...),
    resume: UploadFile = File(...),
):
    if not job_description.strip():
        raise HTTPException(status_code=400, detail="Add the job description before analyzing.")
    try:
        resume_text = _read_optional_resume(resume, "")
        semantic_score = semantic_similarity(job_description, resume_text)
        experience = estimate_experience_match(resume_text, job_description)
        report = score_resume(resume_text, job_description, semantic_score, experience)
        summary = ats_summary(report, role_title.strip() or "this role")
        generated = openrouter_chat(
            "You are a practical resume coach. Be concise, specific, truthful, and avoid inventing experience.",
            f"Review this resume for {role_title or 'the target role'}. Job description:\n"
            f"{job_description[:6000]}\nResume:\n{resume_text[:8000]}\n"
            f"Weighted score: {report['ats_score']}; skill match: {report['skill_score']}; "
            f"semantic match: {report['semantic_score']}; experience match: {report['experience_score']}; "
            f"structure: {report['structure_score']}; missing terms: "
            f"{', '.join(report['missing_keywords'][:20])}. "
            f"Experience assessment: {report['experience_note']}. "
            "Give 3 strengths, 3 specific improvements, and one short recommendation.",
        )
        if generated:
            summary = generated.strip()
        analysis_id = store.save_ats(
            user_id, role_title.strip() or "Untitled role",
            {**report, "summary": summary}, Path(resume.filename or "resume.pdf").name,
        )
        return {
            "id": analysis_id,
            "role_title": role_title.strip() or "Untitled role",
            "filename": Path(resume.filename or "resume.pdf").name,
            **report,
            "summary": summary,
            "industry": industry_for(resume_text),
            "ai_generated": bool(generated),
        }
    except (ValueError, RuntimeError) as error:
        _http_error(error)


@app.post("/api/ats/bulk")
def bulk_compare(
    job_description: str = Form(...),
    files: list[UploadFile] = File(...),
):
    if not job_description.strip():
        raise HTTPException(status_code=400, detail="Add the job description before comparing resumes.")
    if not files or len(files) > 20:
        raise HTTPException(status_code=400, detail="Upload between 1 and 20 PDF resumes.")
    results = []
    candidates = []
    for resume in files:
        try:
            resume_text = _read_optional_resume(resume, "")
            candidate_id = f"resume_{len(candidates) + 1}"
            candidates.append({"candidate_id": candidate_id, "text": resume_text})
            results.append({
                "candidate_id": candidate_id,
                "filename": Path(resume.filename or "resume.pdf").name,
            })
        except ValueError as error:
            results.append({"filename": Path(resume.filename or "resume.pdf").name, "error": str(error)})
    if candidates:
        try:
            semantic_results = semantic_resume_comparison(job_description, candidates)
        except RuntimeError as error:
            _http_error(error)
        semantic_by_id = {item["candidate_id"]: item for item in semantic_results}
        ranked = []
        for result in results:
            semantic = semantic_by_id.get(result.get("candidate_id"))
            if semantic:
                ranked.append({**result, **semantic})
        ranked.sort(key=lambda item: item["semantic_score"], reverse=True)
        for rank, result in enumerate(ranked, start=1):
            result["rank"] = rank
        results = ranked + [item for item in results if item.get("error")]
    return {"results": results}


@app.post("/api/github/analyze")
def analyze_github(request: GitHubRequest):
    try:
        profile = github_profile(request.username.strip())
        insights, ai_generated = generate_github_analysis(
            profile, request.resume_text, request.job_description,
        )
        public_profile = {
            **profile,
            "repos": [
                {key: value for key, value in repo.items() if key != "readme_excerpt"}
                for repo in profile.get("repos", [])
            ],
        }
        return {
            "profile": public_profile,
            "insights": insights,
            "ai_generated": ai_generated,
        }
    except (ValueError, RuntimeError) as error:
        _http_error(error)


@app.get("/api/industry/{industry}")
def industry_insights(industry: str):
    content = {
        "Technology": ["Programming languages", "Cloud platforms", "API design", "Testing", "Version control"],
        "Healthcare": ["Patient care", "Clinical systems", "Privacy compliance", "Care coordination", "Medical terminology"],
        "Finance": ["Financial analysis", "Risk management", "Regulatory compliance", "Forecasting", "Reporting"],
        "Marketing": ["Campaign analytics", "SEO/SEM", "Content strategy", "CRM tools", "Market research"],
        "Education": ["Instructional design", "Student assessment", "Curriculum development", "Learning technology", "Classroom management"],
        "Engineering": ["CAD tools", "Quality control", "Technical documentation", "Safety standards", "Project delivery"],
        "General": ["Communication", "Problem solving", "Project management", "Data analysis", "Continuous improvement"],
    }
    selected = industry if industry in content else "General"
    return {
        "industry": selected,
        "skills": content[selected],
        "tips": [
            "Use standard section headings and a clean, single-column layout.",
            "Mirror relevant job-description language naturally; never add skills you do not have.",
            "Quantify outcomes and describe your individual contribution.",
        ],
    }


@app.post("/api/interviews")
def start_interview(
    user_id: str = Form("demo:default"),
    role_title: str = Form(...),
    job_description: str = Form(""),
    github_username: str = Form(""),
    resume_text: str = Form(""),
    resume: UploadFile | None = File(None),
):
    role_title = role_title.strip()
    if not role_title:
        raise HTTPException(status_code=400, detail="Enter the role you want to practice.")
    try:
        candidate_resume = _read_optional_resume(resume, resume_text)
        github_data = github_profile(github_username.strip()) if github_username.strip() else None
        github_summary = github_context(github_data)
        if not (candidate_resume or job_description.strip() or github_summary):
            raise ValueError("Provide a resume, job description, or GitHub username to personalize the interview.")
        plan = interview_plan(role_title)
        question = first_question(
            role_title, job_description.strip(), candidate_resume, github_summary, plan,
        )
        interview_id = store.create_interview(
            user_id, role_title, "", "", "", github_username.strip(), question,
        )
        ACTIVE_CONTEXT[interview_id] = {
            "job_description": job_description.strip(),
            "resume_text": candidate_resume,
            "github_text": github_summary,
            "interview_plan": plan,
        }
        return {"id": interview_id, "role_title": role_title, "first_question": question, "github_profile": github_data}
    except (ValueError, RuntimeError) as error:
        _http_error(error)


@app.get("/api/interviews/{interview_id}")
def read_interview(interview_id: str):
    interview = store.get_interview(interview_id)
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    return interview


def _generate_next(interview_id):
    interview = store.get_interview(interview_id)
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    if interview["status"] != "in_progress":
        raise HTTPException(status_code=409, detail="This interview has already been completed.")
    if not interview["turns"] or interview["turns"][-1]["speaker"] != "candidate":
        raise HTTPException(status_code=409, detail="Submit an answer before requesting the next question.")
    try:
        interview.update(ACTIVE_CONTEXT.get(interview_id, {}))
        question = next_question(interview, interview["turns"])
        store.append_turn(interview_id, "interviewer", question)
        return {"question": question}
    except RuntimeError as error:
        _http_error(error)


@app.post("/api/interviews/{interview_id}/answer")
def submit_answer(interview_id: str, request: AnswerRequest):
    answer = request.text.strip()
    if not answer:
        raise HTTPException(status_code=400, detail="Enter or speak an answer before continuing.")
    interview = store.get_interview(interview_id)
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    if interview["status"] != "in_progress":
        raise HTTPException(status_code=409, detail="This interview has already been completed.")
    if interview["turns"] and interview["turns"][-1]["speaker"] == "candidate":
        raise HTTPException(status_code=409, detail="A follow-up question is pending. Retry it before sending another answer.")
    store.append_turn(interview_id, "candidate", answer)
    return _generate_next(interview_id)


@app.post("/api/interviews/{interview_id}/next")
def retry_next_question(interview_id: str):
    return _generate_next(interview_id)


@app.post("/api/interviews/{interview_id}/finish")
def finish_interview(interview_id: str, request: FinishRequest):
    interview = store.get_interview(interview_id)
    if interview is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    if interview["status"] != "in_progress":
        raise HTTPException(status_code=409, detail="This interview has already been completed.")
    if not any(turn["speaker"] == "candidate" for turn in interview["turns"]):
        raise HTTPException(status_code=400, detail="Answer at least one question before finishing.")
    try:
        interview.update(ACTIVE_CONTEXT.get(interview_id, {}))
        report = score_interview(interview, interview["turns"])
        store.complete_interview(interview_id, report)
        ACTIVE_CONTEXT.pop(interview_id, None)
        return {"report": report}
    except (RuntimeError, ValueError) as error:
        _http_error(error)


class SpeechRequest(BaseModel):
    text: str = Field(min_length=1, max_length=800)


@app.post("/api/voice/token")
def voice_token():
    api_key = os.getenv("DEEPGRAM_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="Live voice is not configured. Add DEEPGRAM_API_KEY to backend/.env.")
    import requests

    try:
        response = requests.post(
            "https://api.deepgram.com/v1/auth/grant",
            headers={"Authorization": f"Token {api_key}"},
            timeout=15,
        )
        response.raise_for_status()
        token = response.json().get("access_token")
    except (requests.RequestException, ValueError) as error:
        status = getattr(getattr(error, "response", None), "status_code", None)
        detail = "Deepgram rejected the key or the token request failed."
        if status == 403:
            detail = "Deepgram rejected the key. Use a Member-level key with usage:write permission."
        raise HTTPException(status_code=502, detail=detail) from error
    if not token:
        raise HTTPException(status_code=502, detail="Deepgram returned no temporary access token.")
    return {"access_token": token}


@app.post("/api/voice/speech")
def voice_speech(request: SpeechRequest):
    api_key = os.getenv("DEEPGRAM_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="Spoken interviewer audio is not configured.")
    import requests
    from fastapi.responses import Response

    try:
        response = requests.post(
            "https://api.deepgram.com/v1/speak",
            params={"model": "aura-2-thalia-en"},
            headers={"Authorization": f"Token {api_key}"},
            json={"text": request.text},
            timeout=30,
        )
        response.raise_for_status()
    except requests.RequestException as error:
        raise HTTPException(status_code=502, detail="Deepgram speech generation failed.") from error
    return Response(content=response.content, media_type="audio/mpeg")
