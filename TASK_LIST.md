# Vokal.ai — Module-Aligned Implementation & Polish Checklist

> **Purpose:** Complete progress log for **Vokal.ai (InterViewAI)** aligned strictly with [`modules_to_be_developed.md`](file:///c:/Users/USER/Desktop/WORKSHOP%202/modules_to_be_developed.md) (Modules 1–6) for FTMK Workshop II (BITU 3973).

---

## Core Redesign & Architecture Checklist

- [x] **1. Persistent Collapsible Sidebar & Multi-Theme Design System (`(dashboard)` Route Group)**:
  - Unified `/`, `/interview`, and `/reports` inside `(dashboard)/layout.tsx` with a collapsible desktop sidebar (`[` shortcut) and mobile off-canvas drawer.
  - Token-driven design system in `src/app/globals.css` supporting 3 themes (`editorial`, `studio`, `bento`) × 2 modes (`light`, `dark`) plus clean `@media print` styles.
- [x] **2. Authentication, Demo Mode & Account Settings**:
  - HTTP-only session cookie auth (`/login`, `/signup`, `/api/auth/*`) backed by MongoDB `users` with 8-character minimum password validation.
  - 1-click **Try Demo Account** (`POST /api/auth/demo`) provisioning `demo@vokal.ai` with pre-seeded sample STAR sessions for instant evaluation.
  - **Account Settings** modal (`PATCH /api/auth/account`) for updating display name and password (read-only for the shared Demo Account).
- [x] **3. Home Overview (`src/app/(dashboard)/page.tsx`)**:
  - Multi-question session aggregation, KPI summary tiles, multi-session `ProgressTrendChart`, and recent sessions list with per-row STAR breakdown.
- [x] **4. Module 1 — Practice Room Setup & Voice Capture (`src/app/(dashboard)/interview/page.tsx`)**:
  - Configurable **3 / 5 / 7** question sessions and **Internship / Fresh Grad / Junior** experience levels.
  - PDF resume parsing (`/api/interview/parse-resume` via `unpdf`), anti-hallucination JD tailoring (`/api/interview/prepare`), and browser-local **Saved Setup Presets** with Clear JD/Resume controls.
  - **Pre-Flight Readiness Strip** (`PreFlightBar.tsx`) checking Camera/Vision AI, Microphone (with live voice meter), and Speech AI backend health before recording.
  - Browser TTS read-aloud, 15s prep countdown, 1:30–2:30 pacing cues, and appended **Interviewer Follow-Up Probes** with dedicated recording and speech telemetry.
- [x] **5. Modules 2 & 5 — Malaysian Whisper Speech Pipeline (`backend/` + `/api/speech`)**:
  - FastAPI + `faster-whisper` (`malaysian-whisper-small-v3-ct2` int8) with `ffmpeg` preprocessing, `librosa` RMS long-pause detection (≥2.0s), WPM, and English + Manglish filler breakdown.
  - Serial background transcription queue (`useBackgroundTranscription`) while advancing between questions, 48 kbps recording cap, and shared `SPEECH_API_SECRET` authentication.
- [x] **6. Module 3 — Hybrid NLP & Semantic STAR Analysis (`src/lib/nlp/*` + `/api/interview/evaluate`)**:
  - Instant EN + BM/Manglish regex STAR checklist & keyword matching during practice.
  - Post-session LLM semantic STAR rubric (0–100 pillar scores, prompt relevance, ownership, STAR time balance, and grounded "How to say it better" rewrites) with deterministic offline fallback.
- [x] **7. Module 4 — Client-Side Computer Vision (`src/lib/vision/*` + `useVisionCoach.ts`)**:
  - 100% in-browser MediaPipe `FaceLandmarker` (iris/gaze + blink filtering) + `PoseLandmarker` (shoulder tilt, slouch, lean-in) — zero video upload.
  - 3-second recording-start grace window, configurable nudge delay, visual + optional chime cues, and 5-second presence timeline buckets.
- [x] **8. Module 6 — Post-Session Review & Scalable Reports (`/reports` + `SessionAnalysisModal.tsx`)**:
  - MongoDB persistence (`/api/sessions` with server-side pagination, search, mode filter, and sorting for 100s–1,000s of sessions).
  - Searchable/paginated `SessionSwitcher`, URL `?session=` deep-linking, KPI deltas vs. previous session, annotated transcripts (STAR tags + fillers + Manglish + pauses), **Post-Session Audio Replay with Pause Jump Markers** (`AudioReplayCard.tsx`), Print/Save PDF, and one-click **Retry weakest question**.
- [x] **9. Production Hardening & Verification**:
  - Auth guards + sliding-window rate limiting on all AI/auth/speech endpoints, security headers in `next.config.ts`, branded `error.tsx` & `not-found.tsx`, Dockerfiles, and `.env.example` templates.
  - Verified green across `npm run test:unit`, `npx tsc --noEmit`, `npm run lint`, and `npx next build --webpack`.
