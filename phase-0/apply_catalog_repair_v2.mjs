/**
 * Atomic transactional repair/rollback script for `dev-b1` ONLY.
 * DOES NOT call any Sarvam APIs inside the transaction — reads pre-staged JSON from disk.
 *
 * SAFETY: Refuses to run without explicit `--confirm-dev-b1` (apply) or `--rollback`.
 *
 * Usage:
 *   node phase-0/apply_catalog_repair_v2.mjs --confirm-dev-b1
 *   node phase-0/apply_catalog_repair_v2.mjs --rollback
 */
import dns from "node:dns";
import fs from "node:fs";
import pg from "pg";
import { toPgVectorLiteral } from "../phase-3/embeddings.mjs";

// Fallback to public DNS only if local OS resolver returns ENOTFOUND (keeps full TLS SNI/verify)
const origLookup = dns.lookup.bind(dns);
const publicResolver = new dns.Resolver();
publicResolver.setServers(["8.8.8.8", "1.1.1.1"]);
dns.lookup = (hostname, opts, cb) => {
  const callback = typeof opts === "function" ? opts : cb;
  const options = typeof opts === "function" ? {} : opts;
  return origLookup(hostname, options, (err, addr, family) => {
    if (!err || err.code !== "ENOTFOUND") return callback(err, addr, family);
    publicResolver.resolve4(hostname, (rErr, addrs) => {
      if (rErr || !addrs?.length) return callback(err, addr, family);
      if (options?.all) return callback(null, addrs.map((a) => ({ address: a, family: 4 })));
      return callback(null, addrs[0], 4);
    });
  });
};

const { Client } = pg;
const args = process.argv.slice(2);
const isApply = args.includes("--confirm-dev-b1");
const isRollback = args.includes("--rollback");

if (isApply === isRollback) {
  console.error("Refusing to run. Pass EXACTLY one of: --confirm-dev-b1 OR --rollback");
  process.exit(1);
}

if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[k]) process.env[k] = v;
  }
}

if (!process.env.DATABASE_URL) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  const preRes = await client.query(
    `SELECT count(*)::int AS total FROM books WHERE owner_id IS NULL AND is_recommendable = true`
  );
  const preCount = preRes.rows[0].total;
  if (preCount !== 154) {
    throw new Error(`Pre-write check failed: expected 154 recommendable books, got ${preCount}`);
  }

  await client.query("BEGIN");
  let updated = 0;

  if (isApply) {
    const staged = JSON.parse(fs.readFileSync("phase-0/backups/books_staged_embeddings_v2.json", "utf8"));
    for (const row of staged) {
      const vec = toPgVectorLiteral(row.embedding);
      const r = await client.query(
        `UPDATE books
         SET summary = $1,
             embedding = $2::vector
         WHERE id = $3 AND owner_id IS NULL AND is_recommendable = true`,
        [row.summary, vec, row.id]
      );
      updated += r.rowCount;
    }
    if (updated !== staged.length) {
      throw new Error(`Row count mismatch: expected ${staged.length}, updated ${updated}`);
    }
  } else {
    const backup = JSON.parse(fs.readFileSync("phase-0/backups/books_dev_b1_embeddings_backup.json", "utf8"));
    for (const row of backup) {
      const r = await client.query(
        `UPDATE books
         SET summary = $1,
             embedding = $2::vector
         WHERE id = $3 AND owner_id IS NULL AND is_recommendable = true`,
        [row.summary, row.embedding_vec, row.id]
      );
      updated += r.rowCount;
    }
    if (updated !== 154) {
      throw new Error(`Rollback row count mismatch: expected 154, updated ${updated}`);
    }
  }

  const postRes = await client.query(
    `SELECT count(*)::int AS total, count(embedding)::int AS with_emb
     FROM books WHERE owner_id IS NULL AND is_recommendable = true`
  );
  if (postRes.rows[0].total !== 154 || postRes.rows[0].with_emb !== 154) {
    throw new Error(`Post-write check failed: ${JSON.stringify(postRes.rows[0])}`);
  }

  await client.query("COMMIT");
  console.log(JSON.stringify({ mode: isApply ? "apply" : "rollback", preCount, updated, post: postRes.rows[0] }, null, 2));
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("ROLLED BACK:", err.message);
  process.exit(1);
} finally {
  await client.end();
}
