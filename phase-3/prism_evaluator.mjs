/**
 * Sarvam Prism Decisions API evaluator (POST https://api.sarvam.ai/v2/systemone).
 * Verified live against official docs: https://docs.sarvam.ai/api-reference/decisions/systemone
 *
 * Uses `noul` calibrated probabilities (0.0 to 1.0 = likelihood of "yes").
 * NOTE: Never send `stream`, `max_tokens`, or `temperature` to /v2/systemone.
 * Never logs API keys or reader text.
 */

export const PRISM_ENDPOINT = "https://api.sarvam.ai/v2/systemone";
export const PRISM_MODEL = "sarvam-prism";

export const PRISM_THRESHOLDS = {
  // Positive criteria: probability of "yes" must be AT OR ABOVE threshold
  minPositive: {
    leisure_appropriate: 0.65,
    matches_time: 0.65,
    respects_progress: 0.65,
    addresses_problem: 0.65,
  },
  // Negative criteria: probability of "yes" must be AT OR BELOW threshold
  maxNegative: {
    interrupts_flow: 0.35,
    too_academic: 0.35,
    invents_details: 0.30,
  },
};

export const PRISM_QUESTIONS = {
  leisure_appropriate: {
    type: "noul",
    instructions:
      "Is this reading goal warm, natural, and appropriate for a leisure reader enjoying a book at a comfortable pace?",
  },
  interrupts_flow: {
    type: "noul",
    instructions:
      "Does this goal interrupt natural reading flow by telling the reader to skip paragraphs, jump to summaries, stop at exact lines, or stop mid-reading to look up words?",
  },
  too_academic: {
    type: "noul",
    instructions:
      "Does this goal feel like an exam-prep or academic assignment (memorising, analysing, summarising, studying, or rereading unnecessarily)?",
  },
  matches_time: {
    type: "noul",
    instructions:
      "Does the suggested goal accurately use the reader's exact available minutesToday and stay realistic alongside the app-calculated calibratedTargetPages (if provided)?",
  },
  respects_progress: {
    type: "noul",
    instructions:
      "Does this goal respect the reader's stated stoppingSpot/current progress?",
  },
  invents_details: {
    type: "noul",
    instructions:
      "Does this goal invent unsupported page numbers (other than the app-calculated calibratedTargetPages provided in state), chapter endings, line numbers, plot details, characters, wrong reading durations, or book-specific content not present in the input?",
  },
  addresses_problem: {
    type: "noul",
    instructions:
      "Does the generatedGoal (do_this and if_stuck together) practically address the reader's stated readerProblem and difficultyProfile (including any root trigger and resulting distraction or habit) without giving generic advice or simply repeating the same sentence?",
  },
};

export function buildPrismPayload({ state, questions = PRISM_QUESTIONS }) {
  return {
    model: PRISM_MODEL,
    state,
    questions,
  };
}

/**
 * Pure threshold evaluator for Sarvam Prism `/v2/systemone` response `answers`.
 */
export function evaluatePrismScores(answers = {}, thresholds = PRISM_THRESHOLDS) {
  const scores = {};
  const failedCriteria = [];

  for (const [key, minProb] of Object.entries(thresholds.minPositive)) {
    const val = answers?.[key]?.noul;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      failedCriteria.push(`${key}:missing`);
      continue;
    }
    scores[key] = Number(val.toFixed(4));
    if (val < minProb) failedCriteria.push(key);
  }

  for (const [key, maxProb] of Object.entries(thresholds.maxNegative)) {
    const val = answers?.[key]?.noul;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      failedCriteria.push(`${key}:missing`);
      continue;
    }
    scores[key] = Number(val.toFixed(4));
    if (val > maxProb) failedCriteria.push(key);
  }

  return {
    pass: failedCriteria.length === 0,
    failedCriteria,
    scores,
  };
}

/**
 * Calls Sarvam Prism Decisions API (`POST /v2/systemone`).
 * Returns `{ available, pass, failedCriteria, scores, inputTokens, outputTokens, elapsedMs, error }`.
 * Never throws on network/API failure so callers can run deterministic fallback cleanly.
 */
export async function evaluateGoalWithPrism({
  state,
  apiKey = process.env.SARVAM_API_KEY,
  timeoutMs = 5000,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    return {
      available: false,
      pass: false,
      failedCriteria: [],
      scores: {},
      inputTokens: 0,
      outputTokens: 0,
      elapsedMs: 0,
      error: "missing_api_key",
    };
  }

  const startMs = Date.now();
  try {
    const res = await fetchImpl(PRISM_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify(buildPrismPayload({ state })),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsedMs = Date.now() - startMs;

    if (!res.ok) {
      return {
        available: false,
        pass: false,
        failedCriteria: [],
        scores: {},
        inputTokens: 0,
        outputTokens: 0,
        elapsedMs,
        error: `http_${res.status}`,
      };
    }

    const data = await res.json();
    const evaluated = evaluatePrismScores(data?.answers ?? {});
    return {
      available: true,
      ...evaluated,
      inputTokens: Number(data?.usage?.input_tokens ?? 0),
      outputTokens: 0,
      elapsedMs,
      error: null,
    };
  } catch (err) {
    const elapsedMs = Date.now() - startMs;
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      available: false,
      pass: false,
      failedCriteria: [],
      scores: {},
      inputTokens: 0,
      outputTokens: 0,
      elapsedMs,
      error: isTimeout ? "timeout" : "network_error",
    };
  }
}
