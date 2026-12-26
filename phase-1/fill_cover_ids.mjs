/**
 * Phase D: Fill books.cover_id from Open Library (1 req/sec, User-Agent, strict title+author match).
 * Only touches is_recommendable = true rows where cover_id IS NULL.
 * Usage: node --env-file=.env.local phase-1/fill_cover_ids.mjs
 */
import pg from "pg";

const USER_AGENT =
  process.env.OPEN_LIBRARY_USER_AGENT ||
  "SaarReadingCompanion/0.1 (cover-id-lookup; contact: team@saar.local)";

function normalize(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titlesMatch(expected, actual) {
  const e = normalize(expected);
  const a = normalize(actual);
  if (!e || !a) return false;
  return a === e || a.startsWith(e) || e.startsWith(a);
}

function authorsMatch(expected, authorNames = []) {
  const tokens = normalize(expected).split(" ").filter((t) => t.length >= 3);
  if (tokens.length === 0) return false;
  const surname = tokens[tokens.length - 1];
  return authorNames.some((n) => {
    const nn = normalize(n);
    return nn.includes(surname) && tokens.some((tok) => nn.includes(tok));
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function lookupCoverId(title, author) {
  const q = `title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`;
  const url = `https://openlibrary.org/search.json?${q}&limit=5&fields=title,author_name,cover_i`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) return null;
  const data = await res.json();
  const match = (data.docs ?? []).find(
    (d) => d.cover_i && titlesMatch(title, d.title) && authorsMatch(author, d.author_name ?? [])
  );
  return match?.cover_i ? Number(match.cover_i) : null;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");

  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  let updated = 0;
  let missing = 0;

  try {
    const { rows } = await client.query(`
      SELECT id, title, author
      FROM books
      WHERE owner_id IS NULL AND is_recommendable = true AND cover_id IS NULL
      ORDER BY title ASC;
    `);
    console.log(`Looking up cover_id for ${rows.length} recommendable books...`);

    for (let i = 0; i < rows.length; i++) {
      if (i > 0) await sleep(1050);
      const b = rows[i];
      const coverId = await lookupCoverId(b.title, b.author);
      if (coverId) {
        await client.query(`UPDATE books SET cover_id = $1 WHERE id = $2`, [coverId, b.id]);
        updated++;
        console.log(`[${i + 1}/${rows.length}] ${b.title} -> ${coverId}`);
      } else {
        missing++;
        console.log(`[${i + 1}/${rows.length}] ${b.title} -> (none)`);
      }
    }
    console.log(`Done! Updated ${updated} cover_ids, ${missing} missing.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
