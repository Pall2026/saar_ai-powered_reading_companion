
# Saar — AI-Powered Reading Companion

Many people buy books intending to read them, but lose momentum after a few pages and never finish.
Saar is built for **adults (18+) in India** who want to rebuild a calm, steady reading habit using small daily steps and a gentle books-only guide powered by Sarvam AI.

> **Status: Work in Progress (Not Complete / Not Deployed Yet)**  
> Local development build on Neon Postgres branch **`dev-b1`**.


## What works

*Only features verified by live runs or unit tests (`npm test` → 59 / 59 passing):*
## What works today

- **Find a book:** tell Saar what you enjoyed (a book, show, film
  or video). It suggests up to 3 books from 79 verified titles and
  says when a match is weak.
- **Restart a book:** get a small next step for a book you left.
- **Understand hard English:** get a word explained with an example,
  or a line in easier English, with Hindi.
- **Safety:** filters for personal details such as aadhar and PAN
  numbers.
- **Cost control:** daily limits on AI usage.

Built with Sarvam (`sarvam-105b-conversations` and
`embeddinggemma-2`), Next.js and Neon Postgres with pgvector.
Checked with 59 automated tests.
---

## Tech stack

- **App & API:** Next.js 15 (App Router)
- **Database:** Neon Postgres (`dev-b1`) + `pgvector`
- **AI:** Sarvam `sarvam-105b-conversations` (`/v1/chat/completions`) and `embeddinggemma-2` (`/v2/embeddings`, 768-dim)
- **Book metadata & covers:** **79 verified books** sourced from **[Open Library](https://openlibrary.org/)**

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
- **Database migration `011` not run:** `phase-0/011_cookie_jar_and_pages.sql` (saving per-user editable `total_pages` in Postgres for cookie progress across devices) is awaiting approval.
- **Full login & account sync:** Auth API exists (`/api/auth`), but the UI currently saves shelf/quotes locally in `localStorage` without a login popup.
- **Hindi book catalog:** Current **79 verified books** are English only; Hindi/Indian titles still need curation and embedding.
- **Planned features:** Real push/reminder notifications, password recovery flow, voice input for reflections, and broader book coverage.

---

## Audience & credits

- **Adults 18+ only.**
- Book metadata and cover images credited to **[Open Library](https://openlibrary.org/)**.
- Never commit `.env.local`, API keys, or database URLs.



Demo Video

https://github.com/user-attachments/assets/7446faf8-3487-4d96-89fd-91f8b03575d7


