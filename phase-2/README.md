# Phase 2 — Core App (No AI)

## Included
- [pii_filter.mjs](./pii_filter.mjs) & [pii_filter.test.mjs](./pii_filter.test.mjs) — strips email, PAN, Aadhaar, and 10-digit phone numbers (allows valid ISBN-10s via mod-11 checksum). Run tests: `node --test phase-2/pii_filter.test.mjs`.
- [lib/templates.mjs](./lib/templates.mjs) — static EN / HI templates for onboarding (*"What makes reading hard?"*), library statuses, abandon reasons, and first reflection prompt (zero AI cost).
- [lib/db.mjs](./lib/db.mjs) — SQL helpers enforcing `owner_id` isolation on `books` and IST (`Asia/Kolkata`) day tracking in `activity_events`.
- [app/page.jsx](./app/page.jsx) — mobile-first EN / HI onboarding screen starter.
- [app/api/reflections/route.js](./app/api/reflections/route.js) — `POST /api/reflections` route running `filterPii` before save or AI call.

## Next Step (Phase 3)
- Wire `sarvam-105b-conversations` for 2–3 sentence recommendation reasons + 1 optional reflection follow-up, guarded by `ai_usage` daily caps and token limits.
