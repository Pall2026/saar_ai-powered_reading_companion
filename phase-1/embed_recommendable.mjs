/**
 * Phase B2: Embed all is_recommendable = true books ONCE with embeddinggemma-2 (768-dim).
 * Usage: node --env-file=.env.local phase-1/embed_recommendable.mjs
 */
import pg from "pg";
import { embedTexts, formatDocumentForEmbedding, toPgVectorLiteral } from "../phase-3/embeddings.mjs";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");
  if (!process.env.SARVAM_API_KEY) throw new Error("Missing SARVAM_API_KEY.");

  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows } = await client.query(`
      SELECT id, title, author, summary, genres
      FROM books
      WHERE owner_id IS NULL AND is_recommendable = true AND embedding IS NULL
      ORDER BY title ASC;
    `);
    console.log(`Found ${rows.length} recommendable books missing embeddings.`);
    if (rows.length === 0) return;

    const docs = rows.map(formatDocumentForEmbedding);
    const { vectors, promptTokens } = await embedTexts(docs);

    for (let i = 0; i < rows.length; i++) {
      await client.query(`UPDATE books SET embedding = $1::vector WHERE id = $2`, [
        toPgVectorLiteral(vectors[i]),
        rows[i].id,
      ]);
    }
    console.log(`Embedded ${rows.length} books (768-dim). Prompt tokens: ${promptTokens}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
