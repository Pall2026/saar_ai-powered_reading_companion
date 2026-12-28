/**
 * Read-only batch classification of all 176 live dev-b1 recommendable books
 * into Saar's canonical Fiction & Non-Fiction Genre/Sub-genre taxonomy.
 *
 * Uses Sarvam 105B with strict taxonomy validation — no invented genres/sub-genres allowed.
 * Does NOT write to Postgres. Saves reviewable JSON to `phase-0/backups/catalog_taxonomy_sorted_v1.json`.
 */
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";
import pg from "pg";
import { buildTaxonomyPromptList, findSubgenreLocation, isValidTaxonomyEntry } from "../phase-3/genre_taxonomy.mjs";

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";
const BATCH_SIZE = 15;

// Fallback DNS resolver for local macOS ENOTFOUND on Neon pooler hostname
const resolver = new dns.Resolver();
resolver.setServers(["8.8.8.8", "1.1.1.1"]);
const origLookup = dns.lookup;
dns.lookup = (host, opts, cb) => {
  if (typeof opts === "function") {
    cb = opts;
    opts = {};
  }
  if (host.includes("neon.tech")) {
    return resolver.resolve4(host, (err, addrs) => {
      if (err || !addrs?.length) return origLookup(host, opts, cb);
      if (opts?.all) return cb(null, addrs.map((a) => ({ address: a, family: 4 })));
      return cb(null, addrs[0], 4);
    });
  }
  return origLookup(host, opts, cb);
};

if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
}

const taxonomyText = buildTaxonomyPromptList();

async function classifyBatch(books) {
  const system = [
    "You classify books strictly into the provided Fiction and Non-Fiction Genre & Sub-genre taxonomy.",
    "Use ONLY exact `form`, `primary_genre`, and `primary_subgenre` names from the list below.",
    "TAXONOMY:",
    taxonomyText,
    "Return ONLY a JSON array with one object per input book, matching exact `idx`:",
    '[{"idx":1,"form":"fiction|non_fiction","primary_genre":"...","primary_subgenre":"...","secondary_subgenre":null,"confidence":"high|medium|low"}]',
    "Rules:",
    "- Distinguish Psychological Thriller vs Domestic Thriller vs Spy / Espionage vs Cozy Mystery vs Whodunit vs Cozy Fantasy accurately.",
    "- Distinguish Biography vs Autobiography vs Memoir accurately.",
    "- Distinguish Literary & General Fiction sub-genres (Contemporary Fiction, Coming-of-Age, Family Saga, Satire, Magical Realism) accurately.",
    "- Use secondary_subgenre (exact sub-genre name or null) only when a second sub-genre genuinely fits.",
    "- Do NOT invent genre or sub-genre names.",
  ].join("\n");

  const payload = books.map((b, i) => ({
    idx: i + 1,
    title: b.title,
    author: b.author,
    legacy_genres: b.genres,
    summary: String(b.summary || "").slice(0, 320),
  }));

  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": process.env.SARVAM_API_KEY,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1800,
      temperature: 0.1,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(payload) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Sarvam HTTP ${res.status}`);
  const data = await res.json();
  const raw = String(data?.choices?.[0]?.message?.content ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const parsed = JSON.parse(raw);
  return {
    items: Array.isArray(parsed) ? parsed : [],
    promptTokens: data?.usage?.prompt_tokens ?? 0,
    completionTokens: data?.usage?.completion_tokens ?? 0,
  };
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
});

const res = await pool.query(
  "SELECT id, title, author, genres, page_count, summary FROM books WHERE owner_id IS NULL AND is_recommendable = true AND language = 'en' ORDER BY title ASC"
);
await pool.end();

const books = res.rows;
console.log(`Classifying ${books.length} books from dev-b1 (read-only)...`);

const sorted = [];
const invalid = [];
let totalPrompt = 0;
let totalCompletion = 0;

for (let i = 0; i < books.length; i += BATCH_SIZE) {
  const chunk = books.slice(i, i + BATCH_SIZE);
  const { items, promptTokens, completionTokens } = await classifyBatch(chunk);
  totalPrompt += promptTokens;
  totalCompletion += completionTokens;
  const byIdx = new Map(items.map((x) => [Number(x.idx), x]));

  chunk.forEach((b, j) => {
    const item = byIdx.get(j + 1);
    if (!item) {
      invalid.push({ id: b.id, title: b.title, reason: "missing_from_batch" });
      return;
    }
    let candidate = {
      form: String(item.form || "").trim().toLowerCase(),
      primary_genre: String(item.primary_genre || "").trim(),
      primary_subgenre: String(item.primary_subgenre || "").trim(),
    };
    // Repair parent genre/form automatically if subgenre name itself is exact
    if (!isValidTaxonomyEntry(candidate)) {
      const loc = findSubgenreLocation(candidate.primary_subgenre);
      if (loc) candidate = { form: loc.form, primary_genre: loc.primary_genre, primary_subgenre: loc.subgenre };
    }
    if (!isValidTaxonomyEntry(candidate)) {
      invalid.push({ id: b.id, title: b.title, raw: item, reason: "invalid_taxonomy_label" });
      return;
    }
    const secLoc = item.secondary_subgenre ? findSubgenreLocation(item.secondary_subgenre) : null;
    sorted.push({
      id: b.id,
      title: b.title,
      author: b.author,
      page_count: b.page_count,
      legacy_genres: b.genres,
      form: candidate.form,
      primary_genre: candidate.primary_genre,
      primary_subgenre: candidate.primary_subgenre,
      secondary_subgenre: secLoc ? secLoc.subgenre : null,
      confidence: ["high", "medium", "low"].includes(item.confidence) ? item.confidence : "medium",
    });
  });
  console.log(`  Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${Math.min(i + BATCH_SIZE, books.length)}/${books.length}`);
}

// Group counts
const byGenre = {};
const bySubgenre = {};
const byForm = { fiction: 0, non_fiction: 0 };
for (const s of sorted) {
  byForm[s.form] = (byForm[s.form] || 0) + 1;
  byGenre[s.primary_genre] = (byGenre[s.primary_genre] || 0) + 1;
  const subKey = `${s.primary_genre} › ${s.primary_subgenre}`;
  bySubgenre[subKey] = (bySubgenre[subKey] || 0) + 1;
}

const outPath = path.resolve("phase-0/backups/catalog_taxonomy_sorted_v1.json");
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      mode: "read_only_taxonomy_staging_no_db_write",
      total_books: books.length,
      classified_count: sorted.length,
      invalid_count: invalid.length,
      tokens: { prompt: totalPrompt, completion: totalCompletion },
      by_form: byForm,
      by_genre: Object.fromEntries(Object.entries(byGenre).sort((a, b) => b[1] - a[1])),
      by_subgenre: Object.fromEntries(Object.entries(bySubgenre).sort((a, b) => a[0].localeCompare(b[0]))),
      invalid,
      books: sorted,
    },
    null,
    2
  )
);

console.log("\n=== TAXONOMY SORT COMPLETE ===");
console.log("Saved to:", outPath);
console.log("Classified:", sorted.length, "/", books.length, "| Invalid:", invalid.length);
console.log("By form:", byForm);
console.log("Tokens:", { prompt: totalPrompt, completion: totalCompletion });
console.log("\nBy primary genre:");
for (const [g, c] of Object.entries(byGenre).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${g.padEnd(34)} ${c}`);
}
console.log("\nKey book checks:");
for (const t of [
  "The Thursday Murder Club",
  "The Spy Who Came in from the Cold",
  "Tinker Tailor Soldier Spy",
  "The Silent Patient",
  "The House in the Cerulean Sea",
  "The Midnight Library",
  "Educated",
  "Eleanor Oliphant Is Completely Fine",
  "Lessons in Chemistry",
  "Half of a Yellow Sun",
]) {
  const b = sorted.find((x) => x.title === t);
  if (b) console.log(`  - ${b.title} → [${b.form}] ${b.primary_genre} › ${b.primary_subgenre}${b.secondary_subgenre ? ` (+ ${b.secondary_subgenre})` : ""}`);
}
