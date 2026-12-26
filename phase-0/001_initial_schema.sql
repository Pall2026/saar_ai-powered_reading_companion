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
