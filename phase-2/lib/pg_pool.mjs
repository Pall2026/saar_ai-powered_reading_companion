import pg from "pg";

const globalForPg = globalThis;

export function getPool() {
  if (!globalForPg.__saarPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("Missing DATABASE_URL.");
    globalForPg.__saarPgPool = new pg.Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
    });
  }
  return globalForPg.__saarPgPool;
}

export async function queryWithRetry(text, params = [], retries = 2) {
  const pool = getPool();
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await pool.query(text, params);
    } catch (err) {
      lastErr = err;
      const transient = err?.code === "ENOTFOUND" || err?.code === "EAI_AGAIN" || err?.code === "ECONNRESET";
      if (!transient || i === retries) throw err;
      await new Promise((r) => setTimeout(r, 350 * (i + 1)));
    }
  }
  throw lastErr;
}
