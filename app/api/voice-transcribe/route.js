import { NextResponse } from "next/server";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { hashAnonIdentifier, INSERT_AI_USAGE_SQL } from "../../../phase-3/usage_guard.mjs";
import {
  checkDailyFeatureLimit,
  countWords,
  getMediaLimits,
  MAX_AUDIO_BYTES,
  SELECT_ANON_DAILY_PURPOSE_COUNT_SQL,
  SELECT_GLOBAL_DAILY_PURPOSE_COUNT_SQL,
  SELECT_USER_DAILY_PURPOSE_COUNT_SQL,
  transcribeAudioWithSarvam,
  VOICE_USAGE_PURPOSE,
} from "../../../phase-3/media_capture.mjs";

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

/**
 * POST /api/voice-transcribe
 * - Multipart upload: up to 30s audio note (never stored to disk or DB)
 * - Enforces daily limit: 10 voice notes per user/anon (IST), logged in ai_usage
 * - Calls Sarvam Speech-to-Text REST API (saaras:v4, mode=codemix) server-side
 * - Runs PII & distress checks on transcript before returning
 */
export async function POST(req) {
  if (!process.env.SARVAM_API_KEY) {
    return NextResponse.json(
      { error: "Voice notes are not configured right now. You can type instead.", allowTyping: true },
      { status: 503 }
    );
  }

  let formData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Could not read the audio recording. Please try again or type instead.", allowTyping: true },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  const rawUserId = formData.get("userId");
  const userId = rawUserId && String(rawUserId).trim() ? String(rawUserId).trim() : null;
  const languageCode = String(formData.get("languageCode") || "hi-IN").trim();
  const mode = String(formData.get("mode") || "codemix").trim();

  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    return NextResponse.json(
      { error: "No audio recording was received. Try again or type instead.", allowTyping: true },
      { status: 400 }
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      { error: "The recording was empty. Please speak for a moment or type instead.", allowTyping: true },
      { status: 400 }
    );
  }

  if (file.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Recording is too large. Please keep it under 30 seconds or type instead.", allowTyping: true },
      { status: 413 }
    );
  }

  const isAnonymous = !userId;
  const anonKey = isAnonymous ? getAnonKey(req) : null;

  try {
    const limits = getMediaLimits();
    const globalRes = await queryWithRetry(SELECT_GLOBAL_DAILY_PURPOSE_COUNT_SQL, [VOICE_USAGE_PURPOSE]);
    const globalLimitCheck = checkDailyFeatureLimit({
      usedToday: globalRes.rows[0]?.used_count ?? 0,
      limit: limits.voiceGlobal,
    });
    if (!globalLimitCheck.allowed) {
      console.warn("[voice-transcribe] reason=global_daily_limit_reached", {
        used: globalLimitCheck.used,
        limit: limits.voiceGlobal,
      });
      return NextResponse.json(
        {
          error: "Today's app-wide voice note limit has been reached. You can still type instead.",
          reason: "global_daily_limit_reached",
          remainingToday: 0,
          allowTyping: true,
        },
        { status: 429 }
      );
    }

    const countRes = isAnonymous
      ? await queryWithRetry(SELECT_ANON_DAILY_PURPOSE_COUNT_SQL, [anonKey, VOICE_USAGE_PURPOSE])
      : await queryWithRetry(SELECT_USER_DAILY_PURPOSE_COUNT_SQL, [userId, VOICE_USAGE_PURPOSE]);

    const limitCheck = checkDailyFeatureLimit({
      usedToday: countRes.rows[0]?.used_count ?? 0,
      limit: limits.voicePerCaller,
    });

    if (!limitCheck.allowed) {
      console.warn("[voice-transcribe] reason=daily_limit_reached", { used: limitCheck.used, limit: limits.voicePerCaller });
      return NextResponse.json(
        {
          error: `You've used today's ${limits.voicePerCaller} voice notes. You can still type instead.`,
          reason: "daily_limit_reached",
          remainingToday: 0,
          allowTyping: true,
        },
        { status: 429 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await transcribeAudioWithSarvam({
      fileBuffer: buffer,
      fileName: file.name || "voice.webm",
      mimeType: file.type || "audio/webm",
      languageCode,
      mode,
    });

    await queryWithRetry(INSERT_AI_USAGE_SQL, [userId, anonKey, VOICE_USAGE_PURPOSE, 0, 0]).catch(() => {});

    const pii = filterPii(result.transcript || "");
    const safeTranscript = pii.sanitized.trim();
    const distressCheck = detectDistress(safeTranscript);

    if (distressCheck.distress) {
      return NextResponse.json({
        distress: true,
        emergency: distressCheck.emergency,
        helpline: distressCheck.helpline,
        supportMessage: distressCheck.message.en,
        transcript: "",
        wordCount: 0,
        piiRedacted: !pii.safe,
        remainingToday: Math.max(0, limitCheck.remaining - 1),
      });
    }

    if (!safeTranscript) {
      return NextResponse.json(
        {
          error: "We couldn't hear clear words in that clip. Try speaking closer to the mic or type instead.",
          reason: "empty_transcript",
          remainingToday: Math.max(0, limitCheck.remaining - 1),
          allowTyping: true,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      distress: false,
      transcript: safeTranscript,
      languageCode: result.languageCode,
      wordCount: countWords(safeTranscript),
      piiRedacted: !pii.safe,
      remainingToday: Math.max(0, limitCheck.remaining - 1),
    });
  } catch (err) {
    console.warn("[voice-transcribe] error:", { code: err?.code, status: err?.status });
    return NextResponse.json(
      {
        error: "Couldn't transcribe that voice note just now. Please try again or type instead.",
        reason: err?.code || "stt_error",
        allowTyping: true,
      },
      { status: 502 }
    );
  }
}
