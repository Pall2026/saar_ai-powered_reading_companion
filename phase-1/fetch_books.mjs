/**
 * Phase 1: Fetch up to 500 public book records from Open Library API.
 * Usage: node scripts/fetch_books.mjs
 * Output: data/books_catalog.json
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const OUTPUT_PATH = path.resolve("data/books_catalog.json");
const TARGET_COUNT = 500;

const QUERIES = [
  { q: "short fiction", lang: "en", limit: 100 },
  { q: "habits productivity self help", lang: "en", limit: 100 },
  { q: "classic literature india", lang: "en", limit: 100 },
  { q: "hindi fiction", lang: "hi", limit: 100 },
  { q: "hindi literature stories", lang: "hi", limit: 100 },
];

export function isValidIsbn10(raw) {
  if (!raw || !/^[0-9]{9}[0-9Xx]$/.test(raw)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = raw[i].toUpperCase();
    const val = i === 9 && ch === "X" ? 10 : Number(ch);
    sum += val * (10 - i);
  }
  return sum % 11 === 0;
}

async function fetchQuery({ q, lang, limit }) {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${limit}&fields=title,author_name,number_of_pages_median,isbn,first_sentence`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open Library error ${res.status} for "${q}"`);
  const data = await res.json();
  return (data.docs ?? []).map((doc) => {
    const validIsbn10 = (doc.isbn ?? []).find(isValidIsbn10) ?? null;
    const summary = Array.isArray(doc.first_sentence)
      ? doc.first_sentence[0]
      : doc.first_sentence ?? null;
    return {
      title: doc.title?.trim() ?? "",
      author: doc.author_name?.[0]?.trim() ?? "Unknown",
      language: lang,
      page_count: doc.number_of_pages_median ?? null,
      isbn10: validIsbn10,
      format: "physical",
      summary,
    };
  });
}

async function main() {
  const seen = new Set();
  const books = [];

  for (const query of QUERIES) {
    console.log(`Fetching "${query.q}" (${query.lang})...`);
    const items = await fetchQuery(query);
    for (const book of items) {
      if (!book.title || books.length >= TARGET_COUNT) continue;
      const key = `${book.title.toLowerCase()}::${book.author.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      books.push(book);
    }
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(books, null, 2), "utf8");
  console.log(`Saved ${books.length} unique books to ${OUTPUT_PATH}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

