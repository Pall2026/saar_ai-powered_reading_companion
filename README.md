[Saar_User_Help_Guide.pptx](https://github.com/user-attachments/files/36980167/Saar_User_Help_Guide.pptx)# Saar — AI-Powered Reading Companion

Vercel link - https://saarai-poweredreadingcompanion.vercel.app/

**Read more. Remember more.**

Saar is a calm, mobile-first AI reading companion designed for adults in India. It helps readers discover books, return to unfinished reads, build sustainable reading habits, understand difficult passages, and preserve the quotes and ideas that matter to them.

Rather than focusing on reading speed or streaks, Saar makes reading feel manageable, personal and rewarding — a few pages at a time.

---

## Table of Contents

- [The Problem](#the-problem)
- [What Saar Does](#what-saar-does)
- [Features](#features)
- [Screenshots and Demo](#screenshots-and-demo)
- [Technology Stack](#technology-stack)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Database Setup](#database-setup)
- [Running Tests](#running-tests)
- [Project Status](#project-status)
- [Safety and Privacy](#safety-and-privacy)
- [Limitations and Future Scope](#limitations-and-future-scope)
- [Contributing](#contributing)
- [Credits](#credits)


## The Problem

Many people buy books with the intention of reading more but leave them unfinished because of busy schedules, overwhelming page counts, or difficult language.

Most reading apps focus on streaks, targets and reading speed. They don't always address the challenges of returning to an unfinished book, finding time to read, understanding difficult passages or remembering ideas after reading.

Saar aims to make reading more approachable by helping people build a reading habit without unnecessary pressure.

## What Saar Does

Saar helps readers:

- Restart a book they previously left unfinished.
- Discover new books based on their interests and preferences.
- Create realistic daily reading goals.
- Adjust future goals based on how reading sessions felt.
- Understand difficult words, sentences and passages with AI assistance.
- Save meaningful quotes and personal reflections.
- Rediscover previously saved ideas through natural-language search.

## Features

### 1. Personalised Book Discovery

- Choose between Fiction and Non-fiction.
- Select a preferred book language: English or Hindi.
- Share a book, film or television show you enjoyed.
- Set your available reading time and preferred pace.
- Receive up to three book recommendations.
- Apply strict Fiction/Non-fiction category boundaries to recommendations.

### 2. Restart an Unfinished Book

- Search for a book using Open Library.
- Record where you stopped reading.
- Identify what made reading difficult.
- Choose how much time you have today.
- Receive a manageable restart plan.

### 3. Adaptive Reading Goals

- Daily reading goals with page-based progress.
- A seven-day reading rhythm tracker.
- Optional feedback about how a reading session felt.
- Adjustments to future reading goals.
- A preview of tomorrow's goal after completing today's session.
- Option to change today's available reading time.

### 4. Reading Jar

- Track completed books as cookies.
- See books currently in progress.
- Share your Reading Jar as a visual record of progress.

### 5. Ask Saar

An AI reading assistant that helps explain:

- Difficult words.
- Confusing sentences.
- Unfamiliar concepts.
- Passages that need simpler explanations.

Readers can interact through text, voice dictation or book-page photo capture.

Supported interaction languages include English, Hindi, Hinglish and Kannada, where available.

### 6. Saved Quotes and Reflections

- Save meaningful passages from books as quotes.
- Record personal thoughts and reflections.
- Organise saved content into book-wise collections.
- Keep unlinked thoughts in General Reflections.

### 7. Rediscover

A semantic search feature that helps readers find previously saved quotes and reflections by describing what they remember.

For example, a reader can search for an idea about friendship or a passage about loneliness without remembering the original wording or book title.

Rediscover searches saved content rather than retrieving arbitrary passages from books.

### 8. Reader Profile

- Editable name and profile photo.
- Reading preferences.
- Preferred book language.
- Reading buddy invitation option.

## Screenshots and Demo

Add screenshots or a short demonstration video here to show the main reading journey.

Suggested screenshots:

1. Saar home screen.
2. Book discovery and onboarding.
3. Personalised recommendations.
4. Daily reading goal.
5. Ask Saar.
6. Saved quotes and reflections.
7. Rediscover.
8. Reading Jar.

**Live demo:** [Add demo URL when deployed]

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, React |
| Application routing | Next.js App Router |
| Styling and typography | Lora, Plus Jakarta Sans |
| Database | Neon PostgreSQL |
| Vector search | pgvector |
| AI services | Sarvam AI |
| Book discovery and covers | Open Library API |
| Testing | Node.js test runner |

### Sarvam AI Models and Products

All Sarvam AI requests are handled server-side through Next.js API routes. API keys are not exposed to the browser.

| Model / Product | Purpose in Saar |
|---|---|
| `sarvam-105b-conversations` | Understands reading preferences, extracts genres and themes, reranks recommendations, creates restart plans, routes Ask Saar requests and explains difficult passages. |
| `embeddinggemma-2` (768 dimensions) | Powers semantic search for book recommendations and Rediscover. |
| `sarvam-prism` | Evaluates AI-generated reading plans and recommendation quality. |
| `saaras:v4` | Converts voice input into text for Ask Saar and reflections. |
| `doc-ai` | Extracts text from photographs of book pages to help readers save quotes. |

## How It Works

1. **Choose a reading path:** Readers can restart an unfinished book or discover something new.
2. **Understand reading preferences:** Saar collects reading interests, genre preferences, language and available time.
3. **Discover relevant books:** Embeddings and vector search identify relevant books, followed by AI reranking and quality evaluation.
4. **Build a reading rhythm:** Saar creates manageable daily goals and adjusts future goals based on reader feedback.
5. **Ask and understand:** Readers can ask questions about difficult passages through text, voice or photo input.
6. **Save and rediscover:** Quotes and reflections are organised and can later be searched by meaning.

## Architecture

Saar uses a Next.js application with server-side API routes, Neon PostgreSQL and Sarvam AI services.

The recommendation workflow combines:

- Reader preference extraction.
- Book embeddings.
- PostgreSQL vector similarity search through pgvector.
- Sarvam-powered recommendation reranking.
- Prism-based quality evaluation.
- Final recommendation validation.

See [`architecture.md`](./architecture.md) for the detailed system design.

### Repository Structure

```text
app/        # Next.js UI and API routes
data/       # Curated book datasets
phase-0/    # Database migrations and catalogue scripts
phase-1/    # Open Library lookup, seeding, embeddings and covers
phase-2/    # Core libraries, authentication, goals and recommendations
phase-3/    # Sarvam clients, AI workflows, Prism and media handling
phase-4/    # Automated tests and evaluation datasets
```

## Getting Started

### Prerequisites

- Node.js and npm.
- A Neon PostgreSQL database.
- A Sarvam AI API key.
- An Open Library user-agent value.

### Installation

```bash
git clone https://github.com/Pall2026/saar_ai-powered_reading_companion.git

cd saar_ai-powered_reading_companion

npm install

cp .env.example .env.local
```

Add the required environment variables to `.env.local`.

Start the local development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

### Environment Variables

Configure the following variables in `.env.local`:

```env
DATABASE_URL=
SARVAM_API_KEY=
SESSION_SECRET=
OPEN_LIBRARY_USER_AGENT=

DAILY_ANON_TOKEN_CAP=100000
DAILY_USER_TOKEN_CAP=200000
DAILY_GLOBAL_TOKEN_CAP=2000000
```

Never commit `.env.local`, API keys, database credentials or other private secrets to GitHub.

## Database Setup

Saar uses Neon PostgreSQL with pgvector for database storage and semantic search.

The active development database is on the `dev-b1` branch.

Database migrations are maintained in:

```text
phase-0/
```

Migrations `001`–`013` have been applied to the development branch, according to the current project status.

**Note:** Set up your own Neon database and configure `DATABASE_URL` before running database-dependent functionality. Do not use the project's development database credentials.

## Running Tests

Run the main test suite:

```bash
npm test
```

Run selected test files:

```bash
node --test \
  phase-4/daily_feedback.test.mjs \
  phase-4/ask_saar_router.test.mjs \
  phase-4/rec_prism.test.mjs
```

The reported core unit-test result is **86 / 86 passing**.

Test coverage includes core application logic, reading-goal behaviour, AI routing and recommendation evaluation.

## Project Status

<PRIVATE_STATUS_PLACEHOLDER>

- **Development:** Active development on Neon branch `dev-b1`.
- **Deployment:** Not yet deployed to production.
- **Book catalogue:** 198 English and 21 Hindi recommendable books, according to the current development catalogue.
- **Database migrations:** `001`–`013` applied on `dev-b1`.
- **Testing:** 86 / 86 core unit tests passing, as reported by the current project test run.

Saar is a work in progress. Some features and integrations may change as development continues.

## Safety and Privacy

### Personal Information Protection

Saar includes pre-send PII checks in the browser and corresponding server-side validation.

The checks are designed to prevent sensitive information such as the following from entering AI conversations:

- Aadhaar numbers.
- PAN details.
- Indian phone numbers.
- Email addresses.
- Passwords.
- Identity document photos.

Valid ISBN-10 numbers are allowed.

### API Key Protection

Sarvam AI requests are made through server-side API routes. API keys are not exposed directly to the browser.

### Usage Limits

Daily token usage limits are configured for anonymous, individual-user and global usage.

The usage limits follow the `Asia/Kolkata` time zone.

### User Data Isolation

Private restart books, saved quotes, reflections and Rediscover search results are scoped to individual users.

## Limitations and Future Scope

Saar is still under active development. Current limitations and planned improvements include:

- **Full authentication:** Password and OTP verification interfaces are placeholders; full launch authentication still needs to be completed.
- **Catalogue expansion:** Expand the Hindi catalogue, add startup and business titles, and explore Kannada book support.
- **Persistent quote embeddings:** Rediscover currently caches vectors in memory. Persistent vector storage can be introduced as saved libraries grow.
- **Account synchronisation:** Complete persistent account-level synchronisation of user data.
- **Production deployment:** Deploy the application and introduce production monitoring.
- **Further testing:** Expand end-to-end testing across onboarding, recommendations, reading goals, voice input and saved content.

## Contributing

Contributions, suggestions and feedback are welcome.

If you would like to contribute:

1. Fork the repository.
2. Create a branch for your changes.
3. Make your changes and add relevant tests.
4. Run the test suite.
5. Submit a pull request describing your changes.

Please avoid committing API keys, database credentials or personal user data.

## Credits

Saar is built using:

- [Next.js](https://nextjs.org/)
- [Neon PostgreSQL](https://neon.tech/)
- [Sarvam AI](https://www.sarvam.ai/)
- [Open Library](https://openlibrary.org/)



**Saar — Read more. Remember more.**

[Saar_User_Help_Guide.pptx](https://github.com/user-attachments/files/36980170/Saar_User_Help_Guide.pptx)











https://github.com/user-attachments/assets/9f3bb98d-a04a-4116-9bff-271a2a144f98



https://github.com/user-attachments/assets/ab10f806-8b69-4437-9556-430c28255e42

















