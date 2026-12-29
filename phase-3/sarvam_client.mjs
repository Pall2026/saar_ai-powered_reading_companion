/**
 * Phase 3: Server-side Sarvam API client for Saar.
 * Model: sarvam-105b-conversations (no reasoning step -> lower latency & cost).
 * Rules:
 *  - Books-only guide, warm and gentle, strictly 2-3 sentences.
 *  - Never receives PII (sanitized via filterPii before calling).
 *  - Hard max_tokens cap to enforce cost control.
 */
import { filterPii } from "../phase-2/pii_filter.mjs";

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";
const MAX_TOKENS = 140;

const SYSTEM_PROMPTS = {
  en: "You are Saar, a warm, gentle books-only reading companion. Only discuss books, reading habits, and reflections—never unrelated topics. Reply in 2 to 3 short, friendly sentences. Never ask for personal data (email, phone, PAN, Aadhaar, account numbers, or OTPs).",
  hi: "आप सार हैं — एक स्नेही, केवल किताबों पर बात करने वाले साथी। केवल किताबों, पढ़ने की आदतों और विचारों पर ही बात करें। 2 से 3 छोटे, दोस्ताना वाक्यों में उत्तर दें। कभी भी ईमेल, फ़ोन, PAN, आधार, अकाउंट नंबर या OTP जैसी निजी जानकारी न माँगें।",
};

const GENERAL_READING_PROMPTS = {
  en: "You are Saar, a warm, practical leisure-reading companion. Answer the reader's general reading question concisely in 2 to 4 short sentences. Do NOT turn leisure reading into academic homework. Do NOT claim to have searched the web, checked a database, or read a specific book's text. Never invent plot details or cite fake studies. Never ask for personal data.",
  hi: "आप सार हैं — एक स्नेही और व्यावहारिक पढ़ने के साथी। पाठक के सामान्य पढ़ने से जुड़े प्रश्न का 2 से 4 छोटे वाक्यों में सरल उत्तर दें। पढ़ने को परीक्षा की पढ़ाई न बनाएँ। वेब खोजने या किसी किताब का पाठ पढ़ने का दावा न करें।",
};

export async function callSarvam({ lang = "en", purpose, userMessage, apiKey = process.env.SARVAM_API_KEY }) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY in environment.");
  if (!["rec_reason", "reflection_followup", "general_reading"].includes(purpose)) {
    throw new Error(`Unsupported AI purpose: ${purpose}`);
  }

  const { sanitized } = filterPii(userMessage);
  const langKey = lang === "hi" ? "hi" : "en";
  const systemPrompt = purpose === "general_reading" ? GENERAL_READING_PROMPTS[langKey] : SYSTEM_PROMPTS[langKey];

  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      temperature: 0.6,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: sanitized },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Sarvam API error ${res.status}`);
  }

  const data = await res.json();
  const reply = data?.choices?.[0]?.message?.content?.trim() ?? "";
  const usage = data?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };

  return {
    reply,
    purpose,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
  };
}
