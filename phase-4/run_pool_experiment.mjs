/**
 * Isolated A/B/C reranker pool experiment:
 *   A = Top-30 full summaries (current control prompt)
 *   B = Top-15 full summaries + retrievalRank + cosineSimilarity + tightened exact_match
 *   C = Top-20 full summaries + retrievalRank + cosineSimilarity + tightened exact_match
 *
 * Strictly READ-ONLY against dev-b1. Does NOT modify any working app files.
 */
import dns from "node:dns";
import fs from "node:fs";

const origLookup = dns.lookup.bind(dns);
const pub = new dns.Resolver();
pub.setServers(["8.8.8.8", "1.1.1.1"]);
dns.lookup = (h, opts, cb) => {
  const c = typeof opts === "function" ? opts : cb;
  const o = typeof opts === "function" ? {} : opts;
  return origLookup(h, o, (err, addr, fam) => {
    if (!err || err.code !== "ENOTFOUND") return c(err, addr, fam);
    pub.resolve4(h, (re, addrs) => {
      if (re || !addrs?.length) return c(err, addr, fam);
      return o?.all ? c(null, addrs.map((a) => ({ address: a, family: 4 }))) : c(null, addrs[0], 4);
    });
  });
};

for (const line of fs.readFileSync(".env.local", "utf8").split("\n")) {
  const t = line.trim();
  if (!t || t.startsWith("#")) continue;
  const eq = t.indexOf("=");
  if (eq === -1) continue;
  const k = t.slice(0, eq).trim();
  const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
  if (!process.env[k]) process.env[k] = v;
}

const { queryWithRetry } = await import("../phase-2/lib/pg_pool.mjs");
const { embedTexts, formatQueryForEmbedding, toPgVectorLiteral } = await import("../phase-3/embeddings.mjs");
const { extractTasteWithSarvam } = await import("../phase-3/taste_extractor.mjs");
const { buildRerankPrompt, validateAiPicks } = await import("../phase-3/rec_reranker.mjs");
const { evaluateRecommendationsWithPrism, isReasonDuplicateOfSummary } = await import("../phase-3/rec_prism_evaluator.mjs");

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";

function buildTreatmentPrompt({ profile, note, enjoyed, candidates, isRetry = false, retryReason = "", previousPicks = null }) {
  const compact = candidates.map((c, idx) => ({
    ref: String(idx + 1),
    retrievalRank: c.retrievalRank,
    cosineSimilarity: Number(c.cosineSimilarity),
    title: c.title,
    author: c.author,
    pages: c.page_count,
    genres: Array.isArray(c.genres) ? c.genres : [],
    summary: c.summary,
  }));

  const system = [
    "You are Saar, a gentle, honest books-only reading companion.",
    "Pick up to 3 books ONLY from the provided candidate JSON list. Put your single BEST match first.",
    "Treat reader preferences, dislikes, and exclusions as HIGHER-PRIORITY evidence than generic thematic similarity or retrievalRank.",
    "Each candidate includes `retrievalRank` and `cosineSimilarity` as helpful context — do NOT force high-ranked candidates to win if a lower-ranked candidate is a genuinely stronger fit for the reader.",
    "Books the reader names as enjoyed show their taste — NEVER recommend those same titles back to them.",
    "Strict `matchType` rules:",
    '- "exact_match": ONLY when premise/central conflict AND core themes AND tone all genuinely align with the reader\'s stated taste. NEVER award exact_match merely because two titles share a country, broad theme, or surface keyword (e.g. an orphaned teen in Dehra is NOT an exact_match to a college satire).',
    '- "closely_related": meaningful overlap in 1–2 dimensions with noticeable differences in premise/setting/tone (briefly state both link and difference).',
    '- "something_different": deliberate exploratory alternative.',
    "Write 1–2 concise sentences for `reason` using ONLY facts supported by each candidate's full summary, genres, page_count, or reader.enjoyed metadata. Do NOT repeat the summary.",
    "Keep the 3 picks meaningfully distinct in angle or author when comparable options exist.",
    "Set `noCloseMatch: true` ONLY when NO candidate is `exact_match` or `closely_related`.",
    "NEVER invent book refs. Copy exact `ref` strings from candidates.",
    'Respond with ONLY valid JSON: {"noCloseMatch":false,"picks":[{"ref":"<ref>","matchType":"exact_match|closely_related|something_different","reason":"<concise why-we-picked-this>"}]}',
    isRetry
      ? `IMPORTANT RETRY (${retryReason}): Fix the flagged issue strictly. Remove any unsupported claim.${previousPicks?.length ? ` Previous rejected reasons: ${JSON.stringify(previousPicks.map((p) => ({ title: p.book?.title, reason: p.reason })))}` : ""}`
      : "",
  ].filter(Boolean).join(" ");

  return {
    system,
    user: JSON.stringify({
      maxPicks: Math.min(3, candidates.length),
      reader: {
        dailyMinutes: profile.dailyMinutes,
        note,
        enjoyed,
      },
      candidates: compact,
    }),
  };
}

async function callRerank(prompt, candidates, excludeTitle) {
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": process.env.SARVAM_API_KEY },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 420,
      temperature: 0.25,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
    }),
  });
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  const usage = data?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  const val = validateAiPicks(content, candidates, 3, { excludeTitle });
  return { ...val, promptTokens: usage.prompt_tokens ?? 0, completionTokens: usage.completion_tokens ?? 0 };
}

async function fetchWiki(title) {
  const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, "_"))}`, {
    headers: { "User-Agent": "SaarReadingCompanion/0.1" },
  });
  if (!r.ok) return { ok: false, synopsis: "", source: "none" };
  const d = await r.json();
  const s = String(d?.extract || "").trim();
  return { ok: Boolean(s), synopsis: s.slice(0, 700), source: s ? "wikipedia" : "none" };
}

const titles = [
  { name: "English Vinglish", cases: [
    { level: "bare", text: "I liked English Vinglish." },
    { level: "one_reason", text: "I liked English Vinglish for the focus on self-respect and confidence." },
    { level: "two_prefs", text: "I liked English Vinglish for family warmth and personal growth." },
    { level: "pref_plus_dislike", text: "I liked English Vinglish for confidence and humour, but I do not want sad or tragic stories." },
  ]},
  { name: "Zindagi Na Milegi Dobara", cases: [
    { level: "bare", text: "I liked Zindagi Na Milegi Dobara." },
    { level: "one_reason", text: "I liked Zindagi Na Milegi Dobara for the friendship." },
    { level: "two_prefs", text: "I liked Zindagi Na Milegi Dobara for self-discovery and travel." },
    { level: "pref_plus_dislike", text: "I liked Zindagi Na Milegi Dobara for travel and friendship, but I dislike heavy academic prose." },
  ]},
  { name: "3 Idiots", cases: [
    { level: "bare", text: "I liked 3 Idiots." },
    { level: "one_reason", text: "I liked 3 Idiots for how it challenges conventions." },
    { level: "two_prefs", text: "I liked 3 Idiots for friendship and questioning education pressure." },
    { level: "pref_plus_dislike", text: "I liked 3 Idiots for humour and friendship, but I do not want dry self-help lectures." },
  ]},
  { name: "The Pursuit of Happyness", cases: [
    { level: "bare", text: "I liked The Pursuit of Happyness." },
    { level: "one_reason", text: "I liked The Pursuit of Happyness for the perseverance." },
    { level: "two_prefs", text: "I liked The Pursuit of Happyness for ambition and father-son family bond." },
    { level: "pref_plus_dislike", text: "I liked The Pursuit of Happyness for perseverance and ambition, but I do not want overly dark books." },
  ]},
  { name: "Queen", wikiTitle: "Queen (2013 film)", cases: [
    { level: "bare", text: "I liked Queen." },
    { level: "one_reason", text: "I liked Queen for the independence." },
    { level: "two_prefs", text: "I liked Queen for self-discovery and humour." },
    { level: "pref_plus_dislike", text: "I liked Queen for humour and independence, but I do not want slow, depressing endings." },
  ]},
  { name: "The Intern", wikiTitle: "The Intern (2015 film)", cases: [
    { level: "bare", text: "I liked The Intern." },
    { level: "one_reason", text: "I liked The Intern for the mentorship." },
    { level: "two_prefs", text: "I liked The Intern for workplace relationships and personal growth." },
    { level: "pref_plus_dislike", text: "I liked The Intern for warmth and mentorship, but I do not want intense corporate thrillers." },
  ]},
];

// Pre-fetch shared taste + top-30 retrieval ONCE per scenario so A/B/C are 100% fair!
const prepared = [];
for (const group of titles) {
  const meta = await fetchWiki(group.wikiTitle || group.name);
  for (const sc of group.cases) {
    const taste = await extractTasteWithSarvam({ text: sc.text, mediaContext: meta.ok ? { synopsis: meta.synopsis } : null });
    const enjoyed = taste.data;
    const queryText = [
      enjoyed.setting ? `setting: ${enjoyed.setting}` : "",
      ...(enjoyed.themes || []),
      enjoyed.emotional_tone ? `tone: ${enjoyed.emotional_tone}` : "",
      enjoyed.character_journey ? `character journey: ${enjoyed.character_journey}` : "",
      enjoyed.storytelling_style ? `style: ${enjoyed.storytelling_style}` : "",
      ...(enjoyed.qualities || []),
      sc.text,
    ].filter(Boolean).join(". ");
    const emb = await embedTexts([formatQueryForEmbedding(queryText)]);
    const vec = toPgVectorLiteral(emb.vectors[0]);
    const candsRes = await queryWithRetry(
      `SELECT id, isbn10, cover_id, title, author, language, page_count, format, summary, genres, source, content_note,
              round((1 - (embedding <=> $1::vector))::numeric, 4) AS cosine_sim
       FROM books
       WHERE owner_id IS NULL AND is_recommendable = true AND language = 'en'
         AND page_count IS NOT NULL AND page_count > 0
         AND summary IS NOT NULL AND btrim(summary) <> ''
         AND array_length(genres, 1) > 0
       ORDER BY (embedding IS NULL) ASC, embedding <=> $1::vector ASC
       LIMIT 30`,
      [vec]
    );
    const top30 = candsRes.rows.map((r, i) => ({
      ...r,
      retrievalRank: i + 1,
      cosineSimilarity: Number(r.cosine_sim),
    }));
    prepared.push({ movie: group.name, level: sc.level, text: sc.text, meta, enjoyed, top30 });
  }
}

async function runConfig(label, k, useTreatment) {
  let firstPass = 0, retryPass = 0, finalFallback = 0;
  let promptTok = 0, compTok = 0, prismTok = 0;
  const latencies = [];
  const titleFreq = new Map();
  const authorFreq = new Map();
  const tiers = { exact_match: 0, closely_related: 0, something_different: 0 };
  const scores = { relevance_to_taste: 0, explanation_grounded: 0, match_tier_accurate: 0, non_repetitive_reason: 0 };
  const spotlight = [];
  const allFailures = [];
  const pickedFrom16to30 = [];

  for (const item of prepared) {
    const pool = item.top30.slice(0, k);
    const profile = { friction: "not_sure", feeling: "relax", dailyMinutes: 15, genres: [] };
    const readerCtx = { preferredGenres: [], dailyMinutes: 15, enjoyed: item.enjoyed, note: item.text };
    const mediaEvidence = { title: item.movie, type: "film", synopsis: item.meta.synopsis, genres: [], source: item.meta.source };

    const t0 = Date.now();
    const p1 = useTreatment
      ? buildTreatmentPrompt({ profile, note: item.text, enjoyed: item.enjoyed, candidates: pool })
      : buildRerankPrompt({ lang: "en", profile, note: item.text, enjoyed: item.enjoyed, candidates: pool });
    let rr = await callRerank(p1, pool, item.enjoyed.title);
    promptTok += rr.promptTokens;
    compTok += rr.completionTokens;

    let ev = await evaluateRecommendationsWithPrism({ reader: readerCtx, mediaEvidence, picks: rr.picks });
    prismTok += ev.inputTokens;
    const hasDup = rr.picks.some(({ book, reason }) => isReasonDuplicateOfSummary(reason, book?.summary));

    if (ev.available && ev.pass && !hasDup) {
      firstPass += 1;
    } else {
      const retryReason = hasDup ? "reason_repeated_summary" : `prism_failed:${ev.failedCriteria.join(",")}`;
      const p2 = useTreatment
        ? buildTreatmentPrompt({ profile, note: item.text, enjoyed: item.enjoyed, candidates: pool, isRetry: true, retryReason, previousPicks: rr.picks })
        : buildRerankPrompt({ lang: "en", profile, note: item.text, enjoyed: item.enjoyed, candidates: pool, isRetry: true, retryReason, previousPicks: rr.picks });
      const rr2 = await callRerank(p2, pool, item.enjoyed.title);
      promptTok += rr2.promptTokens;
      compTok += rr2.completionTokens;
      const ev2 = await evaluateRecommendationsWithPrism({ reader: readerCtx, mediaEvidence, picks: rr2.picks });
      prismTok += ev2.inputTokens;
      if (rr2.valid) { rr = rr2; ev = ev2; }
      if (ev.available && ev.pass) retryPass += 1;
      else finalFallback += 1;
    }

    latencies.push(Date.now() - t0);
    for (const key of Object.keys(scores)) scores[key] += ev.scores[key] || 0;
    for (const p of rr.picks) {
      tiers[p.matchType] = (tiers[p.matchType] || 0) + 1;
      titleFreq.set(p.book.title, (titleFreq.get(p.book.title) || 0) + 1);
      authorFreq.set(p.book.author, (authorFreq.get(p.book.author) || 0) + 1);
      if (k === 30 && p.book.retrievalRank >= 16) {
        pickedFrom16to30.push({ movie: item.movie, level: item.level, rank: p.book.retrievalRank, title: p.book.title, matchType: p.matchType });
      }
    }

    if (!ev.pass) {
      allFailures.push({
        movie: item.movie,
        level: item.level,
        input: item.text,
        failedCriteria: ev.failedCriteria,
        scores: ev.scores,
        picks: rr.picks.map((p) => ({
          title: p.book.title,
          retrievalRank: p.book.retrievalRank,
          matchType: p.matchType,
          reason: p.reason,
        })),
      });
    }

    const isSpotlight =
      (item.movie === "3 Idiots" && (item.level === "two_prefs" || item.level === "pref_plus_dislike")) ||
      (item.movie === "English Vinglish" && item.level === "pref_plus_dislike") ||
      (item.movie === "Queen" && item.level === "bare") ||
      (item.movie === "Zindagi Na Milegi Dobara" && item.level === "two_prefs") ||
      (item.movie === "The Pursuit of Happyness" && item.level === "two_prefs");
    if (isSpotlight) {
      spotlight.push({
        movie: item.movie,
        level: item.level,
        pass: ev.pass,
        failed: ev.failedCriteria,
        picks: rr.picks.map((p) => `${p.book.title} (#${p.book.retrievalRank}, ${p.matchType})`),
      });
    }
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    config: label,
    firstPass: `${firstPass}/24 (${((firstPass / 24) * 100).toFixed(1)}%)`,
    retryPass: `${retryPass}/24`,
    finalPass: `${firstPass + retryPass}/24 (${(((firstPass + retryPass) / 24) * 100).toFixed(1)}%)`,
    finalFallback: `${finalFallback}/24`,
    uniqueTitles: titleFreq.size,
    uniqueAuthors: authorFreq.size,
    topRepeated: [...titleFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
    tiers,
    avgScores: Object.fromEntries(Object.entries(scores).map(([key, v]) => [key, Number((v / 24).toFixed(3))])),
    latencyMs: { avg: Math.round(latencies.reduce((a, b) => a + b, 0) / 24), p95: sorted[Math.min(23, Math.floor(0.95 * 24))] },
    avgTokensPerScenario: Math.round((promptTok + compTok + prismTok) / 24),
    spotlight,
    allFailures,
    ...(k === 30 ? { pickedFrom16to30 } : {}),
  };
}

const A = await runConfig("A_top30_control", 30, false);
const B = await runConfig("B_top15_treatment", 15, true);
const C = await runConfig("C_top20_treatment", 20, true);
console.log(JSON.stringify({ A, B, C }, null, 2));
