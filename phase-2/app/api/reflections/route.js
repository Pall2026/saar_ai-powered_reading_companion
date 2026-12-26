import { NextResponse } from "next/server";
import { filterPii } from "../../../pii_filter.mjs";

/**
 * POST /api/reflections
 * Strips PII (email, PAN, Aadhaar, 10-digit phone numbers) BEFORE saving or calling Sarvam.
 * Allows valid ISBN-10s via mod-11 checksum.
 */
export async function POST(req) {
  const body = await req.json();
  const { bookId, chapterOrPage, userText } = body ?? {};

  if (!bookId || !userText || typeof userText !== "string") {
    return NextResponse.json({ error: "bookId and userText are required." }, { status: 400 });
  }

  const pii = filterPii(userText);

  // TODO (Phase 3): save pii.sanitized to `reflections`, log `activity_events` in IST,
  // and optionally request 1 short follow-up from sarvam-105b-conversations under `ai_usage` cap.
  return NextResponse.json({
    accepted: true,
    piiRedacted: !pii.safe,
    redactedTypes: pii.found,
    bookId,
    chapterOrPage: chapterOrPage ?? null,
    sanitizedText: pii.sanitized,
  });
}
