/**
 * Pseudonymous username + password auth helpers (no email, no phone).
 * Uses Node built-in crypto.scryptSync + timingSafeEqual + HMAC-SHA256 session tokens.
 * Requires SESSION_SECRET from env — NO hard-coded fallback.
 */
import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "saar_session";
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOGIN_WINDOW_MINUTES = 15;

export function buildCoverUrl(coverId) {
  if (!coverId || Number(coverId) <= 0) return null;
  return `https://covers.openlibrary.org/b/id/${Number(coverId)}-M.jpg?default=false`;
}

export function normalizeUsername(raw) {
  return String(raw ?? "").trim().toLowerCase();
}

export function isValidUsername(username) {
  return /^[a-z0-9_.-]{3,24}$/.test(normalizeUsername(username));
}

export const ALLOWED_SHELF_STATUSES = [
  "want_to_read",
  "reading",
  "paused",
  "completed",
  "abandoned",
];

export function isValidShelfStatus(status) {
  return ALLOWED_SHELF_STATUSES.includes(status);
}

export function isAdultConfirmed(value) {
  return value === true;
}

export function isValidPassword(password) {
  return typeof password === "string" && password.length >= 6 && password.length <= 128;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (typeof password !== "string" || typeof stored !== "string") return false;
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function getSecret(secret = process.env.SESSION_SECRET) {
  if (!secret || !String(secret).trim()) {
    throw new Error("Missing SESSION_SECRET environment variable.");
  }
  return String(secret);
}

export function signSessionToken(payload, secret = process.env.SESSION_SECRET) {
  const key = getSecret(secret);
  const data = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", key).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifySessionToken(token, secret = process.env.SESSION_SECRET) {
  if (!token || typeof token !== "string") return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const key = getSecret(secret);
  const expectedSig = crypto.createHmac("sha256", key).update(data).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function isRateLimited(failedCount, maxAttempts = MAX_FAILED_LOGIN_ATTEMPTS) {
  return Number(failedCount) >= Number(maxAttempts);
}

export function filterUserShelf(rows, userId) {
  if (!userId) return [];
  return rows.filter((r) => r.user_id === userId);
}
