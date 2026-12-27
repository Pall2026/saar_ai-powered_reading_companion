# Saar — AI-Powered Reading Companion

Many people buy books intending to read them, but lose momentum after a few pages and never finish.
Saar is built for **adults (18+) in India** who want to rebuild a calm, steady reading habit using small daily steps and a gentle books-only guide powered by Sarvam AI.

> **Status: Work in Progress (Not Complete / Not Deployed Yet)**  
> Local development build on Neon Postgres branch **`dev-b1`**.

## Demo video

https://github.com/user-attachments/assets/7446faf8-3487-4d96-89fd-91f8b03575d7

---

## What works today

*Only features verified by live runs or unit tests (`npm test` → 66 / 66 passing):*

- **Photo quotes (`POST /api/quote-photo`):** Verified live with English and Hindi book pages via Sarvam Document AI (`/doc-ai/v1/job/parse`). Returns selectable lines to pick and edit (max 100 words, private, photo never stored), runs PII & distress checks, shrinks photos in the browser before upload, and enforces 5 scans/day per caller and 30/day app-wide logged in `ai_usage`.
- **Voice notes (`POST /api/voice-transcribe`):** Verified live with a Hinglish clip via Sarvam Speech-to-Text (`saaras:v4`, `mode=codemix`, max 30 seconds). Used for quotes (`Say it`), `"What stayed with you?"` reflections, and `"What made you stop?"` with editable transcript before saving (audio never stored), runs PII & distress checks, and enforces 10 voice notes/day per caller and 60/day app-wide logged in `ai_usage`.
- **Taste extraction (`POST /api/taste-extract`):** Verified live with `Panchayat`, `Dark`, `You`, `Atomic Habits`, `Friends`, `dil chahta hai`, `Kurzgesagt`, and a made-up title (`unknown`, no invented details). Returns `{ title, type, confidence, qualities }` using `sarvam-105b-conversations`.
- **DB-only recommendations (`POST /api/recommendations`):** Verified live against **154 verified books** across **19 genres** (all 154 embedded with `embeddinggemma-2` 768-dim vectors and Open Library covers, 0 duplicates). Returns up to 3 books with one-line reasons and labels weak matches `"Something different"`.
- **Restart coach (`POST /api/restart-coach`):** Verified live returning strict 4-field JSON (`problem_line`, `do_this`, `if_stuck`, `done_when`) with structured fallback logging.
- **Word & line explainer (`POST /api/explain-sentence`):** Verified live for single words (`"revenue"` → meaning + example + Hindi) and long sentences (two short easy English sentences + Hindi), max 60 words.
- **Safety & cost guardrails (`npm test`):** PII filter (email, PAN, Aadhaar, 10-digit phone with ISBN-10 checksum), EN/HI/Hinglish distress check (`112` + Tele-MANAS `14416`), and IST daily token caps logged in `ai_usage`.
- **Rule-based target & progress helpers (`npm test`):** Start at 2 pages, +1 after 3 successful days, −1 after 2 missed days (min 1), `0.7 page/min` estimate, continuous cookie fill, 30-chip cap, automatic page-range progression from Page 1, and gentle plan adjustment on trouble.

---

## Tech stack

- **App & API:** Next.js 15 (App Router)
- **Database:** Neon Postgres (`dev-b1`) + `pgvector`
- **AI:** Sarvam `sarvam-105b-conversations` (`/v1/chat/completions`), `embeddinggemma-2` (`/v2/embeddings`, 768-dim), Document AI (`/doc-ai/v1/job/parse`), and Speech-to-Text (`saaras:v4`)
- **Book metadata & covers:** **154 verified books** sourced from **[Open Library](https://openlibrary.org/)**

See [architecture.md](./architecture.md) for routes, migrations, and architecture details.

---

## Local setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local` and fill in your own values (never commit `.env.local`).
3. Run the app: `npm run dev` (open `http://localhost:3000` at `390px` mobile width).
4. Run tests: `npm test`.

---

## What's not complete yet

- **Not deployed:** No production Vercel deployment yet.
- **Full login & account sync:** Auth API exists (`/api/auth`), but the UI currently saves shelf/quotes locally in `localStorage` without a login popup (migration `011` is applied on `dev-b1` for per-user `total_pages` when account sync is wired up).
- **Hindi book catalog:** Current **154 verified books** are English only; Hindi/Indian titles still need curation and embedding.
- **Planned features:** Real push/reminder notifications, password recovery flow, and broader book coverage.

---

## Audience & credits

- **Adults 18+ only.**
- Book metadata and cover images credited to **[Open Library](https://openlibrary.org/)**.
- Never commit `.env.local`, API keys, or database URLs.
