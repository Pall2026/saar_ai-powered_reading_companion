# Saar — System Architecture & Current State

> **Purpose:** Single source of truth for Saar's current architecture on Neon branch **`dev-b1`** (no production deploy yet).

## 1. Product Summary
Saar is a mobile-first (`390px`, Android & iOS safe with `16px` inputs) Next.js reading companion for adults in India who buy books but struggle to finish them. It rebuilds the reading habit through:

- **Animated Welcome → Preview Sign-In (`profile_intro`):** Warm **Sign in to Saar** card with `Sign in | OTP` tabs. Currently requires **username only** (`saar_reader_name_v1` in `localStorage`); password (`Optional`) and OTP (`Coming soon`) are clean placeholders for easy preview access.
- **Getting Started Fork (`q1`):** Clean binary choice with no misleading step bar until the reader chooses their path:
  - **Find something new (4 compulsory steps):**
    1. Book kind (`Fiction` / `Non-fiction` / `Mix` / `Open`) + **Book language** (`English` / `हिन्दी (Hindi)` — available to all users, stored in `saar_reader_prefs_v1.bookLang`).
    2. What you want from a book (`q3`).
    3. What you enjoyed lately (`q4`) — Sarvam classifies any show, movie, video, or book into structured **primary genre / sub-genre / secondary genre / themes** (genre-first display & ranking).
    4. Realistic time & pace (`q5`: `5 / 15 / 30 min` + `Slow / Comfortable / Brisk`) → **Up to 3 honest DB-only picks** with hard Fiction / Non-fiction boundary enforcement (`isBroadGenreBoundary()`).
  - **Finish a book I left (3 compulsory steps):**
    1. Live Open Library book search (with search icon) + stopping place.
    2. What made you stop?
    3. Today's time (`5 / 15 / 30 min` / `Other`, `0.7 page/min`) + pace → **Restart page** with **`Today's step`**, **`Ask Saar`** (word/line explainer with English, Hindi, and Kannada), **`I read it`**, and **`Still hard`**.
- **Home — Adaptive Reading Challenge & Reading Jar:**
  - Auto-progressing **page ranges starting from Page 1** (never asks *"Which page are you on?"*).
  - **Complete today's goal** transitions to a calm sage completed state with a **7-day rhythm strip**, proportional progress bar, and optional **`How did today's reading feel?`** check-in (`Comfortable`, `A little difficult`, `Overwhelming`, `I struggled to understand some concepts`, `Skip for now`).
  - **Live Tomorrow's goal preview:** Inside the completed card, tapping a feeling immediately updates the **`TOMORROW'S GOAL`** strip (`steady` vs. `lighter`, with trimmed page range and reason line).
  - **Feeling-aware `Change today's time`:** Recalculates today's page range from *both* chosen minutes and yesterday's feeling via `adjustPagesForPreviousFeeling()`, and passes `previousFeedback` to `/api/restart-coach`.
  - **`I'll continue tomorrow`:** Shows **`What happened today?`** and gently adjusts tomorrow's target (`adjustPlanForTrouble()`).
  - **Unified Reading Jar hero card:** Displays completed cookies, dotted outlines for in-progress books `"baking"`, `X / 5` counter, and `Share jar` (`navigator.share` + clipboard fallback).
- **Saved — Rediscover & Book Collections:**
  - **Rediscover (AI semantic search):** Natural-language search across all saved quotes and reflections belonging to the reader using `embeddinggemma-2` with an in-memory SHA-256 vector cache (zero DB migration; calibrated thresholds `>= 0.70` Strong match, `>= 0.63` Related).
  - **Book-wise Quote & Reflection Collections:** Groups saved material by stable book ID with real covers (or typographic fallback), plus a separate **General Reflections** collection.
- **Ask Saar (`explain-sentence` / `ask-saar`):** Supports English, Hindi, Hinglish, and **Kannada (`ಕನ್ನಡ`)** explanations with a `Show in Kannada / Hide Kannada` toggle and Kannada voice dictation support.
- **Typography & Visual System:** Warm cream/paper palette (`#faf4e8`, `#fffdf8`, `#9a5b0e` marigold, `#3b5946` sage). **`Lora`** serif for all headings & brand wordmark (aliased as both `--font-serif` and `--font-lora` in `app/globals.css`), **`Plus Jakarta Sans`** (`--font-sans` / `--font-jakarta`) for all body text, labels, buttons, and inputs (`16px` base to prevent iOS Safari auto-zoom).
- **Bottom navigation:** `Home`, `Library`, `Saved`, `Profile` (editable name/photo, unified preferences including `Book language`, and quiet **Invite a reading buddy** row).

## 2. Locked Architecture Decisions
| Layer | Choice | Notes |
| :--- | :--- | :--- |
| **App & Backend** | **Next.js 15 (App Router)** | One repo, one deploy, one rollback. No FastAPI / no Render. |
| **Database** | **Neon Postgres (`dev-b1`) + `pgvector`** | DNS-resilient shared pool in `phase-2/lib/pg_pool.mjs` with TLS SNI. No ChromaDB. |
| **Chat / JSON AI** | **`sarvam-105b-conversations`** | Server-side API routes only (`/v1/chat/completions`), strict JSON, `api-subscription-key` header. |
| **Embeddings** | **`embeddinggemma-2` (768-dim)** | Server-side `/v2/embeddings`; structured metadata embeddings (`title + broad_type + primary_genre + subgenres + secondary_genres + themes + tone + author + summary`). |
| **Catalog** | **`198` `en` + `21` `hi` recommendable books** | `198` verified English books (incl. 2 Shashi Deshpande novels) + `21` verified Hindi books (Wave 1 `10` with real Open Library covers + Wave 2 `11`). `188` older unverified Romanised Hindi rows remain `is_recommendable = false`. |
| **Language access** | **Open to all users** | English & Hindi selector visible to all logged-in and logged-out users (`HINDI_PILOT_USER_IDS` allowlist retired). English and Hindi retrieval remain strictly isolated. |
| **Auth mode** | **Preview username login + backend `/api/auth`** | UI allows quick username-only preview; backend `/api/auth` (`scrypt`, signed HTTP-only session cookie, login rate limit) remains intact for authenticated shelf/goal/reflection routes. |
| **Time Zone** | **IST (`Asia/Kolkata`)** | `activity_events`, `daily_goals`, and `ai_usage` are tracked per IST day. |

## 3. Server-Side API Routes (`app/api/`)
The browser never calls Sarvam directly. Every AI call runs through a Next.js API route reading `SARVAM_API_KEY` from `.env.local`:

| Route | Module(s) | Purpose |
| :--- | :--- | :--- |
| `POST /api/taste-extract` | `phase-3/taste_extractor.mjs` | Favorite show/film/video/book → structured genre, sub-genre, secondary genres & themes (never invents details for `unknown`) |
| `POST /api/recommendations` | `phase-3/embeddings.mjs`, `phase-3/rec_reranker.mjs`, `phase-3/rec_prism_evaluator.mjs`, `phase-3/genre_taxonomy.mjs` | Genre-first 768-dim `pgvector` retrieval + hard Fiction/Non-fiction boundary (`isBroadGenreBoundary()`) + Sarvam reranking + Prism evaluation + finalizer |
| `POST /api/rediscover` | `phase-3/embeddings.mjs` | Semantic vector search across the user's saved quotes & reflections with in-memory SHA-256 cache |
| `POST /api/restart-coach` | `phase-3/restart_coach.mjs`, `phase-3/prism_evaluator.mjs` | Book, stopping spot, time, problem, `previousFeedback` → strict coaching JSON with Prism evaluation and retry/fallback |
| `POST /api/explain-sentence` | `phase-3/sentence_explainer.mjs` | Single word or line (≤60 words) → `Meaning` / `Easy English` + Hindi + optional Kannada |
| `POST /api/ask-saar` | `phase-3/ask_saar_router.mjs`, `phase-3/sentence_explainer.mjs` | Unified Ask Saar chatbot with server-side PII blocking |
| `POST /api/quote-photo` | `phase-3/media_capture.mjs` | OCR quote extraction with PII checks and daily caps |
| `POST /api/voice-transcribe` | `phase-3/media_capture.mjs` | Voice dictation transcription with daily caps (supports English, Hindi, Hinglish, Kannada) |
| `/api/auth`, `/api/shelf`, `/api/goals`, `/api/read-today`, `/api/reflections`, `/api/restart-book`, `/api/search-book` | `phase-2/lib/*` | Auth, shelf, daily goals & `session_feedback`, progress logs, reflections, private restart books, and Open Library search |

## 4. Safety, Privacy & Cost Guardrails
- **Pre-send PII modal (`phase-2/pii_filter.mjs` + `app/page.jsx`):** Blocks PAN, Aadhaar, 10-digit phone numbers, emails, passwords, and ID photos *client-side before* showing them in chat or calling `/api/ask-saar` (allows valid ISBN-10 via mod-11 checksum). Also enforced server-side in `/api/ask-saar`, `/api/explain-sentence`, and `/api/quote-photo`.
- **Distress filter (`phase-2/distress_filter.mjs`):** Catches English/Hindi/Hinglish crisis phrases and surfaces `112` + **Tele-MANAS `14416`**.
- **Spend caps (`phase-3/usage_guard.mjs`):** Tracked in `ai_usage` per IST day. Code defaults: `100,000` anon / `200,000` user / `2,000,000` global tokens (overridable via `DAILY_ANON_TOKEN_CAP`, `DAILY_USER_TOKEN_CAP`, `DAILY_GLOBAL_TOKEN_CAP` env vars).
- **Tenant isolation:** Public catalog queries enforce `WHERE owner_id IS NULL AND is_recommendable = true`; user-added restart books keep `owner_id = userId, is_recommendable = false`. Saved quotes, reflections, and Rediscover results are strictly scoped to the authenticated user.

## 5. Repository Layout
```text
app/
  layout.jsx, globals.css, page.jsx      # Mobile-first 390px app shell, fonts & all screens
  api/                                   # 15 Next.js App Router API endpoints
data/
  curated_books.csv                      # Core verified catalog CSV
  curated_expand_candidates.csv          # Expanded verified candidates
  curated_extra_genres.csv               # Extra genre candidates
  curated_missing_genres.csv             # Missing genre fill CSV
  curated_political_satire.csv           # Political satire candidates
  curated_tech_pm_business.csv           # Startup / tech / PM / business candidates
phase-0/                                 # SQL migrations 001–013 (UP/DOWN) + catalog scripts
  backups/                               # Gitignored local DB snapshots & staging JSONs
phase-1/                                 # Open Library lookup, CSV seed, embed & cover scripts
phase-2/                                 # pii_filter, distress_filter, lib/{auth,db,goals,pg_pool,recommendations,search_matches,templates}
phase-3/                                 # Sarvam AI, embeddings, Prism, taxonomy, media & usage guard
phase-4/                                 # Unit, safety, Prism & feedback test suites + eval datasets
```

> **Note:** The legacy nested folder `saar_ai-powered_reading_companion/` is intentionally kept ignored per `.gitignore` (`# Ignore legacy nested folder (do not delete)`).

## 6. Database Migrations (`phase-0/`)
- **Applied on `dev-b1`:** `001`–`013`:
  - `001`–`007`: Core `books`, genres, `source`, `is_recommendable`, `ai_usage` anon cap, `content_note`, `cover_id`
  - `008`: Pseudonymous auth (`users`, `login_attempts`)
  - `009`: `want_to_read` shelf status
  - `010`: `daily_goals` & progress tracking
  - `011`: Cookie jar & `total_pages`
  - `012`: `book_setting` column
  - `013`: `daily_goals.session_feedback` & `feedback_recorded_at`

## 7. Verification & Rollback
- **Unit tests:** `npm test` runs **87 tests** across 11 suites (`pii_filter`, `usage_guard`, `b1_safety`, `b2_recs`, `phase_d_shelf`, `goals_and_restart`, `restart_search`, `restart_coach`, `sentence_explainer`, `taste_extract`, `media_capture`).
- **Additional suites:** `phase-4/daily_feedback.test.mjs` (`2` tests), `phase-4/rec_prism.test.mjs` (`14` tests), `phase-4/ask_saar_router.test.mjs`, `phase-4/semantic_interpreter.test.mjs`.
- **Rollback:** Revert locally with `git revert <commit>`, or run the `-- DOWN` SQL section of the relevant migration on a throwaway Neon branch first.
