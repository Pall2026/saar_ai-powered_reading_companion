/**
 * Auto-tag existing books in Neon Postgres with MVP genre tags.
 * Zero AI cost — deterministic keyword matching on title, summary, and language.
 * Usage: node --env-file=.env.local phase-1/tag_genres.mjs
 */
import pg from "pg";

const RULES = [
  { genre: "short_stories", re: /\b(short stor|stories|tale|tales|fable|anthology|collection|कहानी|कहानियाँ|कथा)\b/i },
  { genre: "thriller", re: /\b(mystery|thriller|murder|detective|crime|suspense|spy|secret|dark)\b/i },
  { genre: "self_growth", re: /\b(habit|atomic|mind|focus|productiv|self|life|guide|psycholog|success|think|happy|calm|sleep|work|grow|learn)\b/i },
  { genre: "biography", re: /\b(biography|autobiography|memoir|diary|letters|my life|story of my|आत्मकथा|जीवनी)\b/i },
  { genre: "hindi_classics", re: /\b(premchand|dinkar|mahadevi|nirala|pant|harivansh|godan|gaban|rashmirathi|kamayani|gunahon|maila anchal|hindi|classic|भारत|प्रेमचंद|गोदान|उपन्यास)\b/i },
];

function classifyBook(book) {
  const haystack = `${book.title ?? ""} ${book.summary ?? ""} ${book.author ?? ""}`;
  const tags = new Set();

  for (const { genre, re } of RULES) {
    if (re.test(haystack)) tags.add(genre);
  }

  // Fallback by language/length so every book is discoverable
  if (tags.size === 0) {
    if (book.language === "hi") {
      tags.add("hindi_classics");
    } else if (book.page_count && book.page_count <= 200) {
      tags.add("short_stories");
    } else {
      tags.add("light_fiction");
    }
  }

  return Array.from(tags);
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");

  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows } = await client.query(`SELECT id, title, author, summary, language, page_count FROM books`);
    let updated = 0;

    for (const row of rows) {
      const genres = classifyBook(row);
      await client.query(`UPDATE books SET genres = $1 WHERE id = $2`, [genres, row.id]);
      updated++;
    }

    console.log(`Tagged ${updated} books with genres.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
