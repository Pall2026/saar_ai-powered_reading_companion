/**
 * Strict deduplicated, atomic insert of Batch 2 books into Neon dev-b1.
 * - Checks duplicates by normalized title+author AND exact ISBN-10 against live dev-b1.
 * - Generates 768-dim embeddinggemma-2 vectors ONLY for non-duplicate books.
 * - Commits all inserts in a single BEGIN...COMMIT transaction and saves rollback IDs.
 */
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";
import pg from "pg";
import { embedTexts, EMBEDDING_DIM, formatDocumentForEmbedding, toPgVectorLiteral } from "../phase-3/embeddings.mjs";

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
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
}

function normKey(title, author) {
  const clean = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/^(the|a|an)\s+/, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${clean(title)}::${clean(author).split(" ").pop() || ""}`;
}

const batch = JSON.parse(fs.readFileSync("phase-0/backups/catalog_expansion_batch2_staged.json", "utf8"));
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true } });
const client = await pool.connect();

try {
  const preRes = await client.query(
    "SELECT id, title, author, isbn10 FROM books WHERE owner_id IS NULL"
  );
  const existingKeys = new Set(preRes.rows.map((r) => normKey(r.title, r.author)));
  const existingIsbns = new Set(preRes.rows.map((r) => r.isbn10).filter(Boolean));
  const preCount = await client.query(
    "SELECT count(*)::int AS total, count(embedding)::int AS with_emb FROM books WHERE owner_id IS NULL AND is_recommendable = true AND language = 'en'"
  );
  console.log("Pre-write dev-b1 counts:", preCount.rows[0]);

  const toInsert = [];
  const skipped = [];
  for (const b of batch.candidates) {
    const isbn10 = b.isbn10 ? String(b.isbn10).replace(/[^0-9Xx]/g, "").slice(0, 10) : null;
    if (existingKeys.has(normKey(b.title, b.author))) {
      skipped.push({ title: b.title, reason: "duplicate_title_author" });
      continue;
    }
    if (isbn10 && existingIsbns.has(isbn10)) {
      skipped.push({ title: b.title, reason: "duplicate_isbn10" });
      continue;
    }
    if (!b.synopsis || b.synopsis.trim().length < 20) {
      skipped.push({ title: b.title, reason: "missing_synopsis" });
      continue;
    }
    toInsert.push({ ...b, isbn10 });
  }

  console.log("Deduplicated to insert:", toInsert.length, "| Skipped:", skipped);
  if (toInsert.length === 0) {
    console.log("Nothing new to insert.");
    process.exit(0);
  }

  // Generate 768-dim embeddings outside the DB transaction
  const texts = toInsert.map((b) =>
    formatDocumentForEmbedding({
      title: b.title,
      author: b.author,
      summary: b.synopsis,
      genres: b.genres,
    })
  );
  const embRes = await embedTexts(texts);
  if (embRes.vectors.length !== toInsert.length) {
    throw new Error("Embedding count mismatch");
  }
  for (const v of embRes.vectors) {
    if (!Array.isArray(v) || v.length !== EMBEDDING_DIM || !v.every(Number.isFinite)) {
      throw new Error("Invalid embedding vector detected");
    }
  }

  // Atomic transaction
  await client.query("BEGIN");
  const inserted = [];
  for (let i = 0; i < toInsert.length; i++) {
    const b = toInsert[i];
    const vecLiteral = toPgVectorLiteral(embRes.vectors[i]);
    const coverId = Number.isInteger(b.cover_id) ? String(b.cover_id) : null;
    const source = b.source_urls?.some((u) => u.includes("openlibrary.org")) ? "openlibrary" : "wikipedia";
    const ins = await client.query(
      `INSERT INTO books (
        owner_id, isbn10, cover_id, title, author, language, page_count, format,
        summary, genres, source, content_note, is_recommendable, embedding
      ) VALUES (
        NULL, $1, $2, $3, $4, 'en', $5, 'physical',
        $6, $7::text[], $8, NULL, true, $9::vector
      ) RETURNING id, title, author, page_count`,
      [b.isbn10, coverId, b.title, b.author, b.page_count, b.synopsis, b.genres, source, vecLiteral]
    );
    inserted.push(ins.rows[0]);
  }

  const postCount = await client.query(
    "SELECT count(*)::int AS total, count(embedding)::int AS with_emb FROM books WHERE owner_id IS NULL AND is_recommendable = true AND language = 'en'"
  );
  console.log("Post-write dev-b1 counts:", postCount.rows[0]);
  await client.query("COMMIT");

  const rollbackPath = path.resolve("phase-0/backups/catalog_expansion_batch2_inserted_ids.json");
  fs.writeFileSync(
    rollbackPath,
    JSON.stringify(
      {
        committed_at: new Date().toISOString(),
        pre_counts: preCount.rows[0],
        post_counts: postCount.rows[0],
        embedding_prompt_tokens: embRes.promptTokens,
        skipped,
        inserted_count: inserted.length,
        inserted,
      },
      null,
      2
    )
  );
  console.log("COMMITTED! Inserted:", inserted.length, "| Embedding tokens:", embRes.promptTokens);
  console.log("Rollback log:", rollbackPath);
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("ROLLED BACK:", err.message);
  process.exit(1);
} finally {
  client.release();
  await pool.end();
}
