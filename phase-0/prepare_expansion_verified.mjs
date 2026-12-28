/**
 * Finalizes verified metadata for the staged Priority 1–4 catalogue expansion,
 * applies the 4 requested metadata corrections, validates every record, and
 * generates 768-dim embeddinggemma-2 vectors into a separate staging JSON file.
 *
 * Strictly read-only with respect to Postgres — does NOT write to dev-b1.
 */
import fs from "node:fs";
import path from "node:path";
import { embedTexts, EMBEDDING_DIM, EMBEDDING_MODEL, formatDocumentForEmbedding } from "../phase-3/embeddings.mjs";

// Load .env.local safely without printing any secret values
if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
}

const UA =
  process.env.OPEN_LIBRARY_USER_AGENT ||
  "SaarReadingCompanion/0.1 (catalog-verification; contact: team@saar.local)";

const WORK_FORM_MAP = {
  "The Spy Who Came in from the Cold": "fiction",
  "Tinker Tailor Soldier Spy": "fiction",
  "The Day of the Jackal": "fiction",
  "The Bourne Identity": "fiction",
  "I Am Pilgrim": "fiction",
  "Red Sparrow": "fiction",
  "The Night Manager": "fiction",
  "Eye of the Needle": "fiction",
  "The Spy and the Traitor": "non_fiction",
  "Escape to Nowhere": "fiction",
  "All the President's Men": "non_fiction",
  "The Hunt for Red October": "fiction",
  "The Sympathizer": "fiction",
  "The Manchurian Candidate": "fiction",
  "The Henna Artist": "fiction",
  "Lessons in Chemistry": "fiction",
  "Convenience Store Woman": "fiction",
  "A Room of One's Own": "essay",
  "Half of a Yellow Sun": "fiction",
  "A Gentleman in Moscow": "fiction",
  "The Storied Life of A. J. Fikry": "fiction",
  "Wild": "memoir",
  "The Secret Garden": "fiction",
};

function isValidIsbn13(raw) {
  const digits = String(raw || "").replace(/[^0-9]/g, "");
  if (digits.length !== 13 || (!digits.startsWith("978") && !digits.startsWith("979"))) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[12]);
}

function isValidIsbn10(raw) {
  const clean = String(raw || "").replace(/[^0-9Xx]/g, "").toUpperCase();
  if (clean.length !== 10) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    if (!/\d/.test(clean[i])) return false;
    sum += Number(clean[i]) * (10 - i);
  }
  const last = clean[9] === "X" ? 10 : Number(clean[9]);
  if (!Number.isFinite(last)) return false;
  return (sum + last) % 11 === 0;
}

function normKey(title, author) {
  const clean = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${clean(title)}::${clean(author).split(" ").pop() || ""}`;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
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

async function retryOpenLibrary(title, author) {
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=5&fields=key,title,author_name,first_publish_year,number_of_pages_median,isbn,cover_i`;
  const data = await fetchJson(url);
  const docs = Array.isArray(data?.docs) ? data.docs : [];
  return docs.find((d) => d?.title?.toLowerCase().includes(title.toLowerCase().slice(0, 12))) || docs[0] || null;
}

const stagedRaw = JSON.parse(fs.readFileSync("phase-0/backups/catalog_expansion_staged_v1.json", "utf8"));
const existingRaw = JSON.parse(fs.readFileSync("phase-0/backups/books_dev_b1_backup.json", "utf8"));
const existingList = Array.isArray(existingRaw) ? existingRaw : existingRaw.books || Object.values(existingRaw);
const existingKeys = new Set(existingList.map((b) => normKey(b.title, b.author)));

const correctionsApplied = [];
const verified = [];
const duplicatesFound = [];

for (const raw of stagedRaw.candidates) {
  const item = { ...raw };
  item.work_form = WORK_FORM_MAP[item.title] || "fiction";

  // Correction 1: The Spy Who Came in from the Cold — retry Open Library
  if (item.title === "The Spy Who Came in from the Cold") {
    const doc = await retryOpenLibrary("The Spy Who Came in from the Cold", "John le Carre");
    if (doc) {
      if (doc.key && !item.source_urls.includes(`https://openlibrary.org${doc.key}`)) {
        item.source_urls.unshift(`https://openlibrary.org${doc.key}`);
      }
      if (!item.page_count && Number.isFinite(Number(doc.number_of_pages_median))) {
        item.page_count = Number(doc.number_of_pages_median);
      }
      if (!item.cover_id && Number.isInteger(doc.cover_i)) {
        item.cover_id = doc.cover_i;
      }
      if (!item.first_publish_year && Number.isInteger(doc.first_publish_year)) {
        item.first_publish_year = doc.first_publish_year;
      }
      const valid13 = (doc.isbn || []).find((x) => isValidIsbn13(x)) || null;
      const valid10 = (doc.isbn || []).find((x) => isValidIsbn10(x)) || null;
      if (!item.isbn13 && valid13) item.isbn13 = valid13;
      if (!item.isbn10 && valid10) item.isbn10 = valid10;
      if (doc.author_name?.[0]) {
        item.author = doc.author_name[0];
        item.author_verified_against_ol = true;
      }
      correctionsApplied.push("The Spy Who Came in from the Cold: retried Open Library lookup.");
    }
  }

  // Correction 2: Convenience Store Woman — normalize Japanese author script to English
  if (item.title === "Convenience Store Woman" && item.author !== "Sayaka Murata") {
    item.source_author_raw = item.author;
    item.author = "Sayaka Murata";
    correctionsApplied.push("Convenience Store Woman: normalized author to 'Sayaka Murata' (kept raw value in source_author_raw).");
  }

  // Correction 3: I Am Pilgrim — validate/clear malformed ISBN-13
  if (item.title === "I Am Pilgrim" && item.isbn13 && !isValidIsbn13(item.isbn13)) {
    const oldIsbn = item.isbn13;
    const doc = await retryOpenLibrary("I Am Pilgrim", "Terry Hayes");
    const valid13 = doc?.isbn?.find((x) => isValidIsbn13(x)) || null;
    const valid10 = doc?.isbn?.find((x) => isValidIsbn10(x)) || null;
    item.isbn13 = valid13;
    if (!item.isbn10 && valid10) item.isbn10 = valid10;
    correctionsApplied.push(
      `I Am Pilgrim: replaced malformed ISBN '${oldIsbn}' with ${valid13 ? `verified '${valid13}'` : "null (unresolved)"}.`
    );
  }

  // Validate all ISBN checksums strictly across every candidate
  if (item.isbn13 && !isValidIsbn13(item.isbn13)) {
    item.isbn13_raw_invalid = item.isbn13;
    item.isbn13 = null;
  }
  if (item.isbn10 && !isValidIsbn10(item.isbn10)) {
    item.isbn10_raw_invalid = item.isbn10;
    item.isbn10 = null;
  }

  // Correction 4: Escape to Nowhere — explicitly preserve missing cover_id as null (never fabricate)
  if (item.title === "Escape to Nowhere" && !item.cover_id) {
    item.cover_id = null;
    correctionsApplied.push("Escape to Nowhere: kept missing cover_id as null (explicitly unresolved).");
  }

  // Recompute unresolved_fields & metadata_confidence honestly
  const unresolved = [];
  if (!item.isbn13 && !item.isbn10) unresolved.push("isbn");
  if (!item.page_count) unresolved.push("page_count");
  if (!item.cover_id) unresolved.push("cover_id");
  if (!item.synopsis) unresolved.push("synopsis");
  if (!item.author_verified_against_ol) unresolved.push("verified_author");
  item.unresolved_fields = unresolved;

  item.metadata_confidence =
    item.source_urls.length >= 2 && item.synopsis && item.page_count
      ? "high"
      : item.source_urls.length >= 1 && item.synopsis
        ? "medium"
        : "low";

  // Duplicate check against existing 154-book catalogue
  if (existingKeys.has(normKey(item.title, item.author))) {
    duplicatesFound.push({ title: item.title, author: item.author });
    continue;
  }

  // Record exact production embedding input string
  item.genres = [item.primary_genre];
  item.embedding_input = formatDocumentForEmbedding({
    title: item.title,
    author: item.author,
    summary: item.synopsis || "",
    genres: item.genres,
  });

  verified.push(item);
}

// Strict pre-embedding metadata validation
const validationErrors = [];
for (const b of verified) {
  if (!b.title || !b.author) validationErrors.push(`${b.title}: missing title/author`);
  if (!b.synopsis || b.synopsis.length < 40) validationErrors.push(`${b.title}: missing/too-short synopsis`);
  if (!b.primary_genre || !b.subgenre || !b.core_theme) validationErrors.push(`${b.title}: missing genre/subgenre/core_theme`);
  if (!["fiction", "non_fiction", "memoir", "essay"].includes(b.work_form)) validationErrors.push(`${b.title}: invalid work_form`);
  if (b.isbn13 && !isValidIsbn13(b.isbn13)) validationErrors.push(`${b.title}: invalid isbn13`);
  if (b.isbn10 && !isValidIsbn10(b.isbn10)) validationErrors.push(`${b.title}: invalid isbn10`);
}

if (validationErrors.length > 0) {
  console.error("Metadata validation FAILED — skipping embedding generation:", validationErrors);
  process.exit(1);
}

// Write verified metadata JSON
const verifiedOutPath = path.resolve("phase-0/backups/catalog_expansion_verified_v1.json");
const verifiedReport = {
  generated_at: new Date().toISOString(),
  mode: "verified_metadata_staging_no_db_write",
  note: "23 unique non-duplicate thematically-verified candidates (Before the Coffee Gets Cold skipped as existing duplicate; Where the Crawdads Sing and A Time to Kill excluded during thematic review).",
  existing_catalog_count: existingList.length,
  duplicates_skipped: stagedRaw.duplicates_skipped.concat(duplicatesFound),
  verified_count: verified.length,
  corrections_applied: correctionsApplied,
  work_form_counts: verified.reduce((acc, b) => {
    acc[b.work_form] = (acc[b.work_form] || 0) + 1;
    return acc;
  }, {}),
  confidence_counts: {
    high: verified.filter((b) => b.metadata_confidence === "high").length,
    medium: verified.filter((b) => b.metadata_confidence === "medium").length,
    low: verified.filter((b) => b.metadata_confidence === "low").length,
  },
  unresolved_summary: verified
    .filter((b) => b.unresolved_fields.length > 0)
    .map((b) => ({ title: b.title, author: b.author, unresolved_fields: b.unresolved_fields })),
  validation_errors: validationErrors,
  candidates: verified,
};
fs.writeFileSync(verifiedOutPath, JSON.stringify(verifiedReport, null, 2));

// Generate 768-dim embeddinggemma-2 vectors ONLY after metadata validation passed
const texts = verified.map((b) => b.embedding_input);
const embResult = await embedTexts(texts);
if (embResult.vectors.length !== verified.length) {
  throw new Error(`Expected ${verified.length} embeddings, got ${embResult.vectors.length}`);
}

const embeddingRecords = verified.map((b, i) => {
  const vec = embResult.vectors[i];
  const allFinite = Array.isArray(vec) && vec.length === EMBEDDING_DIM && vec.every((n) => Number.isFinite(n));
  if (!allFinite) throw new Error(`Invalid vector for ${b.title}`);
  return {
    title: b.title,
    author: b.author,
    primary_genre: b.primary_genre,
    subgenre: b.subgenre,
    work_form: b.work_form,
    embedding_model: EMBEDDING_MODEL,
    embedding_dim: vec.length,
    embedding_input: b.embedding_input,
    embedding: vec,
  };
});

const embOutPath = path.resolve("phase-0/backups/catalog_expansion_embeddings_staged_v1.json");
fs.writeFileSync(
  embOutPath,
  JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      mode: "embedding_staging_only_no_db_write",
      embedding_model: EMBEDDING_MODEL,
      embedding_dim: EMBEDDING_DIM,
      prompt_tokens: embResult.promptTokens,
      count: embeddingRecords.length,
      all_vectors_finite_768d: true,
      records: embeddingRecords,
    },
    null,
    2
  )
);

console.log("=== FINAL VALIDATION REPORT ===");
console.log("Verified metadata JSON:", verifiedOutPath);
console.log("Embedding staging JSON:", embOutPath);
console.log("Verified count:", verified.length);
console.log("Work forms:", verifiedReport.work_form_counts);
console.log("Confidence:", verifiedReport.confidence_counts);
console.log("Corrections applied:", correctionsApplied);
console.log("Unresolved metadata:", JSON.stringify(verifiedReport.unresolved_summary, null, 2));
console.log("Embedding tokens:", embResult.promptTokens, "| All finite 768-dim:", true);
console.log("Validation errors:", validationErrors.length);
