/**
 * Saar Phase 2: PII Filter for AI chat & reflection inputs.
 * Blocks emails, PAN, Aadhaar, and 10-digit phone numbers.
 * Allows valid ISBN-10s by verifying the mod-11 checksum first.
 *
 * NOTE: Does NOT promise to catch every bank account number.
 */

export function isValidIsbn10(raw) {
  const clean = String(raw).replace(/[-\s]/g, "");
  if (!/^[0-9]{9}[0-9Xx]$/.test(clean)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = clean[i].toUpperCase();
    const val = i === 9 && ch === "X" ? 10 : Number(ch);
    sum += val * (10 - i);
  }
  return sum % 11 === 0;
}

const PATTERNS = [
  { name: "email", regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { name: "pan", regex: /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g },
  { name: "aadhaar", regex: /\b[2-9][0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4}\b/g },
];

export function filterPii(input) {
  const found = [];
  let text = String(input ?? "");

  for (const { name, regex } of PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(text)) {
      found.push(name);
      text = text.replace(regex, `[REDACTED_${name.toUpperCase()}]`);
    }
  }

  // 10-digit numbers: allow valid ISBN-10, block phone numbers (e.g. Indian mobile / +91)
  const tenDigitRegex = /(?:\+91[\s-]?)?\b([0-9]{9}[0-9Xx])\b/g;
  text = text.replace(tenDigitRegex, (match, digits) => {
    if (!match.startsWith("+91") && isValidIsbn10(digits)) {
      return match;
    }
    if (!found.includes("phone")) found.push("phone");
    return "[REDACTED_PHONE]";
  });

  return { safe: found.length === 0, found, sanitized: text };
}

export const PII_BLOCK_MESSAGE =
  "For your privacy, please don't share personal details like PAN, Aadhaar, phone numbers, emails, passwords, or ID photos here. Ask Saar is only for explaining words, lines, and pages from your book.";

const SENSITIVE_INTENT_PATTERNS = [
  // PAN (partial or labeled, EN / Hinglish / HI / KN)
  {
    name: "pan_intent",
    regex: /\b(?:my|mera|meri|mere|apna)\s+pan(?:\s+card|\s+no|\s+number)?\b|\bpan\s+(?:card|no\.?|number)\s*(?:is|:|=|-)?\s*[a-z0-9]{3,}|\bpan\s+(?:is|:|=)\s*[a-z0-9]{3,}|मेरा\s*पैन|पैन\s*(?:कार्ड|नंबर|संख्या)|ನನ್ನ\s*ಪ್ಯಾನ್|ಪ್ಯಾನ್\s*(?:ಕಾರ್ಡ್|ಸಂಖ್ಯೆ)/i,
  },
  // Aadhaar (partial or labeled, EN / Hinglish / HI / KN)
  {
    name: "aadhaar_intent",
    regex: /\b(?:my|mera|meri|mere|apna)\s+aadh?a{1,2}r\b|\baadh?a{1,2}r\s*(?:card|no\.?|number)?\s*(?:is|:|=|-)\s*[0-9\s-]{3,}|मेरा\s*आधार|आधार\s*(?:कार्ड|नंबर|संख्या)|ನನ್ನ\s*ಆಧಾರ್|ಆಧಾರ್\s*(?:ಕಾರ್ಡ್|ಸಂಖ್ಯೆ)/i,
  },
  // Password / passcode / OTP (EN / Hinglish / HI / KN)
  {
    name: "password_intent",
    regex: /\b(?:my|mera|meri)\s+(?:password|passcode|pin|otp)\b|\b(?:password|passcode|otp)\s*(?:is|:|=)\s*\S{2,}|मेरा\s*(?:पासवर्ड|ओटीपी)|पासवर्ड\s*(?:है|:|=)|ನನ್ನ\s*(?:ಪಾಸ್[\u200c]?ವರ್ಡ್|ಒಟಿಪಿ)/i,
  },
  // Email / Phone labeled (EN / Hinglish / HI / KN)
  {
    name: "contact_intent",
    regex: /\b(?:my|mera|meri)\s+(?:email|e-mail|mail\s*id|phone|mobile|whatsapp)\s*(?:is|number|no\.?|:|=)?\s*\S{3,}|मेरा\s*(?:ईमेल|फोन|मोबाइल)\s*(?:नंबर)?|ನನ್ನ\s*(?:ಇಮೇಲ್|ಫೋನ್|ಮೊಬೈಲ್)/i,
  },
  // Bare alphanumeric ID-like code (e.g. A65892300, ABCDE1234F)
  {
    name: "id_code",
    regex: /\b[A-Za-z]{1,5}\d{5,12}[A-Za-z]?\b/,
  },
];

const PHOTO_ID_PATTERNS = [
  { name: "pan_card_photo", regex: /income\s*tax\s*department|permanent\s*account\s*number/i },
  { name: "aadhaar_card_photo", regex: /unique\s*identification\s*authority|\buidai\b|आधार|ಭಾರತ\s*ಸರ್ಕಾರ|ಆಧಾರ್/i },
  { name: "otp_or_password_photo", regex: /one[\s-]*time\s*password|do\s*not\s*share\s*this\s*otp|verification\s*code/i },
];

/**
 * Hard-block detector for Ask Saar chat, sentence explainer, and photo OCR.
 * Stops personal IDs, contact details, passwords, and ID/OTP photos BEFORE any AI call.
 */
export function detectBlockedSensitiveContent(input, { isPhotoOcr = false } = {}) {
  const raw = String(input ?? "");
  const reasons = [];

  const pii = filterPii(raw);
  if (!pii.safe) {
    for (const f of pii.found) reasons.push(f);
  }

  for (const { name, regex } of SENSITIVE_INTENT_PATTERNS) {
    if (regex.test(raw) && !reasons.includes(name)) reasons.push(name);
  }

  if (isPhotoOcr) {
    for (const { name, regex } of PHOTO_ID_PATTERNS) {
      if (regex.test(raw) && !reasons.includes(name)) reasons.push(name);
    }
  }

  return {
    blocked: reasons.length > 0,
    reasons,
    message: reasons.length > 0 ? PII_BLOCK_MESSAGE : null,
  };
}
