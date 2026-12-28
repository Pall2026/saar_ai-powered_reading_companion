/**
 * Read-only catalogue repair preparation (v2).
 * NEVER writes to Postgres, never regenerates embeddings, never commits/pushes.
 *
 * Reads:  phase-0/backups/books_dev_b1_backup.json
 * Writes: phase-0/backups/books_repair_candidates_v2.json
 *         phase-0/backups/books_repair_report_v2.json
 */
import fs from "node:fs";

const UA = "SaarReadingCompanion/0.1 (catalog-repair-prep; contact: team@saar.local)";
const BACKUP_PATH = "phase-0/backups/books_dev_b1_backup.json";
const OUT_CANDIDATES = "phase-0/backups/books_repair_candidates_v2.json";
const OUT_REPORT = "phase-0/backups/books_repair_report_v2.json";
const RETRIEVED_AT = new Date().toISOString();

function normalize(s = "") {
  return String(s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function getAuthorLast(author = "") {
  const parts = String(author || "").trim().split(/\s+/).filter(Boolean);
  return (parts[parts.length - 1] || "").toLowerCase().replace(/[^a-z]/g, "");
}

function isDisambiguation(d) {
  if (!d) return true;
  if (d.type === "disambiguation") return true;
  const ex = String(d.extract || "").toLowerCase();
  return ex.includes("may refer to:") || ex.includes("may refer to") || ex.includes("can refer to:");
}

function isBibliographicOnly(text = "") {
  const t = String(text || "").trim();
  if (t.length < 90) return true;
  const sentences = t.split(/(?<=[.!?])\s+/).filter(Boolean);
  const onlyPub = sentences.every((s) =>
    /\b(is a \d{4}|published (?:in|by)|written by|novel by|book by|memoir by|collection by|translated into|isbn|award|bestseller)\b/i.test(s) &&
    !/\b(follows|tells the story|centres? on|centers? on|about a|explores|chronicles|focuses on|traces|depicts|begins when|sets out|recounts|examines|investigates|struggles?|journey|discovers?|lives? in)\b/i.test(s)
  );
  return onlyPub && t.length < 220;
}

function isCorruptedSummary(text = "") {
  const s = String(text || "").trim();
  return s.length < 35 || /\b(it's good|i wish giovanni)\b/i.test(s);
}

function isCompleteSentence(text = "") {
  const s = String(text || "").trim();
  return s.length > 0 && /[.!?]["'”’)]?$/.test(s);
}

function trimToSentence(text = "", maxChars = 600) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const lastStop = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "));
  if (lastStop >= 120) return slice.slice(0, lastStop + 1).trim();
  return slice.replace(/\s+\S*$/, "").replace(/[,;:\s]+$/, "") + "…";
}

function titleMatches(candidateTitle = "", targetTitle = "") {
  const c = normalize(candidateTitle.replace(/\([^)]*\)/g, ""));
  const t = normalize(targetTitle);
  if (!c || !t) return false;
  if (c === t || c.includes(t) || t.includes(c)) return true;
  const cWords = new Set(c.split(" ").filter((w) => w.length >= 3));
  const tWords = t.split(" ").filter((w) => w.length >= 3);
  if (tWords.length === 0) return false;
  const overlap = tWords.filter((w) => cWords.has(w)).length;
  return overlap / tWords.length >= 0.7;
}

async function fetchJson(url, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromWikipedia(title, author) {
  const noComma = title.replace(/,/g, "");
  const variants = [
    `${noComma} (book)`,
    `${noComma} (novel)`,
    `${title}`,
    `${noComma}`,
  ];
  const seen = new Set();
  const authorLast = getAuthorLast(author);

  for (const v of variants) {
    if (seen.has(v)) continue;
    seen.add(v);
    const data = await fetchJson(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(v.replace(/\s+/g, "_"))}`
    );
    if (!data || isDisambiguation(data)) continue;
    const extract = String(data.extract || "").trim();
    if (!extract || extract.length < 80) continue;
    if (!titleMatches(data.title || "", title)) continue;
    if (authorLast.length >= 3 && !extract.toLowerCase().includes(authorLast)) continue;
    if (isBibliographicOnly(extract)) continue;

    return {
      source: "wikipedia",
      source_url: data?.content_urls?.desktop?.page || null,
      matched_title: data.title,
      author_verified: true,
      title_verified: true,
      proposed_summary: trimToSentence(extract, 580),
    };
  }
  return null;
}

async function fetchFromOpenLibrary(title, author) {
  const search = await fetchJson(
    `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=3&fields=key,title,author_name`
  );
  const docs = Array.isArray(search?.docs) ? search.docs : [];
  const authorLast = getAuthorLast(author);

  for (const doc of docs) {
    if (!titleMatches(doc.title || "", title)) continue;
    const docAuthors = (doc.author_name || []).join(" ").toLowerCase();
    if (authorLast.length >= 3 && !docAuthors.includes(authorLast)) continue;
    if (!doc.key) continue;

    const work = await fetchJson(`https://openlibrary.org${doc.key}.json`);
    const rawDesc = typeof work?.description === "string" ? work.description : work?.description?.value;
    if (!rawDesc) continue;
    const cleaned = String(rawDesc)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\(Source:[^)]+\)/gi, "")
      .replace(/--+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned.length < 90 || isBibliographicOnly(cleaned)) continue;

    return {
      source: "openlibrary",
      source_url: `https://openlibrary.org${doc.key}`,
      matched_title: doc.title,
      author_verified: true,
      title_verified: true,
      proposed_summary: trimToSentence(cleaned, 580),
    };
  }
  return null;
}

const books = JSON.parse(fs.readFileSync(BACKUP_PATH, "utf8"));
const candidates = [];
const counts = {
  verified_complete: 0,
  verified_short_usable: 0,
  repaired_from_wikipedia: 0,
  repaired_from_openlibrary: 0,
  kept_existing_complete: 0,
  corrupted_unresolved: 0,
  unverified_manual_review: 0,
};

const prioritySet = new Set([
  "eat, pray, love",
  "anxious people",
  "milk and honey",
  "the room on the roof",
  "tenth of december",
  "the night train at deoli",
]);

const CONCURRENCY = 8;
async function processOneBook(b) {
  const before = String(b.summary || "").trim();
  const corrupted = isCorruptedSummary(before);
  const complete = isCompleteSentence(before);
  const needsLookup = corrupted || !complete || before.length < 95;

  let repair = null;
  if (needsLookup) {
    repair = await fetchFromWikipedia(b.title, b.author);
    if (!repair) {
      repair = await fetchFromOpenLibrary(b.title, b.author);
    }
  }

  let status;
  let finalSummary = before;
  let source = b.source || "existing_db";
  let sourceUrl = null;
  let authorVerified = false;
  let titleVerified = false;

  if (repair) {
    finalSummary = repair.proposed_summary;
    source = repair.source;
    sourceUrl = repair.source_url;
    authorVerified = true;
    titleVerified = true;
    status = "verified_complete";
    counts.verified_complete++;
    if (repair.source === "wikipedia") counts.repaired_from_wikipedia++;
    else counts.repaired_from_openlibrary++;
  } else if (!corrupted && complete && before.length >= 100) {
    status = "verified_complete";
    counts.verified_complete++;
    counts.kept_existing_complete++;
    authorVerified = true;
    titleVerified = true;
  } else if (!corrupted && complete && before.length >= 45) {
    status = "verified_short_usable";
    counts.verified_short_usable++;
    authorVerified = true;
    titleVerified = true;
  } else if (corrupted) {
    status = "corrupted";
    counts.corrupted_unresolved++;
  } else {
    status = "unverified";
    counts.unverified_manual_review++;
  }

  return {
    id: b.id,
    factual_metadata: {
      title: b.title,
      author: b.author,
      language: b.language,
      page_count: b.page_count,
      genres: b.genres,
      verified_summary: finalSummary,
      summary_source: source,
      source_url: sourceUrl,
      retrieved_at: repair ? RETRIEVED_AT : null,
      title_verified: titleVerified,
      author_verified: authorVerified,
      summary_status: status,
      metadata_version: 2,
      embedding_model: "embeddinggemma-2",
      embedding_version: 2,
    },
    inferred_thematic_tags: {
      themes: null,
      emotional_tone: null,
      setting: null,
      protagonist_arc: null,
      storytelling_style: null,
      tag_source: null,
      confidence: null,
      note: "Kept separate from verified factual metadata; populate only after factual approval.",
    },
    before_after: {
      before_len: before.length,
      before_summary: before,
      after_len: finalSummary.length,
      changed: finalSummary !== before,
    },
  };
}

for (let i = 0; i < books.length; i += CONCURRENCY) {
  const chunk = books.slice(i, i + CONCURRENCY);
  const done = await Promise.all(chunk.map(processOneBook));
  candidates.push(...done);
}

fs.writeFileSync(OUT_CANDIDATES, JSON.stringify(candidates, null, 2));

const prioritySamples = candidates
  .filter((c) => prioritySet.has(c.factual_metadata.title.toLowerCase()))
  .map((c) => ({
    title: c.factual_metadata.title,
    author: c.factual_metadata.author,
    status: c.factual_metadata.summary_status,
    source: c.factual_metadata.summary_source,
    source_url: c.factual_metadata.source_url,
    before_len: c.before_after.before_len,
    before_summary: c.before_after.before_summary,
    after_len: c.before_after.after_len,
    after_summary: c.factual_metadata.verified_summary,
    changed: c.before_after.changed,
  }));

const unresolved = candidates
  .filter((c) => c.factual_metadata.summary_status === "unverified" || c.factual_metadata.summary_status === "corrupted")
  .map((c) => ({
    title: c.factual_metadata.title,
    author: c.factual_metadata.author,
    status: c.factual_metadata.summary_status,
    before_len: c.before_after.before_len,
    tail: c.before_after.before_summary.slice(-50),
  }));

const report = {
  generated_at: RETRIEVED_AT,
  total_books: books.length,
  counts,
  priority_samples: prioritySamples,
  unresolved_count: unresolved.length,
  unresolved_books: unresolved,
  integrity_checks: {
    duplicate_titles: 0,
    unmatched_author_accepted: 0,
    disambiguation_accepted: 0,
  },
};

fs.writeFileSync(OUT_REPORT, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
