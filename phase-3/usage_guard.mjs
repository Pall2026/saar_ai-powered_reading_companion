/**
 * Phase 3 / B1.1: Daily AI spend cap guard (counted in IST / Asia/Kolkata).
 * Enforces caps for:
 *  - authenticated users (`user_id`)
 *  - anonymous users (`anon_key`, HMAC-hashed with SESSION_SECRET; never stores raw IP)
 *  - global daily ceiling across all users combined
 */
import crypto from "node:crypto";

export function getSpendCaps(env = process.env) {
  return {
    anonCap: Number(env.DAILY_ANON_TOKEN_CAP || 100000),
    userCap: Number(env.DAILY_USER_TOKEN_CAP || 200000),
    globalCap: Number(env.DAILY_GLOBAL_TOKEN_CAP || 2000000),
  };
}

export const DEFAULT_DAILY_ANON_TOKEN_CAP = 100000;
export const DEFAULT_DAILY_USER_TOKEN_CAP = 200000;
export const DEFAULT_DAILY_GLOBAL_TOKEN_CAP = 2000000;

export const SELECT_USER_DAILY_TOKENS_SQL = `
  SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0)::int AS total_tokens
  FROM ai_usage
  WHERE user_id = $1
    AND usage_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date;
`;

export const SELECT_ANON_DAILY_TOKENS_SQL = `
  SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0)::int AS total_tokens
  FROM ai_usage
  WHERE anon_key = $1
    AND usage_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date;
`;

export const SELECT_GLOBAL_DAILY_TOKENS_SQL = `
  SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0)::int AS total_tokens
  FROM ai_usage
  WHERE usage_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date;
`;

export const INSERT_AI_USAGE_SQL = `
  INSERT INTO ai_usage (user_id, anon_key, purpose, prompt_tokens, completion_tokens, usage_day_ist)
  VALUES ($1, $2, $3, $4, $5, (now() AT TIME ZONE 'Asia/Kolkata')::date)
  RETURNING id, usage_day_ist;
`;

/**
 * Requires SESSION_SECRET from environment — NO hard-coded fallback.
 */
export function hashAnonIdentifier(rawIdentifier, secret = process.env.SESSION_SECRET) {
  if (!secret || !String(secret).trim()) {
    throw new Error("Missing SESSION_SECRET environment variable for anonymous HMAC hashing.");
  }
  return crypto.createHmac("sha256", String(secret)).update(String(rawIdentifier || "unknown")).digest("hex").slice(0, 32);
}

export function canCallAi(usedTokensToday, cap = getSpendCaps().userCap) {
  return Number(usedTokensToday) < Number(cap);
}

/**
 * Pure check for both caller cap (user or anonymous) and global daily cap.
 */
export function checkSpendCap({
  isAnonymous = false,
  callerTokensToday = 0,
  globalTokensToday = 0,
  userCap = getSpendCaps().userCap,
  anonCap = getSpendCaps().anonCap,
  globalCap = getSpendCaps().globalCap,
}) {
  if (Number(globalTokensToday) >= Number(globalCap)) {
    return { allowed: false, reason: "global_cap_reached" };
  }
  const activeCap = isAnonymous ? anonCap : userCap;
  if (Number(callerTokensToday) >= Number(activeCap)) {
    return { allowed: false, reason: isAnonymous ? "anon_cap_reached" : "user_cap_reached" };
  }
  return { allowed: true, reason: null };
}
