/**
 * Phase 3: Server-side helpers for Sarvam Document AI (Parse) and Speech-to-Text (Saaras v4).
 * Uses SARVAM_API_KEY from process.env ONLY — never exposed to the browser.
 * Never persists photos or audio files to disk or Postgres.
 */

export const DAILY_PHOTO_LIMIT = 5;
export const DAILY_VOICE_LIMIT = 10;
export const DEFAULT_GLOBAL_DAILY_PHOTO_LIMIT = 30;
export const DEFAULT_GLOBAL_DAILY_VOICE_LIMIT = 60;
export const MAX_QUOTE_WORDS = 100;
export const MAX_VOICE_SECONDS = 30;
// Vercel Serverless Functions cap request bodies at ~4.5 MB
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

export function getMediaLimits(env = process.env) {
  return {
    photoPerCaller: Number(env.DAILY_PHOTO_LIMIT || DAILY_PHOTO_LIMIT),
    voicePerCaller: Number(env.DAILY_VOICE_LIMIT || DAILY_VOICE_LIMIT),
    photoGlobal: Number(env.DAILY_GLOBAL_PHOTO_LIMIT || DEFAULT_GLOBAL_DAILY_PHOTO_LIMIT),
    voiceGlobal: Number(env.DAILY_GLOBAL_VOICE_LIMIT || DEFAULT_GLOBAL_DAILY_VOICE_LIMIT),
  };
}

export const PHOTO_USAGE_PURPOSE = "quote_photo_ocr";
export const VOICE_USAGE_PURPOSE = "voice_stt";

export const SELECT_USER_DAILY_PURPOSE_COUNT_SQL = `
  SELECT COUNT(*)::int AS used_count
  FROM ai_usage
  WHERE user_id = $1
    AND purpose = $2
    AND usage_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date;
`;

export const SELECT_ANON_DAILY_PURPOSE_COUNT_SQL = `
  SELECT COUNT(*)::int AS used_count
  FROM ai_usage
  WHERE anon_key = $1
    AND purpose = $2
    AND usage_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date;
`;

export const SELECT_GLOBAL_DAILY_PURPOSE_COUNT_SQL = `
  SELECT COUNT(*)::int AS used_count
  FROM ai_usage
  WHERE purpose = $1
    AND usage_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date;
`;

export function checkDailyFeatureLimit({ usedToday = 0, limit }) {
  const used = Math.max(0, Number(usedToday) || 0);
  const cap = Math.max(0, Number(limit) || 0);
  return {
    allowed: used < cap,
    used,
    limit: cap,
    remaining: Math.max(0, cap - used),
  };
}

export function countWords(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function enforceMaxWords(text, maxWords = MAX_QUOTE_WORDS) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return { text: "", wordCount: 0, exceeds: false, truncated: false };
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return { text: trimmed, wordCount: words.length, exceeds: false, truncated: false };
  }
  return {
    text: words.slice(0, maxWords).join(" "),
    wordCount: words.length,
    exceeds: true,
    truncated: true,
  };
}

/**
 * Splits OCR markdown/plain text into clean, selectable non-empty lines.
 */
export function splitExtractedLines(rawText) {
  const cleaned = String(rawText ?? "")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```[a-z]*\n?/gi, "").replace(/```/g, ""))
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");

  const lines = [];
  for (const part of cleaned.split(/\r?\n+/)) {
    const line = part.trim();
    if (!line) continue;
    // Skip pure markdown separators or image placeholders
    if (/^[-_=*]{3,}$/.test(line)) continue;
    if (/^!\[.*\]\(.*\)$/.test(line)) continue;
    lines.push(line);
  }
  return lines;
}

/**
 * Collects readable text from various Sarvam Document AI `/results` JSON shapes.
 */
export function extractTextFromDocAiResults(payload) {
  if (!payload) return "";
  if (typeof payload === "string") return payload;

  const chunks = [];
  const pushIfString = (val) => {
    if (typeof val === "string" && val.trim()) chunks.push(val.trim());
  };

  pushIfString(payload.text);
  pushIfString(payload.markdown);
  pushIfString(payload.content);

  if (Array.isArray(payload.documents)) {
    for (const doc of payload.documents) {
      if (Array.isArray(doc?.pages)) {
        for (const page of doc.pages) {
          pushIfString(page?.text);
          pushIfString(page?.markdown);
          pushIfString(page?.content);
          if (Array.isArray(page?.blocks)) {
            const ordered = [...page.blocks].sort(
              (a, b) => (Number(a?.reading_order) || 0) - (Number(b?.reading_order) || 0)
            );
            for (const block of ordered) {
              pushIfString(block?.text);
              pushIfString(block?.content);
            }
          }
        }
      }
      pushIfString(doc?.text);
      pushIfString(doc?.markdown);
    }
  }

  if (Array.isArray(payload.pages)) {
    for (const page of payload.pages) {
      pushIfString(page?.text);
      pushIfString(page?.markdown);
      pushIfString(page?.content);
      if (Array.isArray(page?.blocks)) {
        for (const block of page.blocks) {
          pushIfString(block?.text);
          pushIfString(block?.content);
        }
      }
    }
  }

  if (Array.isArray(payload.blocks)) {
    for (const block of payload.blocks) {
      pushIfString(block?.text);
      pushIfString(block?.content);
    }
  }

  if (Array.isArray(payload.results)) {
    for (const item of payload.results) {
      const nested = extractTextFromDocAiResults(item);
      if (nested) chunks.push(nested);
    }
  }

  if (payload.result && typeof payload.result === "object") {
    const nested = extractTextFromDocAiResults(payload.result);
    if (nested) chunks.push(nested);
  }

  if (payload.data && typeof payload.data === "object") {
    const nested = extractTextFromDocAiResults(payload.data);
    if (nested) chunks.push(nested);
  }

  // Deduplicate exact repeated chunks while preserving reading order
  const seen = new Set();
  const unique = [];
  for (const c of chunks) {
    if (!seen.has(c)) {
      seen.add(c);
      unique.push(c);
    }
  }
  return unique.join("\n");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calls Sarvam Document AI v1 Parse API (async job: create -> poll status -> fetch results).
 * Docs: https://docs.sarvam.ai/ — POST /doc-ai/v1/job/parse
 */
export async function extractTextWithSarvam({
  fileBuffer,
  fileName = "page.jpg",
  mimeType = "image/jpeg",
  language = "en-IN",
  apiKey = process.env.SARVAM_API_KEY,
  timeoutMs = 25000,
  pollIntervalMs = 1200,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    const err = new Error("SARVAM_API_KEY is not configured.");
    err.code = "missing_api_key";
    throw err;
  }

  const form = new FormData();
  const blob = new Blob([fileBuffer], { type: mimeType || "image/jpeg" });
  form.append("file", blob, fileName);
  form.append("language", language);
  form.append("output_format", "md");

  const startTime = Date.now();
  const createRes = await fetchImpl("https://api.sarvam.ai/doc-ai/v1/job/parse", {
    method: "POST",
    headers: { "api-subscription-key": apiKey },
    body: form,
    signal: AbortSignal.timeout(Math.min(15000, timeoutMs)),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => "");
    const err = new Error(`Document AI submit failed (HTTP ${createRes.status}): ${errText.slice(0, 200)}`);
    err.status = createRes.status;
    err.code = "ocr_submit_failed";
    throw err;
  }

  const created = await createRes.json();
  const jobId = created?.job_id ?? created?.id;
  if (!jobId) {
    const err = new Error("Document AI did not return a job_id.");
    err.code = "ocr_missing_job_id";
    throw err;
  }

  // Poll until completed / partially_completed / failed / rejected
  let status = String(created?.status || "queued").toLowerCase();
  while (!["completed", "partially_completed", "failed", "rejected"].includes(status)) {
    if (Date.now() - startTime >= timeoutMs) {
      const err = new Error("Document reading timed out. Please try a clearer photo or type the line.");
      err.code = "ocr_timeout";
      throw err;
    }
    await sleep(pollIntervalMs);
    const statusRes = await fetchImpl(`https://api.sarvam.ai/doc-ai/v1/job/${jobId}/status`, {
      method: "GET",
      headers: { "api-subscription-key": apiKey },
      signal: AbortSignal.timeout(8000),
    });
    if (!statusRes.ok) {
      const err = new Error(`Document AI status failed (HTTP ${statusRes.status}).`);
      err.status = statusRes.status;
      err.code = "ocr_status_failed";
      throw err;
    }
    const statusData = await statusRes.json();
    status = String(statusData?.status || "").toLowerCase();
  }

  if (status === "failed" || status === "rejected") {
    const err = new Error("Could not read text from this photo. Try a sharper, well-lit page.");
    err.code = `ocr_${status}`;
    throw err;
  }

  const resultsRes = await fetchImpl(
    `https://api.sarvam.ai/doc-ai/v1/job/${jobId}/results?format=json`,
    {
      method: "GET",
      headers: { "api-subscription-key": apiKey },
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!resultsRes.ok) {
    const err = new Error(`Document AI results failed (HTTP ${resultsRes.status}).`);
    err.status = resultsRes.status;
    err.code = "ocr_results_failed";
    throw err;
  }

  const resultsJson = await resultsRes.json();
  const rawText = extractTextFromDocAiResults(resultsJson);
  const lines = splitExtractedLines(rawText);
  return { jobId, status, rawText, lines };
}

/**
 * Strips browser codec suffixes like `audio/webm;codecs=opus` -> `audio/webm`
 * so Sarvam Speech-to-Text accepts browser MediaRecorder blobs.
 */
export function normalizeAudioMimeType(rawMimeType, fileName = "voice.webm") {
  const base = String(rawMimeType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const mime = base || "audio/webm";
  const extByMime = {
    "audio/webm": "webm",
    "audio/mp4": "mp4",
    "audio/m4a": "m4a",
    "audio/x-m4a": "m4a",
    "audio/ogg": "ogg",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/aac": "aac",
    "audio/flac": "flac",
  };
  const ext = extByMime[mime] || "webm";
  const baseName = String(fileName || "voice").replace(/\.[^.]+$/, "") || "voice";
  return { mimeType: mime, fileName: `${baseName}.${ext}` };
}

/**
 * Calls Sarvam Speech-to-Text REST API (Saaras v4, max 30 seconds).
 * Docs: https://docs.sarvam.ai/ — POST /speech-to-text
 */
export async function transcribeAudioWithSarvam({
  fileBuffer,
  fileName = "voice.webm",
  mimeType = "audio/webm",
  languageCode = "hi-IN",
  mode = "codemix",
  apiKey = process.env.SARVAM_API_KEY,
  timeoutMs = 20000,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    const err = new Error("SARVAM_API_KEY is not configured.");
    err.code = "missing_api_key";
    throw err;
  }

  const normalized = normalizeAudioMimeType(mimeType, fileName);
  const form = new FormData();
  const blob = new Blob([fileBuffer], { type: normalized.mimeType });
  form.append("file", blob, normalized.fileName);
  form.append("model", "saaras:v4");
  if (languageCode) form.append("language_code", languageCode);
  if (mode) form.append("mode", mode);

  const res = await fetchImpl("https://api.sarvam.ai/speech-to-text", {
    method: "POST",
    headers: { "api-subscription-key": apiKey },
    body: form,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const err = new Error(`Speech-to-Text failed (HTTP ${res.status}): ${errText.slice(0, 200)}`);
    err.status = res.status;
    err.code = "stt_failed";
    throw err;
  }

  const data = await res.json();
  return {
    transcript: String(data?.transcript ?? "").trim(),
    languageCode: data?.language_code ?? languageCode ?? null,
    languageProbability: data?.language_probability ?? null,
  };
}
