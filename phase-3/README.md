# Phase 3 — Sarvam AI Layer & Spend Caps

## Included
- [sarvam_client.mjs](./sarvam_client.mjs) — server-side client for **`sarvam-105b-conversations`** (books-only system prompt in EN/HI, `max_tokens: 140`, automatic `filterPii` before calling Sarvam, never logs keys or PII).
- [usage_guard.mjs](./usage_guard.mjs) — IST-day token cap helpers against the `ai_usage` table (`DEFAULT_DAILY_USER_TOKEN_CAP = 3000`).

## Allowed AI Purposes (Call AI Less)
1. `rec_reason` — 2–3 sentence explanation of why a recommended book fits the user.
2. `reflection_followup` — one optional friendly follow-up after the user writes a reflection.

## Your Action / Info to Fill
- Adjust `DEFAULT_DAILY_USER_TOKEN_CAP` in `usage_guard.mjs` to match your monthly Sarvam budget ceiling.
- Test 3 English + 3 Hindi sample prompts once wired into your Next.js API routes.
