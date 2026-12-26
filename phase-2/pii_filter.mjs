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
