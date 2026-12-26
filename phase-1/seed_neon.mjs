/**
 * Step 2: Seed phase-1/books_catalog.json into Neon Postgres (`books` table, owner_id = NULL).
 * Requires: npm install pg
 * Usage: DATABASE_URL="..." node phase-1/seed_neon.mjs
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const CATALOG_PATH = path.resolve("phase-1/books_catalog.json");

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Missing DATABASE_URL environment variable.");
  }

  const books = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();

  let inserted = 0;
  try {
    for (const b of books) {
      const exists = await client.query(
        `SELECT 1 FROM books WHERE owner_id IS NULL AND lower(title) = lower($1) AND lower(author) = lower($2) LIMIT 1`,
        [b.title, b.author]
      );
      if (exists.rowCount > 0) continue;

      await client.query(
        `INSERT INTO books (owner_id, isbn10, title, author, language, page_count, format, summary)
         VALUES (NULL, $1, $2, $3, $4, $5, $6, $7)`,
        [b.isbn10 ?? null, b.title, b.author, b.language, b.page_count ?? null, b.format ?? "physical", b.summary ?? null]
      );
      inserted++;
    }
    console.log(`Seed complete: inserted ${inserted} new books into public catalog.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
