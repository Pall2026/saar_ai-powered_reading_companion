# Phase 1 — Data Foundation (500 Books)

## What's already fetched
- [books_catalog.json](./books_catalog.json) — **438 unique books** from Open Library:
  - English: **248** | Hindi: **190**
  - Valid ISBN-10 (checksum passed): **306**
  - With page count: **379**
  - With summary: **89** (349 missing — backfill recommended before embedding)
- [fetch_books.mjs](./fetch_books.mjs) — reproducible fetcher script (`node phase-1/fetch_books.mjs`).
- [seed_books_sample.json](./seed_books_sample.json) — starter format for adding your ~50 must-have Hindi/Indian titles.

## Steps
1. Run `phase-0/001_initial_schema.sql` in Neon Postgres.
2. Merge your ~50 must-have Hindi/Indian titles into `books_catalog.json`.
3. Backfill missing summaries before generating 768-dim `embeddinggemma-2` vectors **once**.
4. Test 10 Hindi + 10 English queries against `pgvector` before starting Phase 2.
