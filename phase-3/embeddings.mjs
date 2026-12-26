/**
 * Phase B2: Sarvam /v2/embeddings client using embeddinggemma-2 (768-dim).
 * Uses separate document and query prefixes for optimal retrieval quality.
 */

export const EMBEDDING_ENDPOINT = "https://api.sarvam.ai/v2/embeddings";
export const EMBEDDING_MODEL = "embeddinggemma-2";
export const EMBEDDING_DIM = 768;

export function formatDocumentForEmbedding({ title, author, summary, genres = [] }) {
  const genreText = Array.isArray(genres) ? genres.join(", ") : String(genres || "");
  return `title: ${title} | text: ${author}. ${genreText}. ${summary}`;
}

export function formatQueryForEmbedding(queryText) {
  return `task: search result | query: ${String(queryText || "").trim()}`;
}

export async function embedTexts(texts, { apiKey = process.env.SARVAM_API_KEY } = {}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const res = await fetch(EMBEDDING_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: texts,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Sarvam embeddings HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const vectors = (data?.data ?? []).map((item) => item.embedding);
  for (const v of vectors) {
    if (!Array.isArray(v) || v.length !== EMBEDDING_DIM) {
      throw new Error(`Expected ${EMBEDDING_DIM}-dim embedding, got ${v?.length ?? "none"}.`);
    }
  }
  return {
    vectors,
    promptTokens: data?.usage?.prompt_tokens ?? 0,
  };
}

export function toPgVectorLiteral(vec) {
  return `[${vec.map((n) => Number(n).toFixed(6)).join(",")}]`;
}
