# InterviewDost Career Studio

A standalone local-demo rebuild of the ATS mini-project with a React website and a Python API. It does not use Streamlit, and it does not modify the existing InterviewDost or Streamlit projects.

## What is included

- Resume PDF checks combining local Sentence-BERT semantic similarity, skill/keyword overlap, experience evidence, and common-section structure.
- Bulk PDF comparison for up to 20 resumes using local Sentence-BERT semantic ranking.
- Read-only public GitHub profile and repository insights.
- Adaptive practice interviews guided by role expertise, problem-solving, ownership, and collaboration competencies.
- Evidence-grounded interview scorecards with exact transcript excerpts; local fallback scoring is explicitly labeled as a checklist, not a hiring prediction.
- Dashboard, industry tips, and saved history in a local SQLite database.
- Live Deepgram microphone transcription and spoken interviewer questions, with silence-based turn end, editable transcripts, and an interrupt control; the permanent key stays on the backend.
- Interview follow-ups only when an answer is unclear; otherwise the interview moves to a new competency.

## Run on Windows

Open two PowerShell terminals.

### 1. Configure and start the Python backend

```powershell
cd C:\Users\VIVEK\OneDrive\Desktop\ATS-Resume-Checker-Web\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env and add your API keys as needed.
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The API health check and interactive API docs are at `http://127.0.0.1:8000/api/health` and `http://127.0.0.1:8000/docs`.

### 2. Start the React website

```powershell
cd C:\Users\VIVEK\OneDrive\Desktop\ATS-Resume-Checker-Web\frontend
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`).

## API configuration

`backend/.env.example` lists available settings. Copy it to `backend/.env`:

- `API_KEY`: OpenRouter key for generated resume suggestions, adaptive questions, GitHub insights, and interview scoring. Resume semantic scoring does not require this key; its Sentence-BERT model runs locally.
- `OPENROUTER_MODEL`: optional OpenRouter model override.
- `DEEPGRAM_API_KEY`: optional Deepgram key for live voice. Use a Member-level key with `usage:write`; microphone audio is streamed during the answer and submitted when you select **Finish answer**. The interviewer reads questions aloud. Voice can be skipped and answers typed when the key is absent.
- `GITHUB_TOKEN`: optional GitHub token to increase public API rate limits. Public profile lookup needs no write access.
- `INTERVIEWDOST_DB_PATH`: optional local SQLite path.
- `FRONTEND_ORIGIN`: optional comma-separated local website origins for API CORS; defaults to `http://127.0.0.1:5173,http://localhost:5173`.

The first resume analysis downloads `sentence-transformers/all-MiniLM-L6-v2` and caches it locally. That first use requires internet access; later embedding and semantic comparison run locally. The resume text is not sent to an external embeddings API. If `API_KEY` is configured, resume/job-description text may still be sent to OpenRouter for AI-written resume suggestions, and interview/GitHub context may be sent for their corresponding generated insights.

Do not commit `backend/.env`, paste API keys into the website, or send keys in chat. Revoke any key that has been exposed and configure a newly rotated key only in `backend/.env`.

## Demo limits

This app is designed for a trusted local machine: the profile name is a local history label, not authentication. SQLite stores score reports and interview transcripts. Resume text and interview job/GitHub context are held in backend memory only while an interview is active; they are not saved to SQLite and are discarded when the interview finishes or the backend restarts. ATS analysis saves its feedback and keyword summary, not the uploaded PDF text. If an AI key is configured, supplied text is sent to OpenRouter; if live voice is configured, microphone audio is sent to Deepgram for transcription. Do not expose this demo directly to the public internet.

The individual resume score combines 50% skill/keyword match, 20% semantic similarity, 20% experience fit when explicit years can be measured, and 10% resume structure. If experience cannot be measured reliably, that component is omitted and the remaining weights are renormalized. The score is an estimate, not a hiring decision. Experience fit uses explicitly stated years; employment date ranges are not calculated. Image-only PDFs need OCR before their text can be analyzed.
