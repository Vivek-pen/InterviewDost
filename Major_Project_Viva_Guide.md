# InterviewDost Career Studio
## Major Project Technical and Viva Guide

**Document purpose:** Explain what the current application does, how it works under the hood, how it relates to the selected base paper, and how to discuss its results and limitations in a viva.

**Evidence basis:** This guide describes the source code in this workspace and the paper `JETNR2603398.pdf`. It does not attribute paper-only models or research results to this implementation.

---

## 1. Project in one minute

**InterviewDost Career Studio** is a web application for job seekers to check a resume against a job description, inspect public GitHub portfolio evidence, practice an adaptive interview by typing or speaking, and revisit saved results.

The browser frontend is a React and TypeScript single-page application. It sends HTTP requests to a Python FastAPI backend. The backend extracts selectable text from uploaded PDFs, calculates a transparent heuristic resume match score, calls configurable AI and third-party services for selected features, and stores history in a local SQLite database. For voice practice, the browser streams microphone audio to Deepgram for live transcription and receives spoken interviewer audio through a backend endpoint.

The application is an **interview-preparation and self-improvement tool**, not a hiring system. Its scores are estimates; they are not probabilities of being shortlisted and are not a substitute for human judgment.

### Short presentation script

> “InterviewDost Career Studio brings several job-preparation activities into one workflow. A user can compare a PDF resume with a job description, review public GitHub projects in the context of a role, and practice an interview that uses the role, resume, and portfolio context. Answers can be typed or spoken; spoken answers are transcribed live, and the next question is generated from the conversation. Resume checks and completed interview transcripts and scorecards can be reopened from local history. The application uses React and TypeScript in the browser, FastAPI in Python, SQLite for local persistence, and optional OpenRouter, GitHub, and Deepgram services. It is deliberately presented as a guidance tool rather than a hiring prediction engine.”

---

## 2. Problem, users, and objectives

### Problem addressed

Candidates commonly prepare through disconnected tools: a resume checker in one place, a question bank in another, and a portfolio review elsewhere. A static list of interview questions also cannot react to what a candidate has just said. This project makes those activities available in one career-preparation workspace and uses candidate-provided context to make the experience more relevant.

### Intended users

- Students and recent graduates preparing for placements.
- Job seekers tailoring a resume to a target position.
- Candidates who want to explain public projects more effectively.
- Users who want a low-friction practice interview with either typed or spoken answers.

### Objectives

1. Give a candidate a practical first-pass resume/job-description comparison.
2. Show matched and missing job-description terms rather than only a single number.
3. Use local Sentence-BERT embeddings for semantic resume scoring and shortlist ranking without sending resume text to an external embeddings API.
4. Use public repository evidence to make GitHub feedback more specific than generic portfolio advice.
5. Ask interview questions grounded in the role and available candidate context.
6. Clarify an answer only when it is unclear; otherwise move to another competency.
7. Support a live voice exchange and retain interview outcomes for later review.

---

## 3. What the application contains

| Area | User-facing purpose | Main behavior |
|---|---|---|
| Overview dashboard | See recent activity and progress | Shows counts and averages from saved resume checks and interview sessions. |
| Resume Studio | Review one resume or compare a shortlist | Extracts text from PDFs, combines local Sentence-BERT similarity with skill, experience, and structure signals, shows matched/missing terms, and can request practical AI feedback. Bulk mode ranks up to 20 resumes with the same local Sentence-BERT model. |
| GitHub Insights | Relate a public portfolio to a target role | Reads public profile/repository metadata and selected README excerpts; asks the AI service for repository-specific findings when available. |
| Voice Interview | Practice a role-specific conversation | Generates one question at a time, accepts text or streamed speech, clarifies genuinely vague answers, and produces a scorecard at completion. |
| My History | Reopen previous work | Opens saved resume insights and interview reports/transcripts; supports refresh and clearing the current local demo profile’s history. |
| Industry tips | Get general suggestions by industry | Backend maps a supplied industry name to a small built-in list of relevant skill topics and general resume tips. |

The navigation is implemented inside `App.tsx` using the browser History API. It is not based on React Router. Page URLs include `/`, `/resume`, `/github`, `/interview`, `/history`, and `/interview/{id}`. The application responds to browser Back/Forward events and supports direct interview URLs while the API can retrieve that interview.

---

## 4. System architecture

```mermaid
flowchart LR
    U[Candidate in browser]
    FE[React + TypeScript UI]
    API[FastAPI REST API]
    ANALYSIS[Resume analysis]
    SERVICES[AI and external-service adapters]
    DB[(SQLite)]
    OR[OpenRouter model API]
    GH[GitHub public REST API]
    DG[Deepgram live STT and TTS]

    U <--> FE
    FE <-->|JSON / multipart HTTP| API
    API --> ANALYSIS
    API --> SERVICES
    API <--> DB
    SERVICES <-->|Prompts and structured responses| OR
    SERVICES <-->|Public profile, repos, README| GH
    FE <-->|Temporary token + streamed audio WebSocket| DG
    API <-->|Speech synthesis request / MP3 response| DG
```

### Architectural layers

1. **Presentation layer:** React pages and components render forms, reports, transcript turns, charts, navigation, and responsive UI.
2. **Client communication layer:** `frontend/src/api.ts` defines API URL selection, typed response shapes, JSON error handling, and multipart form construction.
3. **Application/API layer:** FastAPI routes validate inputs, coordinate analysis/services, handle workflow state, and convert expected failures to HTTP responses.
4. **Domain/service layer:** Python modules extract and score resume text, generate prompts, access providers, validate structured model responses, and build fallbacks.
5. **Persistence layer:** SQLite records resume-analysis history, interview records, conversation turns, and completion scorecards.
6. **External integration layer:** Optional OpenRouter for generated suggestions/questions/feedback, GitHub REST API for public portfolio data, and Deepgram for live speech transcription and spoken questions. Sentence-BERT inference is local.

### Main code components

| File | Responsibility |
|---|---|
| `frontend/src/main.tsx` | Browser entry point. Mounts the React application and imports shared styles. |
| `frontend/src/App.tsx` | Navigation, URL routes, dashboard, resume workflow, GitHub workflow, interview setup, history views, theme/profile state, and API health/error handling. |
| `frontend/src/api.ts` | API base URL, TypeScript data contracts, `fetch` wrapper, error extraction, and `FormData` helper. |
| `frontend/src/components/InterviewRoom.tsx` | Loads the interview, renders turns, submits answers, controls live microphone/WebSocket lifecycle, plays spoken questions, and displays the completion report. |
| `frontend/src/components/FormattedText.tsx` | Renders common headings, lists, emphasis, and inline code from generated Markdown-like text as structured React elements. |
| `backend/app/main.py` | FastAPI application, CORS configuration, routes, request validation, orchestration, in-memory active interview context, voice-token creation, and speech synthesis. |
| `backend/app/analysis.py` | PDF text extraction, keyword extraction, ATS-style scoring, industry classification, and deterministic fallback summary. |
| `backend/app/semantic.py` | Lazy-loaded local Sentence-BERT model, overlapping token chunking, and cosine semantic similarity. |
| `backend/app/services.py` | OpenRouter calls, local semantic bulk comparison, GitHub lookup/insights, interview question generation, and interview scoring. |
| `backend/app/store.py` | SQLite schema creation, database connections, history persistence, dashboard aggregation, interview turns, and deletion. |
| `backend/tests/` | Backend tests for analysis, provider behavior, question generation, GitHub specificity, semantic ranking, and SQLite history. |
| `frontend/src/*.test.tsx` | Frontend tests for routes, history, formatted generated content, and interview UI/voice behavior. |

---

## 5. Technology stack

### Frontend

- **React 19** and **React DOM 19:** component-based UI and rendering.
- **TypeScript ~5.7.2:** static types for app state, API payloads, reports, and UI components.
- **Vite 6:** development server and production bundler; configured for `127.0.0.1:5173`.
- **Tailwind CSS 4** with its Vite plugin and **daisyUI 5:** utility styling and component/theme support.
- **Lucide React:** interface icons.
- **Vitest 5**, **Testing Library**, and **jsdom:** frontend tests in a simulated DOM.
- **Browser APIs:** History API, `localStorage`, `getUserMedia`, `MediaRecorder`, WebSocket, and Web Audio `AudioContext`.

### Backend

- **Python 3.11 in the current project environment** (the README’s setup uses a normal Python virtual environment).
- **FastAPI:** HTTP API framework and request handling.
- **Uvicorn:** ASGI development server.
- **Pydantic:** validates JSON request bodies and field constraints.
- **python-multipart:** accepts multipart form data and file uploads.
- **PyPDF2:** extracts selectable text from PDF pages.
- **sentence-transformers:** runs the `sentence-transformers/all-MiniLM-L6-v2` Sentence-BERT model locally; its PyTorch/Transformers dependencies are installed transitively.
- **python-dotenv:** loads backend environment settings.
- **requests:** outbound HTTP calls to OpenRouter, GitHub, and Deepgram.
- **SQLite via Python’s standard library `sqlite3`:** persistent local history; no separate DB server is needed.

### External services and models

- **OpenRouter:** optional AI service for generated resume suggestions, interview questions, GitHub portfolio insights, and interview feedback. It is not used for semantic resume scores or bulk ranking. The code’s default model identifier is `openai/gpt-4o-mini`; `OPENROUTER_MODEL` can override it.
- **GitHub REST API:** public account and repository metadata, with an optional token for higher API rate limits.
- **Deepgram:** optional live streaming speech-to-text using the `nova-3` model, plus spoken interviewer questions using the `aura-2-thalia-en` model.

The project uses a pretrained Sentence-BERT model for local embeddings, but does not train or fine-tune it. It does **not** include a local Ollama runtime, Faster Whisper, DeepFace, LightGBM, or an emotion classifier. Those are discussed in the base paper, but are not part of this application’s current code path.

---

## 6. Module behavior and workflows

### 6.1 Startup and health checks

1. The backend loads the settings file from the backend directory.
2. It initializes the SQLite tables when the FastAPI application starts.
3. The frontend requests `GET /api/health`.
4. The health endpoint reports service availability and boolean indicators for whether AI, voice, and GitHub-token configuration exists. It does not return the key values.
5. The frontend also loads the user’s dashboard and saved history.

The Vite development server and FastAPI server are separate processes. The configured CORS origins allow the local frontend to call the local API. `VITE_API_URL` can override the frontend API base URL.

### 6.2 Single resume check

1. The user enters an optional role title, a job description, and a PDF (maximum 8 MiB).
2. The browser sends a multipart `POST /api/ats/analyze` request with the PDF and form fields.
3. The backend verifies that the job description is not blank and that the file is a PDF within the size limit.
4. `PyPDF2` extracts selectable text from each PDF page. An empty/image-only PDF is rejected; OCR is not implemented.
5. The deterministic analysis code extracts up to 30 frequent relevant terms from the job description, checks for those terms in resume text, and looks for common section names.
6. Local Sentence-BERT embeds the job description and resume and calculates a semantic similarity score. The model is loaded lazily and cached locally after its first download.
7. An experience estimator compares explicit numeric years in the job description and resume. If either is missing, experience is marked unavailable and the remaining score weights are renormalized.
8. The backend combines skill, semantic, experience-when-available, and structure scores. If OpenRouter is configured, it separately asks for strengths, specific improvements, and a short recommendation. The prompt instructs the model not to invent experience. Without an AI key, a deterministic summary is used.
9. The backend saves score components, keywords, summary, role, filename, and timestamp to SQLite; it does not save the uploaded PDF text.
10. The frontend renders the report and refreshes dashboard/history data.

### 6.3 Bulk semantic resume comparison

1. The user selects a job description and between 1 and 20 PDF files.
2. The API extracts each resume and applies the same locally cached Sentence-BERT model to the resume and job description.
3. Text is split into overlapping 220-token chunks with 30-token overlap so longer resumes are not reduced to the transformer's first input window.
4. Each job-description chunk is compared with all resume chunks; the best cosine similarity for each job chunk is averaged and converted to a 0–100 estimate.
5. The backend sorts by semantic score. The UI displays rank and semantic score only; it does not display explanations or keyword-match sub-scores.

Bulk resume text stays on the local backend for semantic ranking; no OpenRouter key or AI-provider consent checkbox is required. Internet access is required the first time the model is downloaded. If the model cannot load, the API returns an explicit error instead of silently falling back to keyword matching.

### 6.4 GitHub portfolio review

1. The user supplies a GitHub username and optionally a resume summary and target job description.
2. The backend validates the username format and calls GitHub’s public user and repository endpoints.
3. It sorts repository results by stars and update time, calculates language and aggregate repository facts, and requests README data for the top three repositories. Up to ten repository summaries are returned to the app.
4. When an AI provider is available, the backend asks for findings tied to exact repository names and supplied README/description/topic evidence. The prompt treats repository text as untrusted input and forbids unsupported praise, criticism, and inference from popularity.
5. If the first generated response is generic, the code retries once. If the response remains non-specific, or AI is unavailable, the app returns a factual portfolio snapshot rather than generic AI claims.
6. The frontend displays the profile snapshot, selected public repositories, and portfolio notes. Public repository links open the source GitHub pages.

This is a public-data review, not a source-code security audit or a full static analysis of the repositories.

### 6.5 Interview setup and question generation

1. The user enters a role title and at least one context source: job description, resume PDF/text, or GitHub username.
2. The backend extracts the PDF if present, optionally reads GitHub context, and constructs a four-part interview plan: role expertise, problem solving, ownership/execution, and collaboration.
3. The opening-question prompt receives the plan and supplied role context. The result is checked to ensure it is a single complete question; invalid model output is replaced with a deterministic role/context-based question.
4. The interview record and first interviewer turn are saved in SQLite.
5. The plan and remaining job/resume/GitHub context are held in the backend’s in-memory `ACTIVE_CONTEXT` map while that interview is active; they are not persisted as interview inputs.

### 6.6 Answer-aware interview loop

1. The candidate types or speaks an answer.
2. For typed answers, the frontend sends JSON to `POST /api/interviews/{id}/answer`.
3. The backend checks that the interview exists, is still active, and is waiting for a candidate answer. It stores the candidate turn.
4. The question-generation service receives the role context, four-part competency plan, and recent conversation. It requests a structured JSON decision (`kind`, `competency`, and `question`), and instructs the model to clarify only genuinely unclear answers rather than repeatedly requesting more detail.
5. The backend validates the decision and the question shape. If AI is unavailable or its output is invalid, deterministic fallback questions cover role-oriented areas. The fallback avoids repeating an already-asked question and does not issue another clarification immediately after one has already been asked.
6. The interviewer question is stored as the next turn. The frontend refreshes the transcript and displays the question.
7. If generation fails after the candidate answer was stored, the UI can retry `POST /api/interviews/{id}/next`.

The backend rejects invalid interview transitions with appropriate errors (for example, answering after completion or requesting another question before answering).

### 6.7 Live two-way voice exchange

1. The user selects **Start live voice** and grants microphone permission.
2. The browser requests `POST /api/voice/token`. The backend uses its permanent Deepgram key to request a temporary access token and returns the temporary token to the browser.
3. The browser opens a secure WebSocket connection to Deepgram’s live listening endpoint using the temporary token.
4. `MediaRecorder` captures microphone input in short chunks (250 ms timeslices in the current component). The browser streams those chunks over the WebSocket; it does not first upload a completed audio file.
5. Deepgram sends interim and final transcript results. The UI shows the live transcript. A Deepgram speech-final/utterance-end event followed by 1.8 seconds of silence stops the current recording; the candidate can also end it manually.
6. The browser finalizes the stream and presents the transcript in an editable text box. The candidate must review and submit it; the text goes through the same answer endpoint as typed input. A no-speech result restarts listening instead of submitting an empty answer.
7. The API generates the next question. The browser requests `POST /api/voice/speech`; the backend sends the question to Deepgram text-to-speech and returns MP3 audio.
8. The browser plays the response with Web Audio. The candidate can interrupt playback with a control, after which microphone capture resumes. Playback requests can be aborted, and socket errors stop local audio/microphone resources and leave typed answers available.

The live voice feature is optional. If the voice key is not configured or the browser does not grant microphone permission, the user can type answers instead. The application stops the recorder, WebSocket, microphone tracks, timers, pending TTS requests, and audio resources when voice stops or the interview component unmounts.

**Architecture limit:** this is a sequential, half-duplex voice flow, not a fully real-time conversational audio model. It uses streaming speech recognition and generated speech playback, but the interviewer waits for the candidate to submit a reviewed transcript; interruption is an explicit button, not automatic voice-activity barge-in. TTS is downloaded as a complete audio response before playback.

### 6.8 Interview completion and saved history

1. The candidate must answer at least one question before finishing.
2. With the AI provider configured, the backend requests technical/role relevance, problem-solving, and communication scores, strengths, improvements, summary, and exact transcript excerpts supporting observations. It verifies each cited excerpt exists in candidate turns and recomputes the overall score as `40% technical + 35% problem solving + 25% communication`.
3. Model scores are bounded to 0–100; malformed or transcript-ungrounded model feedback returns an explicit error instead of being presented as valid feedback. Accent, vocal traits, grammar fluency, and speaking speed are explicitly excluded from the rubric.
4. If the AI provider is unavailable, a clearly labeled local evidence checklist uses detectable role terms, technical concepts, investigation/decision/outcome cues, and answer-structure markers. This is not qualitative coaching or a hiring prediction; it does not derive scores from answer length.
5. Score basis and available transcript evidence are displayed with the report and saved in SQLite. The in-memory interview context is cleared after successful completion.
6. The history page can reopen the full transcript, scorecard, score basis, and available evidence by requesting the interview detail endpoint. Resume history stores feedback and score details, but not the original resume text.

### 6.9 Dashboard, profile, routing, and presentation

- The demo profile name is kept in browser `localStorage`; it is used to derive a demo history identifier, not to authenticate a person.
- The dashboard counts saved resume checks and interview sessions and computes average scores from SQLite rows.
- The browser `History API` supports page navigation, direct interview paths, and Back/Forward navigation.
- The light/dark theme selection is kept in `localStorage`.
- Generated AI Markdown-like output is rendered through the shared formatted-text component to avoid exposing raw Markdown symbols as unformatted text.
- Sidebar, profile popover, responsive navigation, loading states, and explicit error/retry displays are part of the shared shell.

---

## 7. Scoring, rules, and measured limits

### 7.1 Resume score formula

The current resume score is a transparent weighted estimate, not a trained ATS model or hiring prediction:

1. Extract up to 30 frequent terms from the job description after removing a built-in stop-word list.
2. Search for each term in the resume using a word-boundary expression that tolerates simple plural endings.
3. Compute:

   `keyword_score = round(100 × matched_terms ÷ extracted_terms)`

   If no terms are extracted, the keyword score is 0.
4. Calculate semantic similarity using the local Sentence-BERT model. Text is split into overlapping 220-token chunks with 30-token overlap. For each job-description chunk, the best cosine similarity across resume chunks is retained; the average is clamped to 0–100.
5. Estimate experience fit only when the job description states a numeric years-of-experience requirement and the resume states an explicit total-years figure. The requirement’s minimum is compared with the candidate’s stated years; the score is capped at 100. Employment-date ranges are not calculated.
6. Start the structure score at 40. Add 20 for each occurrence of the common headings `experience`, `education`, and `skills`; cap at 100.
7. Compute:

   `ATS = 0.50 × skill_match + 0.20 × semantic_similarity + 0.20 × experience_fit + 0.10 × structure`

If experience fit is unavailable, omit that 20% component and divide the weighted sum by the remaining available weight (0.80). The report shows skill/keyword, semantic, experience-when-available, structure scores, matched terms, and missing terms. The Sentence-BERT model is pretrained and frozen; it is not project-trained or calibrated against hiring outcomes. The backend also classifies an industry from a small keyword vocabulary; it is a simple signal, not machine-learning classification.

**Interpretation:** skill match still uses extracted terms, experience fit uses explicit stated years only, and semantic similarity uses general-purpose pretrained sentence embeddings. The system does not validate whether a candidate truly has a skill, calculate a calibrated probability of getting shortlisted, or reproduce a commercial ATS.

### 7.2 Interview score

With an AI provider, the model returns four 0–100 scores (overall, technical, problem solving, communication) plus strengths, improvements, and a summary. The application validates the output and bounds scores. The code does not define a fixed weighted formula for combining those four model outputs; they are model-generated judgments.

Without AI, the fallback computes a bounded demo score from average answer length:

`score = round(clamp(45 + 0.35 × mean_answer_words, 35, 85))`

At most 120 words per answer contribute to the average. The fallback sets all four score fields to this same number and provides generic completion/detail feedback. It is not a quality measure and should not be presented as an independently validated communication or technical score.

### 7.3 Project-derived limits and counts

| Item | Current implementation |
|---|---:|
| Resume upload type | PDF with selectable text; image-only PDF requires OCR, which is not implemented. |
| Maximum PDF size | 8 MiB per uploaded resume. |
| Bulk comparison | 1–20 resumes per request. |
| Sentence-BERT chunking | 220 model tokens per chunk with 30-token overlap; all extracted resume/job text is considered. |
| Sentence-BERT text cap | 30,000 characters per resume and job description. |
| ATS term vocabulary | Up to 30 extracted job-description terms. |
| Single-resume AI feedback context | Job description truncated to 6,000 characters and resume text to 8,000 characters in the prompt. |
| Interview answer request | Text body limited to 12,000 characters. |
| Opening interview prompt context | Job description up to 6,000 characters, resume up to 8,000, and GitHub summary up to 3,000. |
| Interview scoring prompt context | Job description and resume each truncated to 5,000 characters. |
| Experience estimate | Numeric years stated explicitly; employment-date ranges are not calculated. |
| GitHub repositories used for README enrichment | Top 3. |
| GitHub lookup | Reads up to 100 repository results; requests README data for the top 3; returns up to 10 repositories; UI displays up to 6. |
| README excerpt | Maximum 3,500 characters per fetched README excerpt. |
| Recent conversation supplied for next-question generation | Last 16 turns. |
| History listing | Most recent 50 resume checks and 50 interviews per demo user ID. |
| Backend tests run for this guide | 14 passed. |
| Frontend tests run for this guide | 6 passed across 4 test files. |

These are code/test facts, not a performance benchmark.

---

## 8. API surface

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service status and configuration-presence flags. |
| `GET` | `/api/dashboard/{user_id}` | Aggregated counts and average saved scores. |
| `GET` | `/api/history/{user_id}` | Recent resume and interview history. |
| `DELETE` | `/api/history/{user_id}` | Delete the demo profile’s saved interviews and resume checks. |
| `POST` | `/api/ats/analyze` | Extract and score one resume; optionally generate feedback. |
| `POST` | `/api/ats/bulk` | Local Sentence-BERT semantic ranking for multiple PDF resumes. |
| `POST` | `/api/github/analyze` | Retrieve a public GitHub profile and generate or fall back to evidence-based notes. |
| `GET` | `/api/industry/{industry}` | Return built-in industry skill suggestions and general tips. |
| `POST` | `/api/interviews` | Create a practice interview and opening question. |
| `GET` | `/api/interviews/{interview_id}` | Read transcript, interview state, and saved score report. |
| `POST` | `/api/interviews/{interview_id}/answer` | Save a candidate answer and generate the next question. |
| `POST` | `/api/interviews/{interview_id}/next` | Retry generation of a pending next question. |
| `POST` | `/api/interviews/{interview_id}/finish` | Complete the interview and generate the scorecard. |
| `POST` | `/api/voice/token` | Obtain a temporary Deepgram token; permanent key remains server-side. |
| `POST` | `/api/voice/speech` | Convert interviewer text to audio and return MP3 data. |

FastAPI also exposes interactive API documentation at `/docs` when the backend is running.

---

## 9. Data model and flow across storage

The SQLite database is initialized by `backend/app/store.py`. Connections enable foreign-key enforcement and a busy timeout, use parameterized SQL, commit successful transactions, and roll back failures.

### Tables

| Table | What it stores |
|---|---|
| `ats_history` | ID, demo user ID, timestamp, role, ATS/keyword/semantic/experience/structure scores, experience evidence note and year fields, matched/missing keyword JSON, generated/fallback summary, and uploaded filename. |
| `interviews` | ID, demo user ID, role title, job-description/resume/GitHub context columns, GitHub username, start/completion timestamps, status, overall score, and serialized score report. |
| `interview_turns` | Interview ID, speaker, turn text, and timestamp; interview deletion cascades to turns. |

### Storage boundaries

- Uploaded resume binaries are not written to SQLite.
- Single-resume analysis saves the summary/keyword report and filename, not the extracted resume text.
- Interview turns and the completed score report are saved to SQLite.
- The interview table has columns for job description, resume text, and GitHub context, but the current interview-start route passes empty strings for those columns. Active context is kept in a backend in-memory map instead; it is cleared after successful completion and lost if the backend process restarts.
- The current demo profile identifier is derived from a name in browser `localStorage`. It is a local history label, **not authentication or access control**.

### Logical data flow

```mermaid
flowchart TD
    INPUT[User input: PDF, job description, username, answers]
    BROWSER[Browser components and local UI state]
    HTTP[HTTP request / response]
    ROUTE[FastAPI validation and route]
    DOMAIN[Analysis and provider service functions]
    DB[(SQLite: saved reports, interviews, turns)]
    PROVIDERS[OpenRouter / GitHub / Deepgram]
    OUTPUT[Rendered score, transcript, insights, history]

    INPUT --> BROWSER --> HTTP --> ROUTE
    ROUTE --> DOMAIN
    DOMAIN <--> PROVIDERS
    ROUTE <--> DB
    DOMAIN --> ROUTE --> HTTP --> OUTPUT
```

Not every input is persisted. For example, bulk candidates are scored locally in the request and returned to the browser; the bulk ranking is not added to ATS history by the current API. New nullable columns are added to an existing SQLite history during initialization, so older records remain readable and display unavailable component scores as missing.

---

## 10. What distinguishes this project

The strongest defensible differentiator is the **combination and interaction** of these features in a single candidate-oriented workflow:

1. **Context can flow between resume, portfolio, and interview preparation.** Interview setup accepts a job description, resume, and/or public GitHub username; generated questions can use the context available for that session.
2. **Interview behavior is answer-aware.** The system is designed to clarify only vague or ambiguous answers and otherwise move on to another competency, rather than making every interview turn a follow-up.
3. **Voice is a live two-way exchange.** Audio is streamed for transcription, a transcript is submitted as the candidate answer, and the next question can be spoken back. Typing remains available.
4. **GitHub notes are constrained by repository evidence.** AI feedback must name an exact repository and supporting terms; generic responses are retried or replaced with a factual snapshot.
5. **History is useful, not just a list.** A user can reopen saved resume feedback and interview reports/transcripts instead of losing the result after leaving the page.
6. **Semantic scoring runs locally.** Sentence-BERT ranks semantic fit without sending resume text to an external embeddings API; the same model powers individual and bulk comparisons.
7. **Skill and experience evidence have more weight than semantic similarity.** The individual score uses 50% skill match, 20% semantic similarity, 20% experience fit when measurable, and 10% structure.
8. **The app is transparent about what scores mean.** The score formula is visible and unavailable experience evidence is not silently treated as zero.

### How to discuss “unique” and “better” accurately

Do not claim that no other product offers these individual features, or that this project is objectively better than every online alternative. There is no comparative product study or controlled benchmark in this repository. A stronger viva answer is:

> “The contribution is the way this implementation combines evidence-based GitHub context, answer-aware interview turns, live two-way voice, and local Sentence-BERT resume matching in one practical workflow. Its score balances skills and explicit experience more heavily than semantic similarity and keeps the embedding comparison on the machine. Some products may provide parts of this. We have not run a controlled study proving global superiority, so we present this as an implementation distinction, not a universal claim.”

### Trade-offs

- **Benefits:** semantic comparison does not require an external AI key; resume skill and experience signals remain visible; several workflows share one UI; and practice results can be revisited.
- **Costs:** first-time model download and local inference consume disk, memory, and CPU; generated advice and voice still depend on external services; the experience estimate is limited to explicit year statements; and local SQLite/demo profiles are not a production multi-tenant backend.

---

## 11. Relationship to the selected base paper

### Base paper identification

The supplied paper is titled **“AI Driven Mock Interview Platform Integrating Resume Analyser”**, article identifier **JETNR2603398**, published in *Journal of Emerging Trends and Novel Research*, Volume 4, Issue 3, March 2026 (ISSN 2984-9276). The listed authors are R. Prarthana Shree, A. Sheelavathi, K.S.M. Harini, M. Harini, and S.R. Krusha.

The paper proposes a seven-module, multimodal platform: ATS resume scoring, job-description skill extraction, adaptive question generation, response analysis, audio/video emotion analysis, grammar/fluency analysis, and feedback synthesis. It describes a React/Flask/MongoDB architecture, local Ollama inference, Sentence-BERT semantic matching, Faster Whisper transcription, a Random Forest audio emotion model, LightGBM fluency prediction, and DeepFace video emotion analysis.

### Paper-to-implementation comparison

| Topic | Base paper describes | Current InterviewDost implementation | Viva interpretation |
|---|---|---|---|
| Resume formats | PDF and DOCX parsing. | PDF upload and selectable-text extraction using PyPDF2. | Current scope is narrower; image-only PDFs need OCR and DOCX is not accepted. |
| Resume scoring | Weighted skills (60%), semantic similarity (20%), experience match (20%); uses Sentence-BERT and skill extraction. | 50% skill/keyword match, 20% local Sentence-BERT similarity, 20% explicit-years experience fit when measurable, and 10% section structure. Missing experience evidence is omitted and remaining weights renormalized. | A deliberate mix: skill and experience together carry 70% when measurable; structure is retained as an additional signal. The formula is not identical to the paper. |
| Semantic model | Sentence-BERT embeddings; paper names `all-MiniLM-L6-v2`. | Pretrained `sentence-transformers/all-MiniLM-L6-v2`, loaded locally and not fine-tuned. | Resume text is not sent to an external embeddings API. Initial model download requires internet; inference is local. |
| Experience estimate | 20% experience match in the paper’s stated score. | Extracts numeric total years explicitly stated in both JD and resume; does not calculate employment date ranges. | Transparent and testable but intentionally conservative; unavailable estimates are shown as unavailable rather than invented. |
| Bulk resumes | Not a central reported capability. | Local Sentence-BERT ranks 1–20 PDFs; displays rank/semantic score only and requires no OpenRouter consent. | A product-level extension; it is not a validated ranking benchmark. |
| Interview question model | Local Ollama models (LLaMA 3/Mistral/Gemma). | OpenRouter API when configured, with deterministic question fallbacks. | Easier to configure across hosted models, but external-provider dependency changes the paper’s local-only privacy profile. |
| Follow-ups | Paper describes skill-gap-driven follow-ups. | AI asks clarification only for genuinely unclear answers; understandable answers should progress to a new competency. Fallback code checks short/vague answers. | This is a behavioral refinement aligned with conversational practice, not a claim that the paper’s method is ineffective. |
| Spoken answer pipeline | Faster Whisper speech-to-text; audio feature extraction for additional analysis. | Browser streams speech to Deepgram live transcription; transcript is submitted through the normal answer API. | Real-time voice interaction is implemented, but not the paper’s speech model or acoustic scoring. |
| Spoken interviewer | Paper discusses recorded audio/video and speech processing. | Deepgram text-to-speech endpoint returns interviewer audio for browser playback. | Adds a practical spoken-response loop; no video capture is implemented. |
| Emotion recognition | Random Forest on MFCC audio features and DeepFace on video frames. | No audio or facial emotion classifier. | These paper modules are not implemented; do not claim emotion/confidence detection. |
| Fluency and grammar | LightGBM/wav2vec2 fluency and language-tool-based grammar score. | No dedicated grammar or acoustic fluency model. Interview communication feedback is generated from transcript text by the configured AI model. | Text feedback is not equivalent to validated fluency/grammar metrics. |
| GitHub profile | Not described as a core module. | Public profile, repository metadata, and README evidence can inform role-specific portfolio notes and interview context. | A concrete added context source beyond the paper’s stated modules. |
| Persistence | MongoDB for long-term progress. | Local SQLite tables for ATS reports, interviews, turns, and scorecards. | Simpler setup and no database server; less suitable for concurrent production deployment. |
| Frontend/backend | React + Flask REST API. | React/TypeScript + FastAPI. | Modern typed frontend and Python API framework; no claim of measured performance superiority. |
| User history | Longitudinal tracking proposed. | Dashboard and history pages reopen resume insights, interview scorecards, and transcripts. | The app’s saved-history workflow is implemented in code, with local-demo limitations. |

### Implemented improvements/adaptations relative to the base paper

These are improvements in **workflow and implementation scope**, not evidence that this system is scientifically superior:

1. **Live, two-way voice practice:** the browser streams microphone audio for live transcription and plays the next question as generated speech. The paper describes recorded voice/video analysis and Faster Whisper, while this application uses a live Deepgram WebSocket and a separate TTS endpoint.
2. **Evidence-grounded GitHub context:** repository names, README excerpts, topics, language, and activity can personalize portfolio review and interview context. The supplied paper does not describe this integration.
3. **Clarification control:** the interview instruction explicitly distinguishes an unclear answer from an understandable answer that should move to a new competency. A fallback heuristic protects against repeated follow-ups when no model is configured.
4. **Local semantic scoring:** the individual and bulk flows use a local Sentence-BERT embedding model, so resume text does not need to be sent to an external embeddings API.
5. **Skill/experience-weighted score mix:** skill (50%) and experience (20%) together receive more weight than semantic similarity (20%), while structure remains a 10% signal. Experience is only scored when explicit figures can be compared.
6. **Semantic batch ordering:** the app can compare up to 20 resumes against one job description by meaning. The paper focuses on single-candidate resume/JD scoring.
7. **Reopenable saved reports:** history pages let users reopen resume insights and interview transcripts/scorecards from the local database.
8. **Simpler local persistence:** SQLite removes the need to install and administer a MongoDB service for a single-machine demonstration.

### Metrics: what can and cannot be claimed

The paper reports these experimental results for its own models:

| Paper experiment | Paper-reported result | Important boundary |
|---|---:|---|
| Random Forest audio emotion classifier, TESS features | 98.66% test accuracy; 98.36% five-fold CV accuracy; F1 0.994 | This project does not include that classifier or its dataset/model evaluation. |
| SVM audio-emotion baseline | 80.36% test accuracy; F1 0.775 | Paper baseline only; not a benchmark against InterviewDost. |
| LightGBM fluency regression | R² 0.9161; RMSE 0.4027; MAE 0.3065; MAPE 0.04% | This project does not include this regression model or fluency ground truth. |
| XGBoost fluency baseline | R² 0.6759; RMSE 0.8508 | Paper baseline only. |
| Paper’s module test table | Includes example outputs such as ATS score 85 and overall score 86 | The paper’s test data and expected values are not this project’s test results. |
| Current repository tests | 25 backend tests and 8 frontend tests passed during this update | These verify selected code behavior; they do not measure candidate outcomes, hiring success, AI accuracy, voice latency, or semantic-ranking validity. |

**No valid accuracy/precision/recall or “shortlisting improvement” metric is currently available for this implementation.** It has no labeled resume/JD dataset, held-out interview evaluation set, or controlled user study in the repository. The paper’s 98.66%, R², and other model values must not be presented as InterviewDost results.

### Defensible project measurements for a viva

- Resume score formula and exact weights: **50% skill/keyword + 20% semantic + 20% explicit experience when measurable + 10% structure**.
- Bulk capacity: **up to 20 resumes per request**.
- PDF size threshold: **8 MiB per resume**.
- Semantic bulk model input: **up to 6,000 characters per resume** and **6,000 job-description characters**.
- Voice transport: streamed microphone chunks to Deepgram; transcript is submitted as text to the interview API.
- Saved history bounds: most recent **50 resume entries and 50 interviews** per demo user identifier.
- Verified software tests during document preparation: **14 backend, 6 frontend**.

To establish scientific improvement metrics in future work, build a consented, anonymized evaluation set; define human-annotated relevance and interview-quality labels; compare against the base-paper-style baseline; predefine train/validation/test separation; report precision/recall or rank correlation where appropriate; and evaluate usability with a documented participant protocol.

---

## 12. Security, privacy, and honest limitations

### Data and provider handling

- Sentence-BERT semantic scoring and bulk ranking run locally after the pretrained model is downloaded and cached. Resume text is not sent to an external embeddings API.
- The first model load requires internet access to download the model weights; this downloads model files, not the candidate’s resume.
- If `API_KEY` is configured, resume text and job-description context may still be sent to OpenRouter for AI-written suggestions. Interview and GitHub context may be sent for their corresponding generated insights.
- If `DEEPGRAM_API_KEY` is configured and the user starts voice, microphone audio is streamed to Deepgram and speech is sent to its TTS endpoint.
- GitHub lookup requests public profile/repository information. A GitHub token is optional and is used for API access/rate limits.
- SQLite is local to the backend by default. Local storage is not encryption or account security.

### Current limitations

1. **No real authentication:** the editable demo profile name creates a history namespace; it does not prove identity or restrict access.
2. **Not a public production deployment:** the README describes a trusted local demo. Do not expose it directly to the internet without authentication, authorization, rate limiting, production CORS review, secret management, and hardened deployment.
3. **Weighted score is not a calibrated ATS:** it combines keyword-derived skill overlap, general-purpose semantic similarity, explicit-years experience fit, and common-section structure; no labeled hiring dataset calibrates it.
4. **PDF limitations:** only selectable PDF text is supported; scanned/image-only documents need OCR. DOCX is not currently accepted by this UI.
5. **AI variability:** generated output depends on provider/model availability and may still be imperfect. Validation checks format/specificity in some flows, not factual truth in every statement.
6. **Interview scores are not calibrated:** model-generated scorecards have no validated ground truth or evaluator agreement study. The no-key score fallback depends mainly on answer length.
7. **Experience measurement is limited:** the estimator reads explicit total-years statements but does not infer tenure from employment date ranges or relevance of each role. Missing evidence is reported as unavailable.
8. **No multimodal emotion or fluency model:** no camera emotion analysis, acoustic emotion classifier, dedicated grammar model, or LightGBM fluency model is included.
9. **Active interview context is volatile:** job description, resume, and GitHub context are held in server memory, not restored after backend restart; the transcript and report are persisted.
10. **Single-machine database assumptions:** SQLite is appropriate for a local project demo; a multi-user production system would likely need a managed database, user isolation, migrations, backups, and concurrency testing.
11. **Public GitHub evidence is incomplete:** private repositories are unavailable; README text and metadata cannot prove code quality, authorship, or skill proficiency.
12. **No demonstrated hiring outcome:** the project does not measure whether a user is shortlisted or hired and must not claim to predict such outcomes.

### Configuration variables

The backend configuration names documented by the project include:

- `API_KEY` and optional `OPENROUTER_MODEL`
- `DEEPGRAM_API_KEY`
- Optional `GITHUB_TOKEN`
- Optional `INTERVIEWDOST_DB_PATH`
- Optional `FRONTEND_ORIGIN`
- Frontend `VITE_API_URL`

Keep actual credentials in a private local environment file, never in source control or a document. A credential-looking value was found in the example configuration while preparing this guide; verify that it is only a dummy value. If it could be valid, revoke/rotate it and replace it with a blank placeholder before sharing the project.

---

## 13. Running the project

Use two PowerShell terminals from the project folder.

### Backend

```powershell
cd C:\Users\VIVEK\OneDrive\Desktop\ATS-Resume-Checker-Web\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env locally; do not add credentials to source control.
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend

```powershell
cd C:\Users\VIVEK\OneDrive\Desktop\ATS-Resume-Checker-Web\frontend
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`). The API health route is `http://127.0.0.1:8000/api/health`; interactive API documentation is `http://127.0.0.1:8000/docs`.

### Tests

```powershell
cd C:\Users\VIVEK\OneDrive\Desktop\ATS-Resume-Checker-Web\backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

cd C:\Users\VIVEK\OneDrive\Desktop\ATS-Resume-Checker-Web\frontend
npm test
```

---

## 14. Viva questions and suggested answers

### Q1. What problem does InterviewDost solve?

It brings resume checking, public portfolio review, and interview practice together. It also keeps practice results available in history. The aim is to help candidates find actionable preparation areas; it does not make hiring decisions.

### Q2. Explain the architecture in one sentence.

The React/TypeScript browser sends HTTP requests to FastAPI; backend modules handle validation and analysis, SQLite stores reports and interview turns, and optional provider adapters call OpenRouter, GitHub, or Deepgram.

### Q3. How does the resume score work?

The current estimate weights skill/keyword match at 50%, local Sentence-BERT similarity at 20%, explicit-years experience fit at 20% when measurable, and common-section structure at 10%. If experience cannot be measured, its weight is omitted and the other weights are renormalized. The result is not a trained ATS or shortlisting probability.

### Q4. Is resume matching semantic?

Yes. The individual score and bulk comparison use the pretrained `sentence-transformers/all-MiniLM-L6-v2` model to create embeddings locally. Cosine similarity compares overlapping chunks of job-description and resume text; skill, experience, and structure remain separate dimensions in the individual composite.

### Q5. Why combine skill, experience, and semantic scores?

Exact skill terms are interpretable, Sentence-BERT can capture related meaning, and experience can matter when the job specifies years. Skill and experience together carry more weight than semantic similarity. The experience component is only scored when explicit numbers are available, and the combined score has not been benchmarked against hiring outcomes.

### Q6. Does BERT send resume data to the cloud?

No, the embedding model runs locally after its weights are downloaded and cached. That initial download requires internet access, but it is the model files—not resume text—that are downloaded. If the separate OpenRouter-generated suggestions feature is configured, resume/JD text may still be sent there for suggestions.

### Q7. How are generic GitHub answers reduced?

The backend supplies repository-specific metadata and README excerpts; the prompt requires named repositories and evidence; a specificity check verifies that a generated response mentions a repository and a non-generic evidence term. It retries once and falls back to a factual snapshot if the answer remains generic.

### Q8. How does the interview decide whether to ask a follow-up?

The model receives the latest answer and conversation and is explicitly told to clarify only when meaning is genuinely ambiguous, inconsistent, or too vague. It should otherwise move to another competency. The offline fallback treats very short or vague answers as needing clarification and otherwise cycles through new questions.

### Q9. Explain the voice feature.

The browser gets microphone permission, receives a temporary Deepgram token from FastAPI, streams microphone chunks over a WebSocket for live transcription, submits the transcript as an answer, and receives the next question as audio through a backend TTS request. The permanent service key stays on the backend.

### Q10. Where is data stored?

SQLite stores resume score components and summaries, interview metadata, transcript turns, and completed score reports. Resume files are not stored. Active job/resume/GitHub context is held in backend memory and is lost when the server restarts.

### Q11. Why SQLite?

It removes the need for a separate database server and makes the project easy to run as a local college demonstration. It is not a claim that SQLite is the ideal production database for a concurrent public service.

### Q12. Does the application detect confidence or emotion?

No. The base paper describes audio and facial emotion models, but the current code does not implement emotion classification or video analysis. The app provides transcript-based interview feedback only.

### Q13. What is the relationship to the base paper?

The paper provided the broad idea of combining resume analysis and mock interviews. The implementation now uses the paper’s Sentence-BERT direction for local semantic scoring, with a mixed score that gives more weight to skill and experience evidence. It also adds GitHub portfolio context, semantic batch ranking, live two-way voice, answer-aware follow-ups, and reopenable history. It does not implement Faster Whisper, DeepFace, or LightGBM fluency evaluation.

### Q14. Can we claim the paper’s 98.66% accuracy?

No. That number is the paper’s reported Random Forest audio-emotion result. This repository has no corresponding emotion classifier. The project’s verified current evidence is its code behavior and software tests, not the paper’s model benchmark.

### Q15. How do you prove that it is better than existing products?

The current repository does not include a comparative study. We can describe the integrated workflow and implementation-specific features, but should not claim universal superiority. To support a research claim, we need defined competitors, the same tasks and datasets, user evaluation, and reproducible metrics.

### Q16. What are the most important next improvements?

Add authentication and user isolation; keep credentials out of example files; add OCR for scanned resumes; improve experience matching with carefully validated employment-date ranges; build a labeled evaluation dataset for resume relevance and interview feedback; benchmark semantic ranking; persist or securely rehydrate active interview context; add explicit consent and retention controls for all provider-bound data; and consider migrating to a production database before multi-user deployment.

---

## 15. Recommended viva presentation order

1. State the job-preparation problem and the intended user.
2. Demonstrate a resume check and explain exactly what its score means.
3. Show GitHub insights and point to the repository evidence used.
4. Start a practice interview using a role and context.
5. Give one clear answer and one intentionally vague answer to demonstrate the follow-up rule.
6. Demonstrate live voice if the Deepgram configuration and microphone are available; otherwise explain the typed fallback.
7. Open the history page and revisit a saved transcript/scorecard.
8. Draw the browser → FastAPI → service/provider/SQLite architecture.
9. Compare the implementation to the base paper, emphasizing what is implemented and what remains paper-only.
10. End with limitations and measurable next experiments rather than unsupported claims.

---

## 16. Source and evidence map

Use these files as the primary code evidence when preparing to answer implementation questions:

- [Project setup and documented limits](README.md)
- [Frontend package manifest](frontend/package.json)
- [Frontend app, pages, and routing](frontend/src/App.tsx)
- [Typed API client](frontend/src/api.ts)
- [Interview voice and transcript component](frontend/src/components/InterviewRoom.tsx)
- [Generated text renderer](frontend/src/components/FormattedText.tsx)
- [FastAPI routes and orchestration](backend/app/main.py)
- [Resume parsing and heuristic scoring](backend/app/analysis.py)
- [Local Sentence-BERT scoring and chunking](backend/app/semantic.py)
- [AI, GitHub, question, and interview services](backend/app/services.py)
- [SQLite persistence and history](backend/app/store.py)
- [Backend dependencies](backend/requirements.txt)
- [Resume and interview service tests](backend/tests/test_analysis.py)
- [Persistence tests](backend/tests/test_store.py)
- [Sentence-BERT scoring tests](backend/tests/test_semantic.py)
- [Frontend route/history/component tests](frontend/src/)
- Base paper: `JETNR2603398.pdf` supplied at `C:\Users\VIVEK\OneDrive\Desktop\Major Proj Docs\JETNR2603398.pdf`

**Preparation note:** When presenting, distinguish (a) what the paper proposes, (b) what this code implements, and (c) what has actually been measured. That distinction makes the project explanation more credible and prevents accidental overclaiming.
