/**
 * Phase B1.1: Single-book Open Library lookup helper (NO bulk API harvesting).
 * Always sends a descriptive User-Agent header per Open Library guidelines.
 * Matches BOTH title and author strictly. Returns real Open Library data only.
 */
import { pathToFileURL } from "node:url";

const DEFAULT_USER_AGENT =
  process.env.OPEN_LIBRARY_USER_AGENT ||
  "SaarReadingCompanion/0.1 (single-book-verification; contact: team@saar.local)";

function normalize(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titlesMatch(expected, actual) {
  const e = normalize(expected);
  const a = normalize(actual);
  if (!e || !a) return false;
  return a === e || a.startsWith(e) || e.startsWith(a);
}

function authorsMatch(expected, authorNames = []) {
  const expectedTokens = normalize(expected).split(" ").filter((t) => t.length >= 3);
  if (expectedTokens.length === 0) return false;
  const surname = expectedTokens[expectedTokens.length - 1];
  return authorNames.some((name) => {
    const n = normalize(name);
    return n.includes(surname) && expectedTokens.some((tok) => n.includes(tok));
  });
}

function cleanDescription(raw) {
  if (!raw) return "";
  const text = typeof raw === "string" ? raw : raw.value ?? "";
  return text
    .replace(/\r?\n/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/--.*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}

export async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function lookupSingleBook(title, author = "", { userAgent = DEFAULT_USER_AGENT } = {}) {
  const q = `title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`;
  const url = `https://openlibrary.org/search.json?${q}&limit=5&fields=key,title,author_name,number_of_pages_median,first_sentence,language`;

  const res = await fetch(url, { headers: { "User-Agent": userAgent } });
  if (!res.ok) throw new Error(`Open Library lookup failed: HTTP ${res.status}`);

  const data = await res.json();
  const docs = data.docs ?? [];
  const match = docs.find((d) => titlesMatch(title, d.title) && authorsMatch(author, d.author_name ?? []));
  if (!match) return null;

  const workUrl = match.key ? `https://openlibrary.org${match.key}` : "";
  let summary = "";

  if (Array.isArray(match.first_sentence) && match.first_sentence[0]) {
    summary = cleanDescription(match.first_sentence[0]);
  } else if (typeof match.first_sentence === "string" && match.first_sentence.trim()) {
    summary = cleanDescription(match.first_sentence);
  }

  // If search didn't include a summary, fetch the Works JSON record once (respecting 1 req/sec)
  if (!summary && match.key) {
    await sleep(1050);
    const workRes = await fetch(`https://openlibrary.org${match.key}.json`, {
      headers: { "User-Agent": userAgent },
    });
    if (workRes.ok) {
      const work = await workRes.json();
      summary = cleanDescription(work.description);
    }
  }

  return {
    title: match.title ?? null,
    author: match.author_name?.[0] ?? null,
    page_count: Number.isInteger(match.number_of_pages_median) && match.number_of_pages_median > 0
      ? match.number_of_pages_median
      : null,
    summary: summary || "",
    url: workUrl,
    source: "openlibrary",
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , title, author] = process.argv;
  lookupSingleBook(title, author)
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
