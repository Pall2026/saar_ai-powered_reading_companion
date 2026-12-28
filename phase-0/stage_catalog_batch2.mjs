/**
 * Read-only Open Library (+ Wikipedia overview fallback) staging script for Batch 2:
 * Poetry & Drama, Political Thrillers, Romance (varied sub-genres),
 * Mystery (varied sub-genres), Horror (varied sub-genres), and Historical Fiction.
 *
 * Checks duplicates against all 176 live dev-b1 books.
 * Does NOT write to Postgres and does NOT generate embeddings.
 */
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";
import pg from "pg";

const UA =
  process.env.OPEN_LIBRARY_USER_AGENT ||
  "SaarReadingCompanion/0.1 (catalog-batch2-staging; contact: team@saar.local)";

const CANDIDATES = [
  // Poetry & Drama
  { title: "The Prophet", author: "Kahlil Gibran", primary_genre: "Poetry & Drama", primary_subgenre: "Poetry", legacy_genre: "poetry_drama" },
  { title: "The Sun and Her Flowers", author: "Rupi Kaur", primary_genre: "Poetry & Drama", primary_subgenre: "Poetry", legacy_genre: "poetry_drama" },
  { title: "Macbeth", author: "William Shakespeare", primary_genre: "Poetry & Drama", primary_subgenre: "Play / Drama", legacy_genre: "poetry_drama" },
  { title: "Death of a Salesman", author: "Arthur Miller", primary_genre: "Poetry & Drama", primary_subgenre: "Play / Drama", legacy_genre: "poetry_drama" },

  // Political Thrillers
  { title: "The Constant Gardener", author: "John le Carré", primary_genre: "Thriller & Suspense", primary_subgenre: "Political Thriller", legacy_genre: "thriller" },
  { title: "The Pelican Brief", author: "John Grisham", primary_genre: "Thriller & Suspense", primary_subgenre: "Political Thriller", legacy_genre: "thriller" },
  { title: "The Ghost", author: "Robert Harris", primary_genre: "Thriller & Suspense", primary_subgenre: "Political Thriller", legacy_genre: "thriller" },
  { title: "Clear and Present Danger", author: "Tom Clancy", primary_genre: "Thriller & Suspense", primary_subgenre: "Political Thriller", legacy_genre: "thriller" },

  // Romance (varied sub-genres)
  { title: "Beach Read", author: "Emily Henry", primary_genre: "Romance", primary_subgenre: "Contemporary Romance", legacy_genre: "romance" },
  { title: "Book Lovers", author: "Emily Henry", primary_genre: "Romance", primary_subgenre: "Small-Town Romance", legacy_genre: "romance" },
  { title: "The Duke and I", author: "Julia Quinn", primary_genre: "Romance", primary_subgenre: "Historical Romance", legacy_genre: "romance" },
  { title: "The Love Hypothesis", author: "Ali Hazelwood", primary_genre: "Romance", primary_subgenre: "Contemporary Romance", legacy_genre: "romance" },
  { title: "Twilight", author: "Stephenie Meyer", primary_genre: "Romance", primary_subgenre: "Paranormal Romance", legacy_genre: "romance" },

  // Mystery (varied sub-genres)
  { title: "The Maltese Falcon", author: "Dashiell Hammett", primary_genre: "Mystery", primary_subgenre: "Hardboiled / Noir", legacy_genre: "thriller" },
  { title: "The Name of the Rose", author: "Umberto Eco", primary_genre: "Mystery", primary_subgenre: "Historical Mystery", legacy_genre: "thriller" },
  { title: "The Devotion of Suspect X", author: "Keigo Higashino", primary_genre: "Mystery", primary_subgenre: "Police Procedural", legacy_genre: "thriller" },
  { title: "The Girl with the Dragon Tattoo", author: "Stieg Larsson", primary_genre: "Mystery", primary_subgenre: "Police Procedural", legacy_genre: "thriller" },

  // Horror (varied sub-genres)
  { title: "The Haunting of Hill House", author: "Shirley Jackson", primary_genre: "Horror", primary_subgenre: "Psychological Horror", legacy_genre: "horror" },
  { title: "Dracula", author: "Bram Stoker", primary_genre: "Horror", primary_subgenre: "Gothic Horror", legacy_genre: "horror" },
  { title: "Rebecca", author: "Daphne du Maurier", primary_genre: "Horror", primary_subgenre: "Gothic Horror", legacy_genre: "horror" },
  { title: "It", author: "Stephen King", primary_genre: "Horror", primary_subgenre: "Supernatural Horror", legacy_genre: "horror" },

  // Historical Fiction (varied sub-genres)
  { title: "Wolf Hall", author: "Hilary Mantel", primary_genre: "Historical Fiction", primary_subgenre: "Biographical Fiction", legacy_genre: "historical_fiction" },
  { title: "The Song of Achilles", author: "Madeline Miller", primary_genre: "Historical Fiction", primary_subgenre: "Biographical Fiction", legacy_genre: "historical_fiction" },
  { title: "The Man in the High Castle", author: "Philip K. Dick", primary_genre: "Historical Fiction", primary_subgenre: "Alternate History", legacy_genre: "historical_fiction" },
  { title: "A Thousand Splendid Suns", author: "Khaled Hosseini", primary_genre: "Historical Fiction", primary_subgenre: "Historical Saga", legacy_genre: "historical_fiction" },
];

// Fallback DNS resolver for Neon pooler hostname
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

function normKey(title, author) {
  const clean = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${clean(title)}::${clean(author).split(" ").pop() || ""}`;
}

function isValidIsbn13(raw) {
  const d = String(raw || "").replace(/[^0-9]/g, "");
  if (d.length !== 13 || (!d.startsWith("978") && !d.startsWith("979"))) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(d[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(d[12]);
}

function isValidIsbn10(raw) {
  const c = String(raw || "").replace(/[^0-9Xx]/g, "").toUpperCase();
  if (c.length !== 10) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    if (!/\d/.test(c[i])) return false;
    sum += Number(c[i]) * (10 - i);
  }
  const last = c[9] === "X" ? 10 : Number(c[9]);
  return Number.isFinite(last) && (sum + last) % 11 === 0;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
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

async function fetchBook(item) {
  const sourceUrls = [];
  const ol = await fetchJson(
    `https://openlibrary.org/search.json?title=${encodeURIComponent(item.title)}&author=${encodeURIComponent(item.author)}&limit=3&fields=key,title,author_name,first_publish_year,number_of_pages_median,isbn,cover_i`
  );
  const doc = Array.isArray(ol?.docs) && ol.docs.length > 0 ? ol.docs[0] : null;

  let synopsis = null;
  if (doc?.key) {
    sourceUrls.push(`https://openlibrary.org${doc.key}`);
    const work = await fetchJson(`https://openlibrary.org${doc.key}.json`);
    const desc = work?.description;
    if (typeof desc === "string" && desc.trim().length > 60) {
      synopsis = desc.trim().slice(0, 700);
    } else if (typeof desc?.value === "string" && desc.value.trim().length > 60) {
      synopsis = desc.value.trim().slice(0, 700);
    }
  }

  // Fallback to Wikipedia overview when Open Library lacks a clean work description
  if (!synopsis) {
    let wiki = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(item.title.replace(/\s+/g, "_"))}`);
    if (wiki?.type === "disambiguation" || !wiki?.extract) {
      const ws = await fetchJson(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${item.title} ${item.author}`)}&gsrlimit=2&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=650&format=json`
      );
      const hit = ws?.query?.pages ? Object.values(ws.query.pages)[0] : null;
      if (hit?.extract) wiki = { extract: hit.extract, content_urls: { desktop: { page: hit.fullurl || null } } };
    }
    if (wiki?.extract) {
      synopsis = String(wiki.extract).trim().slice(0, 700);
      if (wiki?.content_urls?.desktop?.page) sourceUrls.push(wiki.content_urls.desktop.page);
    }
  }

  const isbn13 = (doc?.isbn || []).find(isValidIsbn13) ?? null;
  const isbn10 = (doc?.isbn || []).find(isValidIsbn10) ?? null;
  const pageCount = Number.isFinite(Number(doc?.number_of_pages_median)) ? Number(doc.number_of_pages_median) : null;
  const coverId = Number.isInteger(doc?.cover_i) ? doc.cover_i : null;

  const unresolved = [];
  if (!isbn10 && !isbn13) unresolved.push("isbn");
  if (!pageCount) unresolved.push("page_count");
  if (!coverId) unresolved.push("cover_id");
  if (!synopsis) unresolved.push("synopsis");

  return {
    title: item.title,
    author: item.author,
    isbn13,
    isbn10,
    page_count: pageCount,
    cover_id: coverId,
    first_publish_year: Number.isInteger(doc?.first_publish_year) ? doc.first_publish_year : null,
    synopsis,
    primary_genre: item.primary_genre,
    primary_subgenre: item.primary_subgenre,
    genres: [item.legacy_genre],
    source_urls: sourceUrls,
    metadata_confidence: sourceUrls.length >= 1 && synopsis && pageCount ? "high" : synopsis ? "medium" : "low",
    unresolved_fields: unresolved,
  };
}

// Check duplicates against live dev-b1 (176 books)
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true } });
const existingRes = await pool.query("SELECT title, author FROM books WHERE owner_id IS NULL AND is_recommendable = true");
await pool.end();
const existingKeys = new Set(existingRes.rows.map((r) => normKey(r.title, r.author)));

const duplicates = [];
const staged = [];
for (const item of CANDIDATES) {
  if (existingKeys.has(normKey(item.title, item.author))) {
    duplicates.push({ title: item.title, author: item.author });
    continue;
  }
  const book = await fetchBook(item);
  staged.push(book);
}

const byGenre = staged.reduce((acc, b) => {
  acc[b.primary_genre] = (acc[b.primary_genre] || 0) + 1;
  return acc;
}, {});

const outPath = path.resolve("phase-0/backups/catalog_expansion_batch2_staged.json");
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      mode: "read_only_staging_no_db_write_no_embeddings",
      existing_catalog_count: existingRes.rows.length,
      duplicates_skipped: duplicates,
      staged_count: staged.length,
      by_primary_genre: byGenre,
      unresolved_summary: staged.filter((b) => b.unresolved_fields.length > 0).map((b) => ({ title: b.title, unresolved_fields: b.unresolved_fields })),
      candidates: staged,
    },
    null,
    2
  )
);

console.log("Saved:", outPath);
console.log("Duplicates skipped:", duplicates.map((d) => d.title));
console.log("Staged:", staged.length, "| By genre:", byGenre);
for (const b of staged) {
  console.log(`- [${b.metadata_confidence}] ${b.title} (${b.author}) | ${b.primary_genre} › ${b.primary_subgenre} | p=${b.page_count} cover=${b.cover_id} | missing=[${b.unresolved_fields.join(",")}]`);
}
