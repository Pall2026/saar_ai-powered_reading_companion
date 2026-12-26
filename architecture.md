# Saar — System Architecture & MVP Implementation Plan

> **Purpose:** Reference spec for vibe-coding Saar inside Google Antigravity. Keep prompts aligned to this file so future changes do not re-introduce extra services, unnecessary AI calls, or PII leaks.

## 1. Product Summary
Saar is a mobile-first web app (PWA) for adults in India who buy books (physical or ebook) but struggle to finish them. It rebuilds the reading habit through:
- Low-friction, template-based onboarding (including *"What makes reading hard?"*: `focus`, `eye_strain`, `time`, `sleepiness`).
- **3 well-matched recommendations** (English + Hindi from day one).
- Simple library tracking (`reading`, `paused`, `completed`, `abandoned` + reason prompts). No in-app ebook reader and no voice input in MVP.
- Warm, friend-like chapter/page reflections after reading.

## 2. Locked Architecture Decisions
| Layer | Choice | Why |
| :--- | :--- | :--- |
| **App & Backend** | **Next.js (App Router, PWA) on Vercel** | One repo, one deploy, one rollback, no cross-service auth. **No FastAPI / no Render.** |
| **Database** | **Neon Postgres + `pgvector`** | Single relational + vector store (one backup, one rollback). **No ChromaDB.** |
| **Chat / AI Model** | **`sarvam-105b-conversations`** (server-side API routes only) | No reasoning step → lower latency & cost. Strictly **2–3 sentence replies**. |
| **Embeddings** | **`embeddinggemma-2` (768-dim vectors)** | Matches schema; generated **once per book**. Test Hindi/Hinglish retrieval early. |
| **API Keys** | 1 Sarvam key per environment (`dev` / `preview` / `prod`) | Multiple keys do not bypass account-level limits and complicate rotation. |
| **Book Data** | Start with **500 verified books** (not 2,000) | Open Library API/dumps + Project Gutenberg (public domain) + manual QA for ~50 Hindi/Indian titles. |
| **Time Zone** | **IST (`Asia/Kolkata`)** | Count `activity_events` and `ai_usage` days in IST, not UTC. |

## 3. Privacy & PII Guardrails
- **Auth only:** `email` + password (with OTP password recovery) is allowed **strictly for login/account recovery**.
- **AI & Chat layer (Zero PII):** Never ask for, accept, send to Sarvam, log, or store emails, phone numbers, PAN, Aadhaar, account numbers, or OTPs inside chat/reflection text.
- **ISBN-10 vs. Phone Number Filter:** Both are 10 digits. Run the **ISBN-10 checksum** before rejecting 10-digit numbers so valid ISBNs pass. Do **not** promise to catch every bank account number.
- **Tenant Isolation:** User-added rows in `books` (`owner_id IS NOT NULL`) must **never** appear to other users. Every catalog query must filter:
  ```sql
  WHERE owner_id IS NULL OR owner_id = $1
  ```

## 4. Cost Controls ("Call AI Less")
- **Templates first:** Onboarding questions, library status flows, and the first reflection question are static templates (English + Hindi).
- **AI only where it adds warmth:**
  1. 2–3 sentence recommendation reasons (cached per user profile / book match).
  2. One optional follow-up question/reply after a user's reflection.
- **Hard caps:** Track tokens per call in `ai_usage`; enforce daily per-user and global spend limits; cap `max_tokens` per reply.
- **Embed once:** Precompute `embeddinggemma-2` vectors in a one-time seed script, never per request.

## 5. High-Level Request Flow
```text
[Mobile Browser / PWA]
        │
        ▼
[Next.js App Router on Vercel]
  ├── UI Pages (EN / HI templates)
  ├── Auth Routes (email + password + OTP reset, login rate-limiting)
  ├── Library & Reflection APIs (PII filter + owner_id isolation)
  └── AI Proxy API (token cap + ai_usage check + response cache)
        │                          │
        ▼                          ▼
[Neon Postgres + pgvector]   [Sarvam API: sarvam-105b-conversations]
```

## 6. Database Schema (Neon Postgres + `pgvector`)
```sql
-- UP
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,          -- Auth/OTP recovery ONLY; never sent to AI
  password_hash TEXT NOT NULL,
  preferred_lang TEXT NOT NULL CHECK (preferred_lang IN ('en', 'hi')),
  reading_barrier TEXT[] DEFAULT '{}', -- focus | eye_strain | time | sleepiness
  daily_minutes INT CHECK (daily_minutes BETWEEN 5 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE login_attempts (
  id BIGSERIAL PRIMARY KEY,
  identifier_hash TEXT NOT NULL,       -- HMAC of email/IP, not raw PII
  succeeded BOOLEAN NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_hash_time_idx ON login_attempts (identifier_hash, attempted_at DESC);

CREATE TABLE books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = public catalog (500 books)
  isbn10 CHAR(10),                     -- Validate checksum to distinguish from phone numbers
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en', 'hi')),
  page_count INT,
  format TEXT NOT NULL DEFAULT 'physical' CHECK (format IN ('physical', 'ebook')),
  summary TEXT,
  embedding vector(768),               -- embeddinggemma-2; generated once
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX books_owner_idx ON books (owner_id);
CREATE INDEX books_embedding_idx ON books USING hnsw (embedding vector_cosine_ops);

CREATE TABLE user_books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('reading', 'paused', 'completed', 'abandoned')),
  current_page INT DEFAULT 0,
  abandon_reason TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  UNIQUE (user_id, book_id)
);

CREATE TABLE reflections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter_or_page TEXT,
  user_text TEXT NOT NULL,             -- PII-filtered before save & before AI call
  ai_followup TEXT,                    -- Optional single Sarvam reply
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE activity_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,            -- 'read_log' | 'status_change' | 'reflection'
  event_day_ist DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activity_events_user_day_idx ON activity_events (user_id, event_day_ist);

CREATE TABLE ai_usage (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,               -- 'rec_reason' | 'reflection_followup'
  prompt_tokens INT NOT NULL DEFAULT 0,
  completion_tokens INT NOT NULL DEFAULT 0,
  usage_day_ist DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_user_day_idx ON ai_usage (user_id, usage_day_ist);

-- DOWN
-- DROP TABLE IF EXISTS ai_usage, activity_events, reflections, user_books, books, login_attempts, users;
-- DROP EXTENSION IF EXISTS vector;
```

## 7. Phase-Wise Implementation Plan

| Phase | Scope | Your Action / Info to Fill |
| :--- | :--- | :--- |
| **Phase 0 — Setup** | GitHub repo, Vercel project, Neon Postgres (`pgvector`), env vars (`DATABASE_URL`, `SARVAM_API_KEY`, `OTP_EMAIL_API_KEY`). | Create accounts, pick domain/name, list **~50 must-have Hindi/Indian titles**. |
| **Phase 1 — Data (500 Books)** | One-time seed script from Open Library + Project Gutenberg, generate 768-dim `embeddinggemma-2` vectors once. | Review/approve the 500-book JSON/CSV and test 10 Hindi queries against `pgvector`. |
| **Phase 2 — Core App (No AI)** | Next.js PWA, auth + OTP reset + `login_attempts` rate limit, template onboarding, 3-book match, library CRUD, `owner_id` custom books, IST `activity_events`. | Provide EN/HI copy for onboarding options, abandon reasons, and first reflection question. |
| **Phase 3 — Sarvam AI Layer** | Server-side `sarvam-105b-conversations` for rec reasons + 1 optional reflection follow-up, response caching, `ai_usage` daily cap, token limit. | Set daily/monthly Sarvam budget ceiling and 2–3 sample friendly replies (EN + HI). |
| **Phase 4 — Hardening & Launch** | Automated tests, security audit, Vercel preview → prod deploy, rollback dry-run. | Sign off on smoke tests on an actual mobile phone. |

## 8. Required Automated Tests & Rollback
- **Tests:**
  - PII filter: blocks email, PAN, Aadhaar, 10-digit phone numbers; **allows valid ISBN-10** via checksum.
  - Data isolation: User B cannot read or mutate User A's custom `books` row.
  - IST rollover: `23:30 UTC` maps to the next day in `Asia/Kolkata` for `activity_events` and `ai_usage`.
  - Auth & cost caps: `login_attempts` blocks brute-force; `ai_usage` blocks requests above daily cap.
  - Retrieval QA: 10 Hindi + 10 English queries return sensible top-3 books from `pgvector`.
- **Rollback:**
  - App: One-click **Vercel Instant Rollback** to the previous deployment.
  - Database: Versioned `UP` / `DOWN` SQL migrations; test `DOWN` on a Neon branch before prod.
