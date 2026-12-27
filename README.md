# Saar — AI-Powered Reading Companion

**Read more. Remember more.**

Saar is an AI-powered reading companion designed for adults (18+) in India who want to build a consistent reading habit but struggle to finish books, find the motivation to return to reading, or remember what they have read.

Instead of overwhelming readers with ambitious reading targets, Saar encourages small, achievable daily steps. It helps readers discover books based on their interests, restart books they have left unfinished, build personalised reading challenges, and preserve meaningful quotes and reflections.

Powered by Sarvam AI, Saar aims to make reading a more consistent, personal and rewarding experience.

---

## Table of Contents

- [The Problem](#the-problem)
- [What Saar Does](#what-saar-does)
- [Features](#features)
- [Technology Stack](#technology-stack)
- [How It Works](#how-it-works)
- [Project Status](#project-status)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Running Tests](#running-tests)
- [Architecture](#architecture)
- [Safety and Privacy](#safety-and-privacy)
- [Limitations and Future Scope](#limitations-and-future-scope)
- [Credits](#credits)

---

## The Problem

Many people buy books with the intention of reading them but lose momentum after a few pages. Some switch between multiple books, struggle to find time to read, or find it difficult to return after a long break.

Even when people finish reading, they may forget the ideas, passages and insights that made the book meaningful.

Saar addresses these challenges through three connected experiences:

1. **Discover:** Find books based on personal interests and preferences.
2. **Build a habit:** Follow realistic reading goals and personalised challenges.
3. **Remember:** Save meaningful passages, thoughts and reflections.

---

## What Saar Does

Saar combines AI-powered book discovery, personalised reading support and knowledge capture in one reading companion.

### 1. Personalised Book Discovery

- Five-step onboarding to understand reading preferences.
- Users can mention books, films, TV shows, series or videos they have enjoyed.
- AI extracts interests and uses them to identify relevant books.
- Recommends up to three books from a curated catalogue of 154 verified books across 19 genres.
- Uses semantic embeddings to match reader preferences with book descriptions.
- Labels weaker matches as "Something different" rather than presenting every recommendation as a perfect match.
- Displays content-note tags on recommendation cards.

### 2. Library and Reading Challenges

Saar separates the personal library from active reading challenges.

**Library**

Users can organise their books into:
- All
- Active
- To read
- Paused
- Done

Adding a book to the library does not automatically create a reading challenge. Users decide whether they want to start a challenge or keep the book for later.

**Reading Challenges**

- Start a personalised challenge for a selected book.
- Pause and resume challenges.
- Follow manageable reading goals.
- Track reading progress independently of the library.
- Choose when to return to a paused challenge.

### 3. AI-Powered Restart Coach

For readers who have abandoned a book or lost their reading momentum.

The Restart Coach:
- Understands the specific difficulty described by the reader.
- Provides a personalised reading goal.
- Suggests an actionable next step.
- Offers an alternative approach if the reader gets stuck.
- Supports typed or spoken descriptions of reading difficulties.

The API endpoint is `POST /api/restart-coach`.

The `target_pages` value is clamped to `1..round(minutes × 0.7)` to keep suggested goals within the configured time-based limit.

### 4. Ask Saar — In-Context Reading Assistant

Ask Saar helps readers understand unfamiliar words, sentences and ideas without interrupting their reading experience.

- Opens as an expandable bottom sheet on mobile.
- Opens as a right-side drawer on desktop.
- Keeps the user on the current reading-goal screen.
- Supports multi-turn conversations.
- Explains unfamiliar words and passages in simple English.
- Offers a "Show in Hindi" option.
- Includes a camera feature to capture a physical book page and ask questions about it.

API endpoint: `POST /api/explain-sentence`.

### 5. Quotes and Reflections

Saar distinguishes between an author's words and a reader's own thoughts.

**Quotes**

Save exact passages from books along with:
- Book title
- Author
- Page number
- Date saved

Users can:
- Type quotes manually.
- Extract quotes from photographs of physical book pages.
- Capture quotes through voice input.
- Add multiple quotes from the same page.

Quotes are limited to 100 words and are private.

**Reflections**

Capture personal thoughts, opinions, questions and takeaways.

- Write reflections manually.
- Use microphone input.
- Link a reflection to a book, if desired.
- Save general reflections that are not connected to a particular book.

### 6. Photo-Based Quote Capture

Users can photograph a page from a physical book and extract selected passages.

Implementation:
- Uses Sarvam Document AI.
- Endpoint: `/doc-ai/v1/job/parse`.
- Supports tested English and Hindi book pages.
- Resizes images in the browser before uploading.
- Allows users to select and edit extracted text.
- Does not store uploaded photographs.

Configured limits:
- 5 scans per day per caller.
- 30 scans per day across the application.

Usage is logged in `ai_usage`.

### 7. Voice Notes and Speech-to-Text

Readers can use their voice to capture quotes and reflections.

Implementation:
- Uses Sarvam Speech-to-Text.
- Model: `saaras:v4`.
- Supports Hinglish through `mode=codemix`.
- Maximum audio duration: 30 seconds.
- Handles browser audio MIME types such as `audio/webm;codecs=opus`.
- Does not store uploaded audio.

Configured limits:
- 10 voice notes per day per caller.
- 60 voice notes per day across the application.

### 8. Profile and Reading Jar

The profile brings together the reader's progress and reading activity.

It includes:
- Completed books.
- Reading Jar progress (`X / 5 books`).
- Library shelf breakdown.
- Links to Home, Library and Saved sections.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend and application | Next.js 15, App Router |
| Backend | Next.js API routes |
| Database | Neon Postgres |
| Vector search | pgvector |
| AI conversations | Sarvam 105B Conversations |
| Embeddings | Sarvam `embeddinggemma-2` |
| Document extraction | Sarvam Document AI |
| Speech-to-text | Sarvam `saaras:v4` |
| Book metadata and covers | Open Library |
| Deployment target | Vercel |

### AI Models and APIs

| Model / Service | Purpose |
|---|---|
| `sarvam-105b-conversations` | Preference extraction, recommendations, reading support and structured AI responses |
| `embeddinggemma-2` | 768-dimensional embeddings for semantic book matching |
| Sarvam Document AI | Extracting text from photographed book pages |
| `saaras:v4` | Speech-to-text and Hinglish voice input |

---

## How It Works

Saar uses a combination of server-side API routes, AI models, embeddings and a PostgreSQL database.

### Book Discovery Flow

1. The reader completes onboarding and shares their interests.
2. The Next.js server sends the relevant information to Sarvam.
3. Sarvam extracts the reader's preferences.
4. The preferences are converted into 768-dimensional embeddings.
5. Neon Postgres and pgvector are used to match these embeddings against the curated book catalogue.
6. Recommendations are returned with explanations.

The current catalogue contains 154 verified English-language books across 19 genres.

### Secure API Communication

Sarvam API requests are made through Next.js server routes using the `SARVAM_API_KEY` environment variable.

Requests use Sarvam's HTTPS endpoints and the `api-subscription-key` header. API credentials are not exposed to the browser.

### Usage Monitoring

AI and media usage is recorded in the `ai_usage` table to monitor consumption and enforce configured daily limits.

---

## Project Status

**Status: Work in Progress**

The following implementation details are based on the current development and testing notes.

### Implemented and tested

- [x] Personalised book discovery.
- [x] Five-step onboarding.
- [x] Semantic book matching using embeddings.
- [x] Curated catalogue of 154 books.
- [x] Library and reading challenges kept separate.
- [x] AI-powered Restart Coach.
- [x] In-context Ask Saar assistant.
- [x] English explanations and Hindi display option.
- [x] Photo-based quote extraction.
- [x] Voice-based quote and reflection capture.
- [x] Separate Quotes and Reflections sections.
- [x] Profile and Reading Jar.
- [x] Usage monitoring and safety checks.

### Verification

- Automated tests: **67 / 67 passing** (`npm test`).
- Production build: `npm run build` completes successfully.
- Database development branch: `dev-b1`.
- Neon Postgres with pgvector.

### Known incomplete areas

- Full login and account synchronisation are not yet wired into the UI.
- Shelf, quotes and reflections currently use browser `localStorage` without a login popup.
- Auth API exists at `/api/auth`, but the complete account experience is pending.
- Migration `011` is applied on `dev-b1` for per-user `total_pages` when account synchronisation is connected.
- Optional migration `phase-0/012_add_book_setting.sql` is drafted but not yet applied.
- Hindi and other Indian-language books are not yet included in the current curated catalogue.
- Push notifications and reminders are not implemented.
- Password recovery is pending.
- Broader book catalogue coverage is planned.

**Deployment:** The project is prepared for Vercel deployment, with a successful production build. Update this section with the live URL and deployment status once verified.

---

## Getting Started

### Prerequisites

Before running Saar locally, make sure you have:

- Node.js installed.
- npm installed.
- A Neon Postgres database.
- A Sarvam AI API key.
- The required database migrations.

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd saar
```

Replace `YOUR_GITHUB_REPOSITORY_URL` with your actual repository URL.

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a local environment file:

```bash
cp .env.example .env.local
```

Add the required credentials and configuration.

### 4. Run the development server

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

For mobile testing, use a viewport width of approximately 390px.

### 5. Run automated tests

```bash
npm test
```

### 6. Build the production application

```bash
npm run build
```

---

## Environment Variables

The following environment variables are used by the application.

### Required

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string |
| `SARVAM_API_KEY` | Sarvam AI API authentication |
| `SESSION_SECRET` | Session-related secret |

### Optional

| Variable | Purpose |
|---|---|
| `OPEN_LIBRARY_USER_AGENT` | User agent for Open Library requests |
| `DAILY_ANON_TOKEN_CAP` | Daily token limit for anonymous callers |
| `DAILY_USER_TOKEN_CAP` | Daily token limit per user |
| `DAILY_GLOBAL_TOKEN_CAP` | Application-wide daily token limit |
| `DAILY_PHOTO_LIMIT` | Daily photo scans per caller |
| `DAILY_VOICE_LIMIT` | Daily voice notes per caller |
| `DAILY_GLOBAL_PHOTO_LIMIT` | Application-wide daily photo limit |
| `DAILY_GLOBAL_VOICE_LIMIT` | Application-wide daily voice limit |

Use the defaults defined in the application where optional values are not supplied.

**Important:** Never commit `.env.local`, API keys, session secrets or database credentials to GitHub.

---

## Architecture

For a detailed explanation of the application's architecture, API routes, database structure and migrations, see:

[`architecture.md`](./architecture.md)

---

## Safety and Privacy

Saar includes safeguards intended to reduce unnecessary exposure of personal information and control AI usage.

Current safeguards include:

- API credentials remain on the server.
- PII checks for email addresses, PAN, Aadhaar and 10-digit phone numbers.
- An ISBN-10 checksum check to reduce false positives when detecting phone numbers.
- English, Hindi and Hinglish distress checks.
- Emergency support references including 112 and Tele-MANAS 14416.
- Daily AI token and media usage limits.
- Photo and audio uploads are not stored by the relevant processing flows.
- Saved quotes and reflections are private.

These safeguards do not replace professional support or guarantee detection of every sensitive input.

---

## Limitations and Future Scope

Potential future improvements include:

- Curating a larger catalogue of English, Hindi and Indian-language books.
- Connecting user accounts and synchronising reading data across devices.
- Real push notifications and reading reminders.
- Password recovery.
- Improving recommendation quality through continued user feedback.
- Expanding multilingual reading support.
- Improving onboarding reliability and preference recognition through usability testing.

---

## Credits

- **Book metadata and cover images:** [Open Library](https://openlibrary.org/).
- **AI infrastructure:** [Sarvam AI](https://www.sarvam.ai/).
- **Database and vector search:** Neon Postgres and pgvector.
- **Application framework:** Next.js.

Book metadata and cover images are attributed to Open Library. Saar is an independent project and is not affiliated with Open Library or Sarvam AI.

---


