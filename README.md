# Vokal.ai (InterViewAI)

A privacy-first, real-time multimodal AI mock interview coach built for Malaysian university students and CS/IT job seekers preparing for behavioral (**STAR** — Situation, Task, Action, Result) interviews.

Built for **FTMK Workshop II (BITU 3973)**, Universiti Teknikal Malaysia Melaka (UTeM).

---

## Key Capabilities

### 1. Pre-Session Setup, Presets & Resume Tailoring (`/interview`)
- Configure target mode (**Specific company**, **General job role**, or **General interview**), session length (**3 / 5 / 7 questions**), and candidate level (**Internship**, **Fresh Grad**, **Junior**).
- Upload a **PDF resume** (parsed in memory via `unpdf` on `POST /api/interview/parse-resume` — never saved to disk) or paste text, plus an optional Job Description.
- Save and reload reusable **Setup Presets** locally in the browser across different question lengths, or clear JD/resume cleanly in one click.
- **Pre-Flight Readiness Check**: Inspect Camera/Vision AI, Microphone (with a live voice level meter), and Speech AI backend health before recording.
- **Anti-Hallucination Tailoring (`POST /api/interview/prepare`)**: Runs a multi-provider LLM waterfall (**Groq → Gemini → Ollama → Offline NLP**) to produce a grounded match report and balanced STAR questions (**Resume Deep-Dive**, **JD Gap**, and **Role Behavioral**).

### 2. Live Practice Studio (`/interview`)
- **100% Client-Side Computer Vision (`@mediapipe/tasks-vision`)**: `FaceLandmarker` (iris/gaze + blink filtering) and `PoseLandmarker` (shoulder tilt, slouch, lean-in) run entirely in the browser via WebGL/WASM. **Zero webcam video ever leaves the device.**
  - Auto-calibrates upright posture, includes a 3-second recording-start grace window, emits visual + optional chime nudges, and records 5-second presence timeline buckets.
- **Voice Capture & Background Transcription**: Records at 48 kbps (`useAudioRecorder`), supports **English (MY)** and **Mixed (BM+EN)** modes, and queues completed answers to Malaysian Whisper in the background (`useBackgroundTranscription`) while you move to the next question.
- **Interactive Interviewer Coaching**: Includes browser TTS question read-aloud, a 15-second prep countdown, 1:30–2:30 pacing cues, live EN/BM STAR checklist, and contextual **Interviewer Follow-Up Probes** when a STAR pillar is missing or brief.

### 3. Hybrid STAR Evaluation, Audio Replay & Scalable Reports (`/reports`)
- **Malaysian-Tuned Speech & Fluency (`backend/`)**: FastAPI + `faster-whisper` (`mesolitica/malaysian-whisper-small-v3` CTranslate2 `int8`) + `ffmpeg` + `librosa` RMS pause detection (≥2.0s), WPM, and English + Manglish (`lah`, `leh`, `lor`, `kan`) filler breakdown.
- **Hybrid Semantic STAR Rubric (`POST /api/interview/evaluate`)**: Combines instant EN/BM regex classification with post-session LLM grading (0–100 S/T/A/R pillar scores, prompt relevance, ownership, STAR time balance, and grounded "How to say it better" rewrites).
- **Post-Session Review (`SessionAnalysisModal`)**: Includes **in-memory audio replay** with clickable jump chips synced to detected long pauses, plus immediate follow-up playback.
- **Scalable Session Reports (`/reports`) & Home (`/`)**:
  - Backed by **MongoDB** (`/api/sessions` with server-side search, mode filtering, sorting, and pagination).
  - Features multi-session `ProgressTrendChart` on Home, KPI deltas vs. prior session, color-coded annotated transcripts (STAR tags + fillers + Manglish + pauses), presence timeline, Print/Save PDF, and one-click **Retry weakest question**.
- **Accounts & 1-Click Demo**: HTTP-only cookie auth (`/login`, `/signup`), **Account Settings** modal, and a **1-click Try Demo Account** pre-seeded with realistic STAR sessions.

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                       BROWSER (Next.js App Router)                      │
│                                                                         │
│  Auth (/login, /signup, 1-click Demo) ──► HTTP-only Cookie Sessions     │
│  Setup + Pre-Flight ──► /api/interview/parse-resume & /prepare          │
│                                                                         │
│  Webcam ──► MediaPipe FaceLandmarker + PoseLandmarker                   │
│             └─ Eye contact, posture nudges, 5s timeline (100% local)    │
│                                                                         │
│  Mic Audio (48 kbps) ──► Background Queue ──► POST /api/speech          │
│  Post-Session Review ──► /api/interview/evaluate ──► /api/sessions      │
│                          └─ In-memory Audio Replay + Pause Jumps        │
└───────────────────────────────┬──────────────────────────┬──────────────┘
                                │ Audio Blob + Secret      │ HTTPS / Driver
                                ▼                          ▼
┌──────────────────────────────────────────┐   ┌──────────────────────────┐
│   PYTHON SPEECH SERVICE (FastAPI :8000)  │   │     MONGODB (Atlas)      │
│  • GET /health · POST /analyze-speech    │   │  • users                 │
│  • ffmpeg (16 kHz mono + highpass=f=80)  │   │  • practice_sessions     │
│  • faster-whisper (Malaysian small-v3)   │   └──────────────────────────┘
│  • librosa RMS long pauses + Manglish    │
└──────────────────────────────────────────┘
```

---

## Tech Stack

- **Frontend**: Next.js 16.4.5 (App Router), React 19, TypeScript 5, Tailwind CSS v4, Framer Motion 14, `unpdf`
- **Client-Side Vision**: `@mediapipe/tasks-vision` (`FaceLandmarker` + `PoseLandmarker`), Web Audio API
- **Speech Backend**: Python 3.10/3.11, FastAPI, Uvicorn, `faster-whisper` (CTranslate2), `librosa`, `soundfile`, `ffmpeg`
- **AI Providers**: Groq → Gemini → Ollama → deterministic offline NLP fallback
- **Database & Auth**: MongoDB (`practice_sessions`, `users`), scrypt password hashing, HMAC-signed HTTP-only session cookies, sliding-window API rate limiting

---

## Prerequisites

- **Node.js** 20+ and **npm**
- **Python** 3.10 or 3.11
- **`ffmpeg`** on `PATH` (Windows: `winget install Gyan.FFmpeg`)
- **MongoDB** (Atlas connection string or local instance)
- **Chrome** or **Edge** (WebGL MediaPipe + `getUserMedia`)

---

## Running Locally

### 1. Start the Speech Backend (`backend/`)

```powershell
cd backend
python -m venv venv
.\venv\Scripts\activate            # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt

# Recommended (once) — convert Malaysian Whisper small-v3 to CTranslate2 int8:
pip install --index-url https://download.pytorch.org/whl/cpu torch
pip install transformers
python convert_malaysian_whisper.py

# Start FastAPI on port 8000
uvicorn main:app --port 8000
```

Check `http://localhost:8000/health` to confirm model and device status. A `backend/Dockerfile` is also included for containerized deployment.

### 2. Configure & Start the Frontend (`frontend/`)

Copy `frontend/.env.example` to `frontend/.env.local` and fill in your MongoDB URI, auth secret, and optional LLM API keys (`GROQ_API_KEY` / `GEMINI_API_KEY`).

```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:3000/login`** — sign up, sign in, or click **Try Demo Account** for an instant pre-populated walkthrough.

---

## Verification Commands

```powershell
# Frontend (inside frontend/)
npm run test:unit          # Unit tests (STAR, keywords, scoring, 3/5/7Q, LLM grounding)
npx tsc --noEmit           # TypeScript strict check
npm run lint               # ESLint
npx next build --webpack   # Production build check

# Backend (inside backend/)
pytest                     # Speech & filler analysis tests
```

---

## Routes & API Endpoints

| Route / Endpoint | Purpose |
|---|---|
| `/` | Home dashboard — KPIs, `ProgressTrendChart`, recent sessions |
| `/interview` | Practice Studio — setup, presets, pre-flight check, live vision/voice coaching |
| `/reports` | Scalable Session Reports — searchable/paginated switcher, STAR/speech/vision breakdown, PDF export |
| `/login`, `/signup` | Authentication + 1-click Demo Account |
| `POST /api/auth/login`, `/signup`, `/logout`, `/demo`, `GET /me`, `PATCH /account` | Auth, demo seeding, and account settings |
| `POST /api/interview/parse-resume` | In-memory PDF text extraction (max 5 MB) |
| `POST /api/interview/prepare` | Resume/JD fit report + tailored 3/5/7Q STAR generation |
| `POST /api/interview/evaluate` | Hybrid LLM semantic STAR rubric & grounded rewrite |
| `GET / POST /api/sessions`, `DELETE /api/sessions/[id]` | MongoDB session persistence, search, filtering, and pagination |
| `GET / POST /api/speech` | Authenticated proxy to FastAPI `/health` and `/analyze-speech` |

---

## Repository Structure

```text
.
├── README.md
├── AGENTS.md                        # Project intelligence guide
├── modules_to_be_developed.md       # Core 6 functional modules spec
├── TASK_LIST.md                     # Completed milestone checklist
├── backend/
│   ├── main.py                      # FastAPI server (/health, /analyze-speech)
│   ├── speech_module.py             # Malaysian Whisper ASR + Manglish/pause fluency
│   ├── convert_malaysian_whisper.py # CTranslate2 int8 converter
│   ├── Dockerfile / .env.example    # Container & env templates
│   └── test_speech_module.py        # Backend unit tests
└── frontend/
    ├── next.config.ts               # Security headers, unpdf external, redirects
    ├── .env.example                 # Frontend environment template
    ├── scripts/                     # test-unit.mjs, test-api.mjs
    └── src/
        ├── app/                     # (auth), (dashboard), api/*, error.tsx, not-found.tsx
        ├── components/              # interview/*, reports/*, layout/*, ui/*
        ├── hooks/                   # useAuth, useAudioRecorder, useBackgroundTranscription,
        │                            # useInterviewPrep, useSessionReportBrowser, useVisionCoach
        └── lib/                     # interview/*, nlp/*, vision/*, auth.ts, mongodb.ts, rateLimit.ts
```

---

## Troubleshooting

- **Speech AI shows offline**: Start FastAPI (`uvicorn main:app --port 8000` in `backend/`) and click **Retry** in the Pre-Flight bar. Typed answers still work even without the speech server.
- **Audio chimes bleed into recordings**: Wear earphones when **Chime** is enabled.
- **Laptop thermals**: Running local Whisper + MediaPipe concurrently is CPU-intensive; keep cooling active during extended local sessions.
