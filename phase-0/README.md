# Phase 0 — Accounts, Env Vars & Database Schema

## Checklist
1. **GitHub:** Ensure your repo is connected to your GitHub remote.
2. **Neon Postgres:** Enable `pgvector` and run [001_initial_schema.sql](./001_initial_schema.sql) in the Neon SQL Editor (or via `psql "$DATABASE_URL" -f phase-0/001_initial_schema.sql`).
3. **Vercel:** Import your repo as a Next.js project (no Render / FastAPI).
4. **Sarvam API:** Create 1 dev key and 1 prod key for `sarvam-105b-conversations`.
5. **Email OTP provider:** Pick one (e.g., Resend) for password-reset OTPs only.
6. **Env vars:** Copy [.env.example](./.env.example) to `.env.local` (never commit real secrets) and add the same keys in Vercel.
