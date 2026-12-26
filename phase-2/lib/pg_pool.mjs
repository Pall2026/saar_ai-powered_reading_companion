import dns from "node:dns";
import pg from "pg";

const globalForPg = globalThis;

function resolveWithFallback(hostname) {
  return new Promise((resolve, reject) => {
    dns.lookup(hostname, (err, addr) => {
      if (!err && addr) return resolve(addr);
      const resolver = new dns.Resolver();
      resolver.setServers(["1.1.1.1", "8.8.8.8"]);
      resolver.resolve4(hostname, (resErr, addrs) => {
        if (resErr || !addrs?.length) return reject(err || resErr);
        return resolve(addrs[0]);
      });
    });
  });
}

async function initPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");
  const url = new URL(connectionString);
  const originalHost = url.hostname;
  const resolvedIp = await resolveWithFallback(originalHost);

  return new pg.Pool({
    host: resolvedIp,
    port: Number(url.port || 5432),
    database: url.pathname.replace(/^\//, ""),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: { servername: originalHost, rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
  });
}

export async function getPool() {
  if (!globalForPg.__saarPgPoolV2) {
    globalForPg.__saarPgPoolV2 = await initPool();
  }
  return globalForPg.__saarPgPoolV2;
}

export async function queryWithRetry(text, params = [], retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const pool = await getPool();
      return await pool.query(text, params);
    } catch (err) {
      lastErr = err;
      globalForPg.__saarPgPoolV2 = null;
      const transient = err?.code === "ENOTFOUND" || err?.code === "EAI_AGAIN" || err?.code === "ECONNRESET";
      if (!transient || i === retries) throw err;
      await new Promise((r) => setTimeout(r, 350 * (i + 1)));
    }
  }
  throw lastErr;
}
