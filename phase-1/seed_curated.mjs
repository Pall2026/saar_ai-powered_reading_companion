/**
 * Upsert curated, high-quality starter books into Neon Postgres (`books` table).
 * Keeps curated books accurate and discoverable above noisy Open Library fallbacks.
 * Usage: node --env-file=.env.local phase-1/seed_curated.mjs
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const CURATED_PATH = path.resolve("phase-1/curated_books.json");

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");

  const books = JSON.parse(fs.readFileSync(CURATED_PATH, "utf8"));
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    // Exclude noisy academic/mis-tagged books from light_fiction fallback
    await client.query(`
      UPDATE books
      SET genres = array_remove(genres, 'light_fiction')
      WHERE owner_id IS NULL
        AND (
          lower(title) LIKE '%academic%'
          OR lower(title) LIKE '%french short fiction%'
          OR lower(title) LIKE '%war of the worlds%'
          OR lower(title) LIKE '%hound of the baskervilles%'
        )
    `);

    for (const b of books) {
      const existing = await client.query(
        `SELECT id FROM books WHERE owner_id IS NULL AND lower(title) = lower($1) LIMIT 1`,
        [b.title]
      );
      if (existing.rowCount > 0) {
        await client.query(
          `UPDATE books SET author = $1, language = $2, page_count = $3, isbn10 = $4, summary = $5, genres = $6 WHERE id = $7`,
          [b.author, b.language, b.page_count, b.isbn10, b.summary, b.genres, existing.rows[0].id]
        );
      } else {
        await client.query(
          `INSERT INTO books (owner_id, isbn10, title, author, language, page_count, format, summary, genres)
           VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8)`,
          [b.isbn10, b.title, b.author, b.language, b.page_count, b.format, b.summary, b.genres]
        );
      }
    }

    console.log(`Seeded/updated ${books.length} curated books.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
