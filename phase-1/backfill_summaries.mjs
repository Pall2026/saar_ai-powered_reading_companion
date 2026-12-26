/**
 * Step 1: Backfill missing summaries in phase-1/books_catalog.json via Open Library Search API.
 * Usage: node phase-1/backfill_summaries.mjs
 */
import fs from "node:fs";
import path from "node:path";

const CATALOG_PATH = path.resolve("phase-1/books_catalog.json");
const MAX_TO_ENRICH = 50; // Run in small batches to be polite to Open Library

async function lookupSummary(title, author) {
  const q = encodeURIComponent(`${title} ${author}`);
  const url = `https://openlibrary.org/search.json?q=${q}&limit=1&fields=first_sentence,subject`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  const doc = data.docs?.[0];
  if (!doc) return null;
  if (Array.isArray(doc.first_sentence) && doc.first_sentence[0]) return doc.first_sentence[0];
  if (typeof doc.first_sentence === "string" && doc.first_sentence.trim()) return doc.first_sentence.trim();
  if (Array.isArray(doc.subject) && doc.subject.length > 0) {
    return `Themes: ${doc.subject.slice(0, 5).join(", ")}.`;
  }
  return null;
}

async function main() {
  const books = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
  let updated = 0;
  let checked = 0;

  for (const book of books) {
    if (book.summary || checked >= MAX_TO_ENRICH) continue;
    checked++;
    const summary = await lookupSummary(book.title, book.author);
    if (summary) {
      book.summary = summary;
      updated++;
    }
  }

  fs.writeFileSync(CATALOG_PATH, JSON.stringify(books, null, 2), "utf8");
  console.log(`Checked ${checked} books, backfilled ${updated} summaries.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
