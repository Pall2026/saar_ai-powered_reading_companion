# Phase 4 — Verification, Launch & Rollback

## Automated Tests (Run Locally)
```bash
node --test phase-2/pii_filter.test.mjs phase-4/usage_guard.test.mjs
```

## Pre-Launch Checklist
- [ ] `phase-0/001_initial_schema.sql` applied on Neon Postgres (`pgvector` enabled).
- [ ] `DATABASE_URL`, `SARVAM_API_KEY`, `OTP_EMAIL_API_KEY`, `SESSION_SECRET` set in Vercel.
- [ ] `books` seeded with 500 curated books (`owner_id = NULL`) and 768-dim `embeddinggemma-2` vectors generated once.
- [ ] 10 Hindi + 10 English retrieval queries checked against `pgvector`.
- [ ] Cross-user test: User B cannot view/edit User A's custom `books` row.
- [ ] IST rollover verified (`23:30 UTC` maps to next IST day in `activity_events` and `ai_usage`).
- [ ] Mobile smoke test completed on a real phone (EN + HI toggle, onboarding, library status, reflection).

## Rollback Plan
- **App:** Vercel Dashboard → Deployments → previous healthy deployment → **Instant Rollback**.
- **Database:** Use the `-- DOWN` section in [001_initial_schema.sql](../phase-0/001_initial_schema.sql) (test on a Neon branch first before running on prod).
