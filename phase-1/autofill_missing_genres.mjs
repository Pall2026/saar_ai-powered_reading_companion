/**
 * Look up 40 new English books across 4 previously missing genres (10 each):
 * - mythology_epic
 * - historical_fiction
 * - fantasy_scifi
 * - history_science
 *
 * Uses single-book Open Library lookups (1 req/sec, User-Agent, strict title+author match).
 * Writes to data/curated_missing_genres.csv with verified_by BLANK.
 * Does NOT seed dev-b1 yet.
 */
import fs from "node:fs";
import path from "node:path";
import { lookupSingleBook, sleep } from "./lookup_book.mjs";

const CANDIDATES = [
  // mythology_epic (10)
  { title: "The Immortals of Meluha", author: "Amish Tripathi", genre: "mythology_epic" },
  { title: "The Palace of Illusions", author: "Chitra Banerjee Divakaruni", genre: "mythology_epic" },
  { title: "The Forest of Enchantments", author: "Chitra Banerjee Divakaruni", genre: "mythology_epic" },
  { title: "Chanakya's Chant", author: "Ashwin Sanghi", genre: "mythology_epic" },
  { title: "The Song of Achilles", author: "Madeline Miller", genre: "mythology_epic" },
  { title: "Circe", author: "Madeline Miller", genre: "mythology_epic" },
  { title: "Jaya", author: "Devdutt Pattanaik", genre: "mythology_epic" },
  { title: "The Secret of the Nagas", author: "Amish Tripathi", genre: "mythology_epic" },
  { title: "Ram", author: "Amish Tripathi", genre: "mythology_epic" },
  { title: "Mythos", author: "Stephen Fry", genre: "mythology_epic" },

  // historical_fiction (10)
  { title: "The Book Thief", author: "Markus Zusak", genre: "historical_fiction" },
  { title: "All the Light We Cannot See", author: "Anthony Doerr", genre: "historical_fiction" },
  { title: "The Kite Runner", author: "Khaled Hosseini", genre: "historical_fiction" },
  { title: "A Thousand Splendid Suns", author: "Khaled Hosseini", genre: "historical_fiction" },
  { title: "The Nightingale", author: "Kristin Hannah", genre: "historical_fiction" },
  { title: "The White Tiger", author: "Aravind Adiga", genre: "historical_fiction" },
  { title: "A Fine Balance", author: "Rohinton Mistry", genre: "historical_fiction" },
  { title: "Pachinko", author: "Min Jin Lee", genre: "historical_fiction" },
  { title: "The Shadow of the Wind", author: "Carlos Ruiz Zafon", genre: "historical_fiction" },
  { title: "The God of Small Things", author: "Arundhati Roy", genre: "historical_fiction" },

  // fantasy_scifi (10)
  { title: "The Hobbit", author: "J. R. R. Tolkien", genre: "fantasy_scifi" },
  { title: "Harry Potter and the Philosopher's Stone", author: "J. K. Rowling", genre: "fantasy_scifi" },
  { title: "Project Hail Mary", author: "Andy Weir", genre: "fantasy_scifi" },
  { title: "The Martian", author: "Andy Weir", genre: "fantasy_scifi" },
  { title: "Dune", author: "Frank Herbert", genre: "fantasy_scifi" },
  { title: "The Final Empire", author: "Brandon Sanderson", genre: "fantasy_scifi" },
  { title: "The Name of the Wind", author: "Patrick Rothfuss", genre: "fantasy_scifi" },
  { title: "Ender's Game", author: "Orson Scott Card", genre: "fantasy_scifi" },
  { title: "Ready Player One", author: "Ernest Cline", genre: "fantasy_scifi" },
  { title: "Fahrenheit 451", author: "Ray Bradbury", genre: "fantasy_scifi" },

  // history_science (10)
  { title: "Sapiens", author: "Yuval Noah Harari", genre: "history_science" },
  { title: "A Brief History of Time", author: "Stephen Hawking", genre: "history_science" },
  { title: "Guns, Germs, and Steel", author: "Jared Diamond", genre: "history_science" },
  { title: "The Gene", author: "Siddhartha Mukherjee", genre: "history_science" },
  { title: "Brief Answers to the Big Questions", author: "Stephen Hawking", genre: "history_science" },
  { title: "Cosmos", author: "Carl Sagan", genre: "history_science" },
  { title: "India After Gandhi", author: "Ramachandra Guha", genre: "history_science" },
  { title: "The Discovery of India", author: "Jawaharlal Nehru", genre: "history_science" },
  { title: "Thinking, Fast and Slow", author: "Daniel Kahneman", genre: "history_science" },
  { title: "The Selfish Gene", author: "Richard Dawkins", genre: "history_science" },
];

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const outPath = path.join(process.cwd(), "data", "curated_missing_genres.csv");
const header = "title,author,language,genres,page_count,summary,source,source_url,verified_by";
const rows = [];
let complete = 0;

for (let i = 0; i < CANDIDATES.length; i++) {
  const c = CANDIDATES[i];
  let result = null;
  try {
    result = await lookupSingleBook(c.title, c.author);
  } catch (err) {
    console.warn(`[${i + 1}/${CANDIDATES.length}] ERR ${c.title}: ${err.message}`);
  }
  const pageCount = result?.page_count ?? "";
  const summary = result?.summary ?? "";
  const url = result?.url ?? "";
  const isComplete = Boolean(pageCount && summary && url);
  if (isComplete) complete++;
  rows.push([
    csvEscape(c.title),
    csvEscape(c.author),
    "en",
    c.genre,
    pageCount,
    csvEscape(summary),
    result ? "openlibrary" : "",
    csvEscape(url),
    "",
  ].join(","));
  console.log(`[${i + 1}/${CANDIDATES.length}] ${isComplete ? "COMPLETE" : "MISSING "} | ${c.genre} | ${c.title} | pages=${pageCount || "-"} | summary=${summary ? "yes" : "no"}`);
  await sleep(1050);
}

fs.writeFileSync(outPath, [header, ...rows].join("\n") + "\n", "utf8");
console.log(`\nDONE: ${rows.length} rows written to data/curated_missing_genres.csv (${complete} complete, ${rows.length - complete} missing fields).`);
