# Saar — System Architecture & Current State

> **Purpose:** Single source of truth for Saar's current architecture on Neon branch **`dev-b1`** (no production deploy yet).

## 1. Product Summary
Saar is a mobile-first (`390px`) Next.js reading companion for adults in India who buy books but struggle to finish them. It rebuilds the reading habit through:
- **Animated Welcome** → optional **Name / Profile intro** (`localStorage` preview until full login is turned on later).
- **Two calm flows:**
  - **Find something new (6 steps):** Book kind (`Fiction` / `Non-fiction` / `Mix` / `Open`) → What you want from a book → **What you enjoyed lately** (Sarvam classifies show/film/video/book into editable theme tags) → Realistic reading time → What makes it hard to stick with reading → Topics to avoid (`Pick any, or none`) → **Up to 3 honest picks** from our verified DB.
  - **Finish a book I left (3 steps):** Live Open Library book search + stopping place → What made you stop? → Today's time (`5`, `15`, `30` min, or `Other`, preselect `5` min, `0.7 page/min`, no AI call) → Compact single-screen **Restart page** with **`Today's step`**, **`Explain a word or line`** bottom panel (`Meaning` for words / `Easy English` for lines + `Show in Hindi`), **`I read it`**, and **`Still hard`**.
- **Home — Reading Challenge & Reading Jar:**
  - **`Added to your shelf!`** confirmation screen → **`Start a reading challenge →`**.
  - Auto-progressing **page ranges starting from Page 1** (never asks *"Which page are you on?"*).
  - **`Mark as finished`** completes today in one tap, shows **proportional cookie progress** (`currentPage / totalPages`), and previews **`Tomorrow's challenge`**.
  - **`Couldn't finish today`** asks **`What happened today?`** and gently adjusts tomorrow's plan.
  - **Finished books** add one whole cookie to **`Your Reading Jar`** (`N / 5 books`).
- **Material Design 3 bottom navigation:** `Home`, `Library`, `Saved`, `Profile`.

## 2. Locked Architecture Decisions
| Layer | Choice | Notes |
| :--- | :--- | :--- |
| **App & Backend** | **Next.js 15 (App Router)** | One repo, one deploy, one rollback. **No FastAPI / no Render.** |
| **Database** | **Neon Postgres (`dev-b1`) + `pgvector`** | DNS-resilient shared pool in `phase-2/lib/pg_pool.mjs` with TLS SNI. **No ChromaDB.** |
| **Chat / JSON AI** | **`sarvam-105b-conversations`** | Server-side API routes only (`/v1/chat/completions`), strict JSON, `api-subscription-key` header. |
| **Embeddings** | **`embeddinggemma-2` (768-dim)** | Server-side `/v2/embeddings`; generated once per book, query embedded per search. |
| **Catalog** | **`79` verified English books** | **100% embedded + Open Library `cover_id`s**, 0 duplicates: `biography (17)`, `self_growth (17)`, `light_fiction (16)`, `thriller (16)`, `short_stories (11)`, `business (7)`. |
| **Auth mode** | **Login-free local preview shelf** | Backend `/api/auth` stays intact; `"Add to my shelf"` saves directly to `localStorage` (`saar_local_shelf_v1`) without blocking behind a popup. |
| **Time Zone** | **IST (`Asia/Kolkata`)** | `activity_events`, `daily_goals`, and `ai_usage` are tracked per IST day. |

## 3. How Sarvam AI Is Connected
The browser never calls Sarvam directly. Every AI call goes through a Next.js API route reading `SARVAM_API_KEY` from `.env.local`:

| Route | Module | Sarvam Model | Input → Output |
| :--- | :--- | :--- | :--- |
| `POST /api/taste-extract` | `phase-3/taste_extractor.mjs` | `sarvam-105b-conversations` | Favorite show/film/video/book → `{ title, type, confidence, qualities[≤4] }` (never invents details for `unknown`) |
| `POST /api/recommendations` | `phase-3/embeddings.mjs` + `phase-3/rec_reranker.mjs` | `embeddinggemma-2` + `sarvam-105b-conversations` | Answers + themes → 768-dim query vector → top 10 `pgvector` candidates → up to 3 DB-only picks with honest reasons (`something_different` if weak) |
| `POST /api/restart-coach` | `phase-3/restart_coach.mjs` | `sarvam-105b-conversations` | Book, stopping spot, time, problem → strict 4-field JSON step (`problem_line`, `do_this`, `if_stuck`, `done_when`) with 1 retry |
| `POST /api/explain-sentence` | `phase-3/sentence_explainer.mjs` | `sarvam-105b-conversations` | Single word or line (≤60 words) → `mode: "word"` (meaning + example + Hindi) or `mode: "line"` (2 short easy English sentences + Hindi) |

## 4. Safety, Privacy & Cost Guardrails
- **PII filter (`phase-2/pii_filter.mjs`):** Strips emails, PAN, Aadhaar, and 10-digit phone numbers (allows valid ISBN-10 via mod-11 checksum) before every AI call and reflection save.
- **Distress filter (`phase-2/distress_filter.mjs`):** Catches English/Hindi/Hinglish crisis phrases across free-text boxes and shows `112` + **Tele-MANAS `14416`**.
- **Spend caps (`phase-3/usage_guard.mjs`):** Logged in `ai_usage` per IST day (`DAILY_ANON_TOKEN_CAP`, `DAILY_USER_TOKEN_CAP`, `DAILY_GLOBAL_TOKEN_CAP`). Structured fallback reason logging never prints API keys or reader text.
- **Tenant isolation:** Public catalog queries enforce `WHERE owner_id IS NULL AND is_recommendable = true`; user-added restart books keep `owner_id = userId, is_recommendable = false`.

## 5. Repository Layout (After Cleanup)
```text
app/
  layout.jsx, globals.css, page.jsx      # Mobile-first 390px app shell & all screens
  api/                                   # auth, explain-sentence, goals, read-today,
                                         # recommendations, reflections, restart-book,
                                         # restart-coach, search-book, shelf, taste-extract
data/
  curated_books.csv                      # Original 32 verified books
  curated_expand_candidates.csv          # Expanded 60 lookups (47 verified & seeded)
phase-0/                                 # Versioned SQL migrations 001–011 (UP/DOWN)
                                         # 011_cookie_jar_and_pages.sql awaits approval
phase-1/                                 # Active Open Library lookup, CSV seed, embed & cover scripts
phase-2/                                 # pii_filter, distress_filter, lib/{pg_pool,auth,goals,recommendations,search_matches}
phase-3/                                 # Sarvam AI modules + usage_guard
phase-4/                                 # 9 unit test files (59 tests)
```

## 6. Database Migrations (`phase-0/`)
- **Applied on `dev-b1`:** `001`–`010` (`users`, `login_attempts`, `books` with `source`, `is_recommendable`, `content_note`, `cover_id`, `owner_id`, `embedding vector(768)`, `user_books` with `want_to_read` / `stopping_spot` / `finish_feeling`, `reflections`, `activity_events`, `daily_goals`, `ai_usage` with nullable `user_id` + `anon_key`).
- **Pending approval (NOT run yet):** `011_cookie_jar_and_pages.sql` (adds nullable `user_books.total_pages`).

## 7. Verification & Rollback
- **Unit tests:** `npm test` runs **10 test files / 59 tests** covering PII, distress, spend caps, recommendation filtering, taste extraction, restart coach, word/line explainer, cookie math, auto page ranges, and shelf isolation.
- **Rollback:** Revert locally with `git revert <commit>`, or run the `-- DOWN` SQL section of the relevant migration on a throwaway Neon branch first.
