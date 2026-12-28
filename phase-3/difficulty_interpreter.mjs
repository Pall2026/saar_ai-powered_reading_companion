/**
 * Semantic Reading-Difficulty Intelligence Layer (Stage A).
 *
 * Uses Sarvam 105B (`sarvam-105b-conversations`) directly via POST /v1/chat/completions
 * to understand natural-language descriptions of reading experiences WITHOUT forcing
 * them into predefined keyword buckets or the legacy 8-category enum.
 *
 * Key design principles:
 * 1. Explicit `input_kind` distinction:
 *    - "reading_difficulty"      : recurring or concrete barrier to reading
 *    - "reader_preference"       : style/format/time preference, not a problem
 *    - "temporary_circumstance"  : one-off situation (travel, guests, illness today)
 *    - "information_request"     : asking a factual question about the book/app
 *    - "no_intervention_needed"  : positive update, greeting, or statement needing no fix
 * 2. Open-ended semantic fields (`primary_barrier`, `underlying_trigger`,
 *    `secondary_barriers`, `causal_sequence`) so novel barriers are preserved verbatim.
 * 3. Never invents emotions, psychological conditions, or clinical diagnoses.
 * 4. Clarification is asked ONLY when missing information would materially change
 *    the reading intervention (never solely because confidence < 0.45).
 * 5. Emergency regex fallback is strictly flagged as `source: "emergency_regex_fallback"`
 *    and `is_semantic: false` — never presented as equivalent to semantic understanding.
 */
import { classifyReadingProfile } from "./restart_coach.mjs";

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_INTERPRETER_MODEL = "sarvam-105b-conversations";

export const VALID_INPUT_KINDS = [
  "reading_difficulty",
  "reader_preference",
  "temporary_circumstance",
  "information_request",
  "no_intervention_needed",
  "unclear",
];

const CLINICAL_DIAGNOSIS_PATTERN =
  /\b(adhd|addiction|addicted|anxiety\s+disorder|depression|depressed|clinical|dyslexi\w*|ocd|trauma|bipolar|mental\s+illness|attention\s+deficit|compulsive\s+disorder)\b/i;

const VAGUE_ONLY_PATTERN =
  /^(?:idk|dunno|not\s+sure|just\s+stuck|stuck|meh|nothing|hmm+|same|no\s+idea|whatever|idk\s+just\s+stuck|not\s+feeling\s+it|something\s+feels?\s+off|can'?t\s+explain|hard\s+to\s+say|something|stuff)[.!?\s]*$/i;

/**
 * Checks whether the reader's own text explicitly mentioned a clinical/diagnostic word.
 * We must NEVER introduce diagnostic labels the reader did not themselves use.
 */
export function findInventedClinicalLabel(profile, rawInput = "") {
  if (!profile) return null;
  const userLower = String(rawInput || "").toLowerCase();
  const outputText = [
    profile.primary_barrier,
    profile.underlying_trigger,
    ...(Array.isArray(profile.secondary_barriers) ? profile.secondary_barriers : []),
    ...(Array.isArray(profile.causal_sequence) ? profile.causal_sequence : []),
    profile.emotional_context,
    profile.suggested_intervention,
  ]
    .filter(Boolean)
    .join(" ");

  const match = outputText.match(CLINICAL_DIAGNOSIS_PATTERN);
  if (!match) return null;
  const term = match[0].toLowerCase();
  if (userLower.includes(term)) return null;
  return `invented_clinical_label:${term}`;
}

export function buildInterpreterPrompt({ title = "", stoppingSpot = "", problem = "" }) {
  const system = [
    "You are Saar's semantic reading-context interpreter for adults in India reading fiction and non-fiction for leisure.",
    "Your ONLY job is to accurately understand what the reader means. Do NOT write a daily reading goal yet.",
    "Classify `input_kind` as EXACTLY one of:",
    '- "reading_difficulty": ANY recurring, ongoing, or metaphorical barrier making it hard to read, follow, enjoy, start, or return to the book — including ongoing busy schedules, office hours, commutes, chores, recurring noisy homes, evening fatigue/sleepiness, or idioms about unfinished books.',
    '- "reader_preference": a neutral preference about WHEN, WHERE, or HOW they enjoy reading (e.g. likes reading with tea, prefers audiobooks, likes slow sci-fi before sleep).',
    '- "temporary_circumstance": STRICTLY a one-off, unusual short-term event happening right now/today/yesterday (e.g. guests visiting today, on a train tonight without charger, tooth removed today, glasses broke yesterday). Do NOT use this for ongoing work/commute/household routines.',
    '- "information_request": asking a question about the book, chapters, or how Saar works.',
    '- "no_intervention_needed": positive update, excitement, or casual note needing no problem-solving (NOT complaints, metaphors for struggling, emotional heaviness, or vague stuck feelings).',
    '- "unclear": genuinely vague input where missing context materially changes how to help (e.g. "meh", "not sure", "idk just stuck", "something feels off").',
    "If a reader expresses emotional heaviness or sadness about the story (e.g. the book feels heavy/sad right now), do NOT automatically assume it is either a problem to fix or a no-intervention note: acknowledge `emotional_context`, preserve uncertainty (`needs_clarification: true` with a gentle optional question about whether they want to slow down, take a short breather, or keep reading as usual), and keep `input_kind` as \"unclear\" unless they explicitly say it is stopping them from reading.",
    "If a reader uses figurative language or metaphors about struggling (e.g. abandoning books, huge stacks, feeling drained), interpret the underlying reading difficulty rather than taking it literally.",
    "Use open-ended, clear, plain English for barriers — do NOT force inputs into predefined categories.",
    "If the user describes a chain of connected difficulties (cause -> effect), preserve the FULL order in `causal_sequence` and put the root cause in `underlying_trigger`, primary obstacle in `primary_barrier`, and additional obstacles in `secondary_barriers`.",
    "If `input_kind` is \"information_request\" or \"no_intervention_needed\", set `primary_barrier` to null, `underlying_trigger` to null, `secondary_barriers` to [], and `causal_sequence` to [].",
    "STRICT ANTI-HALLUCINATION RULES:",
    "- Set `emotional_context` to null unless the user explicitly expressed an emotion (e.g. frustrated, guilty, anxious, bored, excited, embarrassed).",
    "- NEVER diagnose or imply ADHD, addiction, depression, anxiety disorder, dyslexia, or poor attention span.",
    "- NEVER invent book plot details, page numbers, or motivations the user did not express.",
    "- Set `reconsider_book_requested` to true ONLY if the user explicitly wants to drop, quit, or replace this book.",
    "- Set `needs_clarification` to true ONLY when the note is genuinely vague or lacks enough information to help meaningfully (for example: 'meh', 'just stuck', 'not sure', 'something feels off', 'not feeling it'). NEVER invent a specific chapter problem for a vague note. Do NOT ask for clarification when the user already gave enough context to help gently.",
    "- Keep `suggested_intervention` optional, gentle, and leisure-friendly (NEVER academic tasks, memorising, skipping paragraphs, or jumping to summaries). Set to null if `input_kind` is \"information_request\" or \"no_intervention_needed\".",
    "Understand informal phrasing, typos, grammatical errors, and Hinglish naturally.",
    'Respond with ONLY valid JSON matching this schema:',
    '{"input_kind":"reading_difficulty|reader_preference|temporary_circumstance|information_request|no_intervention_needed|unclear","primary_barrier":string|null,"underlying_trigger":string|null,"secondary_barriers":string[],"causal_sequence":string[],"reader_intent":string,"emotional_context":string|null,"suggested_intervention":string|null,"reconsider_book_requested":boolean,"confidence":0.0-1.0,"needs_clarification":boolean,"clarification_question":string|null}',
  ].join(" ");

  const user = JSON.stringify({
    book: title || "unspecified",
    where: stoppingSpot || "unspecified",
    readerNote: String(problem || "").trim(),
  });

  return { system, user };
}

function cleanStringOrNull(val, maxLen = 200) {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed || /^(?:none|null|n\/a|unspecified)$/i.test(trimmed)) return null;
  return trimmed.slice(0, maxLen);
}

function cleanStringArray(val, maxItems = 6, maxLen = 160) {
  if (!Array.isArray(val)) return [];
  const out = [];
  for (const item of val) {
    const cleaned = cleanStringOrNull(item, maxLen);
    if (cleaned && !out.includes(cleaned)) out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Validates and normalizes Stage A JSON output.
 * Combines schema checks, anti-hallucination guards, and smart clarification gating
 * (never relying blindly on the LLM's self-reported `confidence`).
 */
export function parseInterpreterJson(rawText, rawInput = "") {
  const cleaned = String(rawText ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { valid: false, error: "invalid_json", data: null, flags: ["invalid_json"] };
  }

  const inputKind = VALID_INPUT_KINDS.includes(parsed?.input_kind)
    ? parsed.input_kind
    : null;
  if (!inputKind) {
    return { valid: false, error: "invalid_input_kind", data: null, flags: ["invalid_input_kind"] };
  }

  const rawConf = Number(parsed?.confidence);
  const modelConfidence = Number.isFinite(rawConf) ? Math.max(0, Math.min(1, rawConf)) : 0.5;
  const flags = [];

  const profile = {
    input_kind: inputKind,
    primary_barrier: cleanStringOrNull(parsed?.primary_barrier),
    underlying_trigger: cleanStringOrNull(parsed?.underlying_trigger),
    secondary_barriers: cleanStringArray(parsed?.secondary_barriers),
    causal_sequence: cleanStringArray(parsed?.causal_sequence),
    reader_intent: cleanStringOrNull(parsed?.reader_intent) || "Read comfortably today.",
    emotional_context: cleanStringOrNull(parsed?.emotional_context, 120),
    suggested_intervention: cleanStringOrNull(parsed?.suggested_intervention, 240),
    reconsider_book_requested: Boolean(parsed?.reconsider_book_requested),
    confidence: Number(modelConfidence.toFixed(3)),
    needs_clarification: Boolean(parsed?.needs_clarification),
    clarification_question: cleanStringOrNull(parsed?.clarification_question, 160),
    source: "semantic_llm",
    is_semantic: true,
    validation_flags: flags,
  };

  // Non-difficulty inputs should not carry hallucinated barriers or unsolicited interventions
  if (inputKind === "information_request" || inputKind === "no_intervention_needed") {
    profile.primary_barrier = null;
    profile.underlying_trigger = null;
    profile.secondary_barriers = [];
    profile.causal_sequence = [];
    profile.suggested_intervention = null;
  }

  // Deterministic anti-hallucination guard for invented clinical labels
  const clinicalViolation = findInventedClinicalLabel(profile, rawInput);
  if (clinicalViolation) {
    flags.push(clinicalViolation);
    return { valid: false, error: clinicalViolation, data: null, flags };
  }

  // Combined ambiguity & clarification decision (does NOT blindly trigger on confidence < 0.45)
  const trimmedInput = String(rawInput || "").trim();
  const isVagueOnly =
    VAGUE_ONLY_PATTERN.test(trimmedInput) ||
    (trimmedInput.split(/\s+/).filter(Boolean).length <= 2 && inputKind === "reading_difficulty" && !profile.primary_barrier);
  if (isVagueOnly && inputKind !== "information_request") {
    profile.input_kind = "unclear";
    profile.primary_barrier = null;
    profile.underlying_trigger = null;
    profile.secondary_barriers = [];
    profile.causal_sequence = [];
    profile.needs_clarification = true;
    flags.push("materially_ambiguous_input");
    if (!profile.clarification_question) {
      profile.clarification_question = "What feels hardest when you pick up the book today — the writing, staying focused, or finding time?";
    }
  } else if (profile.needs_clarification && profile.primary_barrier && profile.underlying_trigger && modelConfidence >= 0.4) {
    // Model already identified clear barrier + trigger; don't stall the reader unnecessarily
    profile.needs_clarification = false;
    profile.clarification_question = null;
    flags.push("clarification_suppressed_sufficient_context");
  }

  if (profile.needs_clarification && !profile.clarification_question) {
    profile.clarification_question = "Could you share a little more about what makes reading hard right now?";
  }

  // Effective reliability combines model confidence + structural completeness
  const hasRichStructure =
    inputKind !== "reading_difficulty" ||
    Boolean(profile.primary_barrier) ||
    profile.needs_clarification;
  if (!hasRichStructure) {
    flags.push("missing_primary_barrier");
    return { valid: false, error: "missing_primary_barrier", data: null, flags };
  }

  return { valid: true, error: null, data: profile, flags };
}

/**
 * Emergency-only fallback using legacy regex profile.
 * EXPLICITLY labelled `source: "emergency_regex_fallback"` and `is_semantic: false`
 * so callers never confuse it with a successful semantic interpretation.
 */
export function buildEmergencyRegexFallback(problem = "", reason = "semantic_unavailable") {
  const legacy = classifyReadingProfile(problem);
  const hasBarrier = legacy.primary !== "other";
  return {
    input_kind: hasBarrier ? "reading_difficulty" : "reading_difficulty",
    primary_barrier: hasBarrier ? legacy.primary.replace(/_/g, " ") : null,
    underlying_trigger: hasBarrier ? legacy.trigger.replace(/_/g, " ") : null,
    secondary_barriers: legacy.secondary.map((s) => s.replace(/_/g, " ")),
    causal_sequence: legacy.pattern ? [legacy.trigger.replace(/_/g, " "), ...legacy.secondary.map((s) => s.replace(/_/g, " "))] : [],
    reader_intent: "Read comfortably today.",
    emotional_context: null,
    suggested_intervention: null,
    reconsider_book_requested: false,
    confidence: 0,
    needs_clarification: !hasBarrier,
    clarification_question: hasBarrier
      ? null
      : "Could you share a little more about what makes picking up this book hard right now?",
    source: "emergency_regex_fallback",
    is_semantic: false,
    legacy_category: legacy.primary,
    fallback_reason: reason,
    validation_flags: ["emergency_regex_fallback", reason],
  };
}

/**
 * Calls Sarvam 105B to semantically interpret the reader's natural-language input.
 * Never throws on API/network failures; returns explicit emergency fallback metadata.
 */
export async function interpretReadingDifficulty({
  title = "",
  stoppingSpot = "",
  problem = "",
  model = DEFAULT_INTERPRETER_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
  timeoutMs = 6000,
  fetchImpl = fetch,
}) {
  if (!String(problem || "").trim()) {
    return {
      valid: true,
      data: {
        input_kind: "no_intervention_needed",
        primary_barrier: null,
        underlying_trigger: null,
        secondary_barriers: [],
        causal_sequence: [],
        reader_intent: "Read comfortably today.",
        emotional_context: null,
        suggested_intervention: null,
        reconsider_book_requested: false,
        confidence: 1,
        needs_clarification: false,
        clarification_question: null,
        source: "empty_input",
        is_semantic: false,
        validation_flags: [],
      },
      promptTokens: 0,
      completionTokens: 0,
      elapsedMs: 0,
      model,
    };
  }

  if (!apiKey) {
    return {
      valid: false,
      data: buildEmergencyRegexFallback(problem, "missing_api_key"),
      promptTokens: 0,
      completionTokens: 0,
      elapsedMs: 0,
      model,
    };
  }

  const { system, user } = buildInterpreterPrompt({ title, stoppingSpot, problem });
  const startMs = Date.now();
  try {
    const res = await fetchImpl(SARVAM_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model,
        max_tokens: 520,
        temperature: 0.15,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsedMs = Date.now() - startMs;
    if (!res.ok) {
      return {
        valid: false,
        data: buildEmergencyRegexFallback(problem, `http_${res.status}`),
        promptTokens: 0,
        completionTokens: 0,
        elapsedMs,
        model,
      };
    }

    const body = await res.json();
    const rawContent = body?.choices?.[0]?.message?.content ?? "";
    const usage = body?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
    const parsed = parseInterpreterJson(rawContent, problem);
    if (!parsed.valid) {
      return {
        valid: false,
        data: buildEmergencyRegexFallback(problem, parsed.error),
        promptTokens: usage.prompt_tokens ?? 0,
        completionTokens: usage.completion_tokens ?? 0,
        elapsedMs,
        model,
      };
    }

    return {
      valid: true,
      data: parsed.data,
      promptTokens: usage.prompt_tokens ?? 0,
      completionTokens: usage.completion_tokens ?? 0,
      elapsedMs,
      model,
    };
  } catch (err) {
    const elapsedMs = Date.now() - startMs;
    const reason = err?.name === "TimeoutError" || err?.name === "AbortError" ? "timeout" : "network_error";
    return {
      valid: false,
      data: buildEmergencyRegexFallback(problem, reason),
      promptTokens: 0,
      completionTokens: 0,
      elapsedMs,
      model,
    };
  }
}
