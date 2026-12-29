import { NextResponse } from "next/server";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { detectBlockedSensitiveContent, filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { hashAnonIdentifier, INSERT_AI_USAGE_SQL } from "../../../phase-3/usage_guard.mjs";
import {
  checkDailyFeatureLimit,
  countWords,
  extractTextWithSarvam,
  getMediaLimits,
  MAX_PHOTO_BYTES,
  PHOTO_USAGE_PURPOSE,
  SELECT_ANON_DAILY_PURPOSE_COUNT_SQL,
  SELECT_GLOBAL_DAILY_PURPOSE_COUNT_SQL,
  SELECT_USER_DAILY_PURPOSE_COUNT_SQL,
  splitExtractedLines,
} from "../../../phase-3/media_capture.mjs";

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

/**
 * POST /api/quote-photo
 * - Multipart upload: single book page photo (never stored to disk or DB)
 * - Enforces daily limit: 5 photos per user/anon (IST), logged in ai_usage
 * - Calls Sarvam Document AI Parse API server-side using SARVAM_API_KEY
 * - Runs PII & distress checks on extracted text before returning
 */
export async function POST(req) {
  if (!process.env.SARVAM_API_KEY) {
    return NextResponse.json(
      { error: "Photo reading is not configured right now. You can type your quote instead.", allowTyping: true },
      { status: 503 }
    );
  }

  let formData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Could not read the uploaded photo. Please try again or type your quote.", allowTyping: true },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  const rawUserId = formData.get("userId");
  const userId = rawUserId && String(rawUserId).trim() ? String(rawUserId).trim() : null;
  const language = String(formData.get("language") || "en-IN").trim();

  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    return NextResponse.json(
      { error: "Please choose one page photo to scan.", allowTyping: true },
      { status: 400 }
    );
  }

  if (file.size > MAX_PHOTO_BYTES) {
    return NextResponse.json(
      { error: "Photo is too large (max 4 MB). Try a smaller photo or type the quote.", allowTyping: true },
      { status: 413 }
    );
  }

  const mimeType = String(file.type || "image/jpeg").toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
    return NextResponse.json(
      { error: "Please upload a JPG, PNG, or WebP photo of one page.", allowTyping: true },
      { status: 400 }
    );
  }

  const isAnonymous = !userId;
  const anonKey = isAnonymous ? getAnonKey(req) : null;

  try {
    const limits = getMediaLimits();
    const globalRes = await queryWithRetry(SELECT_GLOBAL_DAILY_PURPOSE_COUNT_SQL, [PHOTO_USAGE_PURPOSE]);
    const globalLimitCheck = checkDailyFeatureLimit({
      usedToday: globalRes.rows[0]?.used_count ?? 0,
      limit: limits.photoGlobal,
    });
    if (!globalLimitCheck.allowed) {
      console.warn("[quote-photo] reason=global_daily_limit_reached", {
        used: globalLimitCheck.used,
        limit: limits.photoGlobal,
      });
      return NextResponse.json(
        {
          error: "Today's app-wide photo scan limit has been reached. You can still type your quote.",
          reason: "global_daily_limit_reached",
          remainingToday: 0,
          allowTyping: true,
        },
        { status: 429 }
      );
    }

    const countRes = isAnonymous
      ? await queryWithRetry(SELECT_ANON_DAILY_PURPOSE_COUNT_SQL, [anonKey, PHOTO_USAGE_PURPOSE])
      : await queryWithRetry(SELECT_USER_DAILY_PURPOSE_COUNT_SQL, [userId, PHOTO_USAGE_PURPOSE]);

    const limitCheck = checkDailyFeatureLimit({
      usedToday: countRes.rows[0]?.used_count ?? 0,
      limit: limits.photoPerCaller,
    });

    if (!limitCheck.allowed) {
      console.warn("[quote-photo] reason=daily_limit_reached", { used: limitCheck.used, limit: limits.photoPerCaller });
      return NextResponse.json(
        {
          error: `You've used today's ${limits.photoPerCaller} photo scans. You can still type your quote.`,
          reason: "daily_limit_reached",
          remainingToday: 0,
          allowTyping: true,
        },
        { status: 429 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await extractTextWithSarvam({
      fileBuffer: buffer,
      fileName: file.name || "page.jpg",
      mimeType,
      language,
    });

    // Log usage right after Sarvam call (0 chat tokens, counted by row per IST day)
    await queryWithRetry(INSERT_AI_USAGE_SQL, [userId, anonKey, PHOTO_USAGE_PURPOSE, 0, 0]).catch(() => {});

    const sensitivePhotoCheck = detectBlockedSensitiveContent(result.rawText || "", { isPhotoOcr: true });
    if (sensitivePhotoCheck.blocked) {
      return NextResponse.json(
        {
          piiBlocked: true,
          error: sensitivePhotoCheck.message,
          reasons: sensitivePhotoCheck.reasons,
          lines: [],
          text: "",
          wordCount: 0,
          remainingToday: Math.max(0, limitCheck.remaining - 1),
        },
        { status: 400 }
      );
    }

    const pii = filterPii(result.rawText || "");
    const safeLines = splitExtractedLines(pii.sanitized);
    const safeText = safeLines.join("\n");
    const distressCheck = detectDistress(safeText);

    if (distressCheck.distress) {
      return NextResponse.json({
        distress: true,
        emergency: distressCheck.emergency,
        helpline: distressCheck.helpline,
        supportMessage: distressCheck.message.en,
        lines: [],
        text: "",
        wordCount: 0,
        piiRedacted: !pii.safe,
        remainingToday: Math.max(0, limitCheck.remaining - 1),
      });
    }

    if (safeLines.length === 0) {
      return NextResponse.json(
        {
          error: "We couldn't find clear text on this photo. Try a sharper, well-lit page or type the line.",
          reason: "empty_ocr",
          remainingToday: Math.max(0, limitCheck.remaining - 1),
          allowTyping: true,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      distress: false,
      lines: safeLines,
      text: safeText,
      wordCount: countWords(safeText),
      piiRedacted: !pii.safe,
      remainingToday: Math.max(0, limitCheck.remaining - 1),
    });
  } catch (err) {
    console.warn("[quote-photo] error:", { code: err?.code, status: err?.status });
    return NextResponse.json(
      {
        error: err?.code === "ocr_timeout"
          ? "Reading the photo took too long. Try again or type the quote."
          : "Couldn't read that photo just now. Please try again or type your quote.",
        reason: err?.code || "ocr_error",
        allowTyping: true,
      },
      { status: 502 }
    );
  }
}
