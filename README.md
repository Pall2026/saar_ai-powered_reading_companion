# Saar — AI-Powered Reading Companion

> **Status: Work in Progress (Not Complete / Not Deployed Yet)**  
> Saar is an active local MVP running on Neon Postgres branch **`dev-b1`**. Features, UI, and database migrations are still being built and tested. Full login/profile flows, production deployment, and the Hindi book catalog are **not complete yet**.

Saar is a mobile-first (`390px`) Next.js web app that helps adults in India finish the books they buy and rebuild a steady reading habit — through small daily steps, 3 honest recommendations, and a gentle books-only guide powered by **Sarvam AI**.

---

## What Works Today

- **Welcome & Profile Intro:** Animated welcome screen followed by an optional name step (`localStorage` preview until full login is turned on later).
- **Find Something New (6-step flow):**
  1. Book kind (`Fiction`, `Non-fiction`, `Mix`, or `Open`)
  2. What you want from your next book
  3. **What you enjoyed lately** — Sarvam (`sarvam-105b-conversations`) classifies a TV show, film, video channel, or book into editable theme chips (never invents details for unknown titles)
  4. Realistic daily reading time
  5. What usually makes it hard to stick with reading
  6. Topics to avoid (`Pick any, or none`)
  - Returns up to **3 verified DB-only picks** with honest one-line reasons (or labels weak matches `"Something different"`).
- **Finish a Book I Left (3-step restart flow):**
  - Live Open Library book search + stopping spot → what made you stop → today's time (`5`, `15`, `30` min, or `Other`, `0.7 page/min`).
  - **Your reading goal** page with book cover, progress bar, **`I've completed today's goal`**, **`I need some help`** (opens word/line explainer in English + Hindi), **`Add a quote`**, and **`Need to change your goal?`**.
- **Home — Daily Challenge & Reading Jar:**
  - **`Added to your shelf!`** confirmation screen leading straight to the daily challenge.
  - Auto-progressing **page ranges starting from Page 1** — one-tap **`Mark as finished`** shows proportional cookie progress (`currentPage / totalPages`) and **`Tomorrow's challenge`**.
  - **`Couldn't finish today`** asks what happened and gently shrinks tomorrow's plan.
  - Finished books add one whole cookie to **`Your Reading Jar`**.
- **Navigation:** Material Design 3 bottom bar (`Home`, `Library`, `Saved`, `Profile`) + `Clear library & saved quotes` reset option in `Profile`.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **App & API** | Next.js 15 (App Router) |
| **Database** | Neon Postgres (`dev-b1`) + `pgvector` |
| **Chat / JSON AI** | Sarvam `sarvam-105b-conversations` (`/v1/chat/completions`) |
| **Embeddings** | Sarvam `embeddinggemma-2` (`/v2/embeddings`, 768-dim) |
| **Book Catalog** | **79 verified English books** (Open Library metadata + covers, 0 duplicates, 100% embedded) |
| **Safety & Caps** | PII filter (email/PAN/Aadhaar/phone with ISBN-10 checksum), EN/HI/Hinglish distress check (`112` + Tele-MANAS `14416`), IST daily token caps logged in `ai_usage` |

See [architecture.md](./architecture.md) for the full system design, routes, and database migrations.

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Create `.env.local`** using placeholders from [`phase-0/.env.example`](./phase-0/.env.example):
   - `DATABASE_URL` (Neon Postgres with `pgvector`)
   - `SARVAM_API_KEY` (server-side only — never committed)
   - `SESSION_SECRET` (random secret string)
   - Optional token caps: `DAILY_ANON_TOKEN_CAP`, `DAILY_USER_TOKEN_CAP`, `DAILY_GLOBAL_TOKEN_CAP`
3. **Run the app:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` (best viewed at **`390px`** mobile width).
4. **Run unit tests:**
   ```bash
   npm test
   ```
   *(59 unit tests covering PII, distress, spend caps, taste extraction, recommendations, restart coach, word/line explainer, cookie math, and auto page ranges.)*

---

## What's Not Complete Yet

- **Not deployed:** Local development only (`dev-b1`); no production Vercel deployment yet.
- **Full login & account sync:** Auth backend exists (`/api/auth`), but the app currently uses a **login-free local preview shelf** (`localStorage`) while the UX is finalized.
- **Pending migration:** `phase-0/011_cookie_jar_and_pages.sql` (`user_books.total_pages`) has not been run on `dev-b1` yet.
- **Hindi book catalog:** Current 79 verified recommendable books are English; Hindi/Indian titles need curation and embedding.
- **Planned features:** Real reminders/notifications, password recovery flow, voice input for reflections, and broader book coverage.

---

## Privacy Note

Never commit `.env.local`, API keys, or database URLs. All `.env*` files except `phase-0/.env.example` are gitignored.
