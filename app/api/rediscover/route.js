import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { buildCoverUrl, SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import { embedTexts, formatQueryForEmbedding } from "../../../phase-3/embeddings.mjs";
import {
  checkSpendCap,
  hashAnonIdentifier,
  INSERT_AI_USAGE_SQL,
  SELECT_ANON_DAILY_TOKENS_SQL,
  SELECT_GLOBAL_DAILY_TOKENS_SQL,
  SELECT_USER_DAILY_TOKENS_SQL,
} from "../../../phase-3/usage_guard.mjs";

const STRONG_MATCH_THRESHOLD = 0.70;
const RELATED_MATCH_THRESHOLD = 0.63;
const MAX_LOCAL_ITEMS = 120;
const MAX_RESULTS = 20;

// In-memory embedding cache keyed by SHA-256 of exact saved item text.
// Avoids re-embedding unchanged saved quotes/reflections across searches.
const TEXT_VECTOR_CACHE = new Map();
const MAX_CACHE_ENTRIES = 1000;

function cacheKeyForText(text) {
  return crypto.createHash("sha256").update(String(text)).digest("hex");
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

function keywordOverlapScore(query, text) {
  const stop = new Set(["the", "a", "an", "of", "to", "in", "on", "for", "and", "or", "is", "are", "was", "were", "that", "this", "it", "i", "my", "me", "we", "our", "about", "with", "from", "had", "have", "saved", "quote", "reflection", "looking", "find", "remember", "which", "book", "where", "wrote", "something"]);
  const tokenize = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stop.has(w));
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return 0;
  const textLower = String(text || "").toLowerCase();
  let hits = 0;
  for (const tok of qTokens) {
    if (textLower.includes(tok)) hits += 1;
  }
  return hits / qTokens.length;
}

function normalizeLocalItem(item) {
  if (!item || typeof item !== "object") return null;
  const userText = typeof item.user_text === "string" ? item.user_text : "";
  if (!userText.trim()) return null;
  const id = item.id ? String(item.id) : null;
  if (!id) return null;
  const entryType = item.entry_type === "reflection" ? "reflection" : "quote";
  return {
    id,
    entry_type: entryType,
    book_id: item.book_id ? String(item.book_id) : null,
    book_title: item.book_title ? String(item.book_title) : null,
    book_author: item.book_author ? String(item.book_author) : null,
    cover_id: item.cover_id ? String(item.cover_id) : null,
    coverUrl: item.coverUrl ? String(item.coverUrl) : buildCoverUrl(item.cover_id),
    chapter_or_page: item.chapter_or_page ? String(item.chapter_or_page) : null,
    user_text: userText, // Exact original saved text, NEVER modified
    created_at: item.created_at ? String(item.created_at) : null,
    source: "local",
  };
}

/**
 * POST /api/rediscover
 * Semantic vector search across the caller's own saved quotes & reflections.
 * - Strictly scoped to the authenticated user's DB rows via HTTP-only session cookie.
 * - Also accepts caller's own browser-local saved items (`localItems`, e.g. General Reflections).
 * - Uses existing Sarvam embeddinggemma-2 (768-dim) + in-memory SHA-256 vector cache (no DB migration).
 * - Never fabricates, paraphrases, or alters saved quote/reflection text or metadata.
 */
export async function POST(req) {
  const { query = "", localItems = [] } = (await req.json()) ?? {};
  const cleanQuery = String(query ?? "").trim();
  if (!cleanQuery) {
    return NextResponse.json({ error: "Please describe what you remember." }, { status: 400 });
  }

  let userId = null;
  try {
    const store = await cookies();
    const session = verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
    if (session?.userId) userId = String(session.userId);
  } catch {
    userId = null;
  }

  const allItems = [];
  const seenIds = new Set();

  // 1. Authenticated user's database-backed reflections/quotes (strictly scoped by r.user_id)
  if (userId && process.env.DATABASE_URL) {
    try {
      const dbRes = await queryWithRetry(
        `SELECT r.id, r.book_id, r.chapter_or_page, r.user_text, r.created_at,
                b.title AS book_title, b.author AS book_author, b.cover_id
         FROM reflections r
         JOIN books b ON b.id = r.book_id
         WHERE r.user_id = $1
           AND (b.owner_id IS NULL OR b.owner_id = $1)
         ORDER BY r.created_at DESC
         LIMIT 200`,
        [userId]
      );
      for (const row of dbRes.rows) {
        const id = String(row.id);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        allItems.push({
          id,
          entry_type: "reflection",
          book_id: row.book_id ? String(row.book_id) : null,
          book_title: row.book_title ? String(row.book_title) : null,
          book_author: row.book_author ? String(row.book_author) : null,
          cover_id: row.cover_id ? String(row.cover_id) : null,
          coverUrl: buildCoverUrl(row.cover_id),
          chapter_or_page: row.chapter_or_page ? String(row.chapter_or_page) : null,
          user_text: row.user_text, // Exact original saved text
          created_at: row.created_at ? new Date(row.created_at).toISOString() : null,
          source: "db",
        });
      }
    } catch (err) {
      console.error("[rediscover] DB error:", err?.message);
      return NextResponse.json({ error: "Could not search your saved notes right now." }, { status: 500 });
    }
  }

  // 2. Caller's own local saved quotes & general reflections (deduplicated by id)
  if (Array.isArray(localItems)) {
    for (const raw of localItems.slice(0, MAX_LOCAL_ITEMS)) {
      const norm = normalizeLocalItem(raw);
      if (!norm || seenIds.has(norm.id)) continue;
      seenIds.add(norm.id);
      allItems.push(norm);
    }
  }

  if (allItems.length === 0) {
    return NextResponse.json({
      matches: [],
      mode: "empty",
      emptyMessage: "I couldn't find a close match in your saved quotes and reflections.",
    });
  }

  let mode = "semantic";
  let scored = [];

  if (process.env.SARVAM_API_KEY) {
    try {
      const isAnonymous = !userId;
      const anonKey = isAnonymous ? getAnonKey(req) : null;
      let allowed = true;
      if (process.env.DATABASE_URL) {
        const globalRes = await queryWithRetry(SELECT_GLOBAL_DAILY_TOKENS_SQL);
        const callerRes = isAnonymous
          ? await queryWithRetry(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
          : await queryWithRetry(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
        allowed = checkSpendCap({
          isAnonymous,
          callerTokensToday: callerRes.rows[0]?.total_tokens ?? 0,
          globalTokensToday: globalRes.rows[0]?.total_tokens ?? 0,
        }).allowed;
      }

      if (allowed) {
        const textsToEmbed = [];
        const textKeysToEmbed = [];
        const docTexts = allItems.map((it) => {
          const meta = [it.entry_type, it.book_title, it.book_author].filter(Boolean).join(" · ");
          return meta ? `title: ${meta} | text: ${it.user_text}` : `text: ${it.user_text}`;
        });

        for (let i = 0; i < docTexts.length; i++) {
          const key = cacheKeyForText(docTexts[i]);
          if (!TEXT_VECTOR_CACHE.has(key) && !textKeysToEmbed.includes(key)) {
            textKeysToEmbed.push(key);
            textsToEmbed.push(docTexts[i]);
          }
        }

        const queryInput = formatQueryForEmbedding(cleanQuery);
        const batchInputs = [queryInput, ...textsToEmbed];
        const emb = await embedTexts(batchInputs);
        const queryVec = emb.vectors[0];

        for (let i = 0; i < textKeysToEmbed.length; i++) {
          if (TEXT_VECTOR_CACHE.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = TEXT_VECTOR_CACHE.keys().next().value;
            TEXT_VECTOR_CACHE.delete(oldestKey);
          }
          TEXT_VECTOR_CACHE.set(textKeysToEmbed[i], emb.vectors[i + 1]);
        }

        if (process.env.DATABASE_URL && emb.promptTokens > 0) {
          await queryWithRetry(INSERT_AI_USAGE_SQL, [
            userId,
            anonKey,
            "rediscover_embed",
            emb.promptTokens,
            0,
          ]).catch(() => {});
        }

        scored = allItems.map((item, idx) => {
          const docVec = TEXT_VECTOR_CACHE.get(cacheKeyForText(docTexts[idx]));
          const similarity = cosineSimilarity(queryVec, docVec);
          return { item, score: similarity };
        });
      } else {
        mode = "keyword_fallback";
      }
    } catch (err) {
      console.error("[rediscover] Embedding fallback:", err?.message);
      mode = "keyword_fallback";
    }
  } else {
    mode = "keyword_fallback";
  }

  if (mode === "keyword_fallback") {
    scored = allItems.map((item) => ({
      item,
      score: keywordOverlapScore(cleanQuery, `${item.user_text} ${item.book_title ?? ""} ${item.book_author ?? ""}`),
    }));
  }

  const strongCutoff = mode === "semantic" ? STRONG_MATCH_THRESHOLD : 0.65;
  const relatedCutoff = mode === "semantic" ? RELATED_MATCH_THRESHOLD : 0.34;

  const matches = scored
    .filter((entry) => entry.score >= relatedCutoff)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map(({ item, score }) => ({
      ...item,
      relevance: score >= strongCutoff ? "Strong match" : "Related",
      similarity: Number(score.toFixed(4)),
    }));

  return NextResponse.json({
    matches,
    mode,
    emptyMessage:
      matches.length === 0
        ? "I couldn't find a close match in your saved quotes and reflections."
        : null,
  });
}
