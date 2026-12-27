/**
 * Phase B1: Seed ONLY complete, human-verified rows from data/curated_books.csv into Neon Postgres.
 * - Never deletes any existing rows in `books`.
 * - Rejects any row missing title, author, valid language (en|hi), genres, positive integer page_count,
 *   summary, source, or verified_by.
 * - Sets is_recommendable = true ONLY for imported verified complete rows.
 *
 * Usage: node --env-file=.env.local phase-1/seed_curated_csv.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";

const DEFAULT_CSV_PATH = path.resolve("data/curated_books.csv");

export function parseCsvLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function parseCsv(content) {
  const lines = String(content)
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? "";
    });
    return row;
  });
}

export function validateVerifiedBookRow(row) {
  const title = (row.title ?? "").trim();
  const author = (row.author ?? "").trim();
  const language = (row.language ?? "").trim().toLowerCase();
  const genresRaw = (row.genres ?? "").trim();
  const genres = genresRaw
    ? genresRaw.split("|").map((g) => g.trim()).filter(Boolean)
    : [];
  const pageCountRaw = (row.page_count ?? "").trim();
  const page_count = pageCountRaw ? Number(pageCountRaw) : NaN;
  const summary = (row.summary ?? "").trim();
  const source = (row.source ?? "").trim();
  const verified_by = (row.verified_by ?? "").trim();

  const missing = [];
  if (!title) missing.push("title");
  if (!author) missing.push("author");
  if (!["en", "hi"].includes(language)) missing.push("language");
  if (genres.length === 0) missing.push("genres");
  if (!Number.isInteger(page_count) || page_count <= 0) missing.push("page_count");
  if (!summary) missing.push("summary");
  if (!source) missing.push("source");
  if (!verified_by) missing.push("verified_by");

  if (missing.length > 0) {
    return { valid: false, missing, book: null };
  }

  return {
    valid: true,
    missing: [],
    book: { title, author, language, genres, page_count, summary, source, verified_by },
  };
}

export const KNOWN_GENRES = [
  "light_fiction",
  "thriller",
  "short_stories",
  "self_growth",
  "business",
  "hindi_classics",
  "biography",
  "mythology_epic",
  "historical_fiction",
  "fantasy_scifi",
  "history_science",
  "romance",
  "dystopian",
  "horror",
  "action_adventure",
  "magical_realism",
  "literary_fiction",
  "food_travel_arts",
  "poetry_drama",
  "graphic_novels_manga",
  "political_satire",
];

export function filterEligibleBooks(rows) {
  const eligible = [];
  const skipped = [];
  const unknownGenres = new Set();
  const genreCounts = {};

  for (const row of rows) {
    const res = validateVerifiedBookRow(row);
    if (res.valid) {
      eligible.push(res.book);
      for (const g of res.book.genres) {
        genreCounts[g] = (genreCounts[g] ?? 0) + 1;
        if (!KNOWN_GENRES.includes(g)) unknownGenres.add(g);
      }
    } else {
      skipped.push({ title: row.title || "(untitled)", missing: res.missing });
    }
  }
  return { eligible, skipped, genreCounts, unknownGenres: Array.from(unknownGenres) };
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");

  const csvPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_CSV_PATH;
  const rows = parseCsv(fs.readFileSync(csvPath, "utf8"));
  const { eligible, skipped, genreCounts, unknownGenres } = filterEligibleBooks(rows);

  console.log(`Parsed ${rows.length} rows: ${eligible.length} verified & complete, ${skipped.length} rejected.`);
  if (skipped.length > 0) {
    const reasonCounts = {};
    for (const s of skipped) {
      const key = s.missing.join(", ");
      reasonCounts[key] = (reasonCounts[key] ?? 0) + 1;
    }
    console.log("Rejection reasons:", reasonCounts);
  }
  if (Object.keys(genreCounts).length > 0) {
    console.log("Genre counts (eligible):", genreCounts);
  }
  if (unknownGenres.length > 0) {
    console.log("WARNING — Unrecognised genre names:", unknownGenres);
  }
  if (eligible.length === 0) {
    console.log("Nothing imported. Fill page_count, summary, source, and verified_by before seeding.");
    return;
  }

  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  let inserted = 0;
  let updated = 0;
  try {
    for (const b of eligible) {
      const existing = await client.query(
        `SELECT id FROM books WHERE owner_id IS NULL AND lower(title) = lower($1) AND lower(author) = lower($2) LIMIT 1`,
        [b.title, b.author]
      );
      if (existing.rowCount > 0) {
        await client.query(
          `UPDATE books
           SET language = $1, genres = $2, page_count = $3, summary = $4, source = $5, is_recommendable = true
           WHERE id = $6`,
          [b.language, b.genres, b.page_count, b.summary, `${b.source} (verified:${b.verified_by})`, existing.rows[0].id]
        );
        updated++;
      } else {
        await client.query(
          `INSERT INTO books (owner_id, title, author, language, genres, page_count, format, summary, source, is_recommendable)
           VALUES (NULL, $1, $2, $3, $4, $5, 'physical', $6, $7, true)`,
          [b.title, b.author, b.language, b.genres, b.page_count, b.summary, `${b.source} (verified:${b.verified_by})`]
        );
        inserted++;
      }
    }
    console.log(`Import complete: ${inserted} inserted, ${updated} updated as is_recommendable=true.`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
