/**
 * Controlled atomic insert of the 23 verified Priority 1–4 catalogue expansion books
 * (and their pre-computed 768-dim embeddinggemma-2 vectors) into Neon dev-b1 ONLY.
 *
 * Requires `--confirm-dev-b1` to execute writes.
 * Saves inserted IDs to `phase-0/backups/catalog_expansion_inserted_ids_v1.json` for easy rollback.
 */
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";
import pg from "pg";
import { toPgVectorLiteral, EMBEDDING_DIM } from "../phase-3/embeddings.mjs";

const confirmed = process.argv.includes("--confirm-dev-b1");

// Fallback DNS resolver for local macOS ENOTFOUND on Neon pooler hostname (preserves full TLS verify)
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

// Load .env.local without printing any secrets
if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
}

if (!process.env.DATABASE_URL) {
  console.error("Missing DATABASE_URL.");
  process.exit(1);
}

const verified = JSON.parse(fs.readFileSync("phase-0/backups/catalog_expansion_verified_v1.json", "utf8"));
const stagedEmb = JSON.parse(fs.readFileSync("phase-0/backups/catalog_expansion_embeddings_staged_v1.json", "utf8"));

if (verified.candidates.length !== 23 || stagedEmb.records.length !== 23) {
  console.error("Unexpected staging count:", verified.candidates.length, stagedEmb.records.length);
  process.exit(1);
}

const embByTitle = new Map(stagedEmb.records.map((r) => [r.title, r]));
for (const c of verified.candidates) {
  const e = embByTitle.get(c.title);
  if (!e || !Array.isArray(e.embedding) || e.embedding.length !== EMBEDDING_DIM || !e.embedding.every(Number.isFinite)) {
    console.error("Invalid or missing staged embedding for:", c.title);
    process.exit(1);
  }
}

if (!confirmed) {
  console.log("Dry-run checks PASSED (23 verified books + 23 finite 768-dim vectors). Re-run with --confirm-dev-b1 to write.");
  process.exit(0);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
});

const client = await pool.connect();
try {
  // Verify schema columns before opening transaction
  const colRes = await client.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'books' ORDER BY ordinal_position"
  );
  const cols = new Set(colRes.rows.map((r) => r.column_name));
  console.log("books columns:", [...cols].join(", "));

  const pre = await client.query(
    "SELECT count(*)::int AS total, count(embedding)::int AS with_emb FROM books WHERE owner_id IS NULL AND is_recommendable = true AND language = 'en'"
  );
  console.log("Pre-write dev-b1 counts:", pre.rows[0]);

  await client.query("BEGIN");

  const inserted = [];
  const skipped = [];

  for (const c of verified.candidates) {
    const dup = await client.query(
      "SELECT id FROM books WHERE owner_id IS NULL AND lower(title) = lower($1) AND lower(author) = lower($2) LIMIT 1",
      [c.title, c.author]
    );
    if (dup.rows.length > 0) {
      skipped.push({ title: c.title, existing_id: dup.rows[0].id });
      continue;
    }

    const e = embByTitle.get(c.title);
    const vecLiteral = toPgVectorLiteral(e.embedding);
    const isbn10 = c.isbn10 ? String(c.isbn10).replace(/[^0-9Xx]/g, "").slice(0, 10) : null;
    const coverId = Number.isInteger(c.cover_id) ? String(c.cover_id) : null;
    const contentNote =
      Array.isArray(c.content_warnings) && c.content_warnings.length > 0
        ? c.content_warnings.join(", ")
        : null;
    const source = c.source_urls?.some((u) => u.includes("openlibrary.org")) ? "openlibrary" : "wikipedia";

    const ins = await client.query(
      `INSERT INTO books (
        owner_id, isbn10, cover_id, title, author, language, page_count, format,
        summary, genres, source, content_note, is_recommendable, embedding
      ) VALUES (
        NULL, $1, $2, $3, $4, 'en', $5, 'physical',
        $6, $7::text[], $8, $9, true, $10::vector
      ) RETURNING id, title, author`,
      [
        isbn10,
        coverId,
        c.title,
        c.author,
        c.page_count,
        c.synopsis,
        c.genres,
        source,
        contentNote,
        vecLiteral,
      ]
    );
    inserted.push(ins.rows[0]);
  }

  const post = await client.query(
    "SELECT count(*)::int AS total, count(embedding)::int AS with_emb FROM books WHERE owner_id IS NULL AND is_recommendable = true AND language = 'en'"
  );
  console.log("Post-write dev-b1 counts (inside txn):", post.rows[0]);

  await client.query("COMMIT");

  const rollbackPath = path.resolve("phase-0/backups/catalog_expansion_inserted_ids_v1.json");
  fs.writeFileSync(
    rollbackPath,
    JSON.stringify(
      {
        committed_at: new Date().toISOString(),
        pre_counts: pre.rows[0],
        post_counts: post.rows[0],
        inserted_count: inserted.length,
        skipped_existing: skipped,
        inserted,
      },
      null,
      2
    )
  );
  console.log("COMMITTED! Inserted:", inserted.length, "| Skipped:", skipped.length);
  console.log("Rollback log saved to:", rollbackPath);
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("ROLLED BACK due to error:", err.message);
  process.exit(1);
} finally {
  client.release();
  await pool.end();
}
