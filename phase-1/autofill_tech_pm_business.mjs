/**
 * Look up 15 famous Business / Startup / Product Management / Analytics / Big Tech books
 * from Open Library (1 req/sec, User-Agent, strict title+author match).
 * Writes to data/curated_tech_pm_business.csv with verified_by BLANK.
 */
import fs from "node:fs";
import path from "node:path";
import { lookupSingleBook, sleep } from "./lookup_book.mjs";

const CANDIDATES = [
  { title: "Inspired", author: "Marty Cagan", genre: "business" },
  { title: "Empowered", author: "Marty Cagan", genre: "business" },
  { title: "Continuous Discovery Habits", author: "Teresa Torres", genre: "business" },
  { title: "The Lean Product Playbook", author: "Dan Olsen", genre: "business" },
  { title: "Escaping the Build Trap", author: "Melissa Perri", genre: "business" },
  { title: "Lean Analytics", author: "Alistair Croll", genre: "business" },
  { title: "Storytelling with Data", author: "Cole Nussbaumer Knaflic", genre: "business" },
  { title: "Naked Statistics", author: "Charles Wheelan", genre: "history_science" },
  { title: "Competing Against Luck", author: "Clayton M. Christensen", genre: "business" },
  { title: "Designing Data-Intensive Applications", author: "Martin Kleppmann", genre: "business" },
  { title: "Clean Code", author: "Robert C. Martin", genre: "business" },
  { title: "The Phoenix Project", author: "Gene Kim", genre: "business" },
  { title: "Working Backwards", author: "Colin Bryar", genre: "business" },
  { title: "No Rules Rules", author: "Reed Hastings", genre: "business" },
  { title: "The Innovator's Dilemma", author: "Clayton M. Christensen", genre: "business" },
];

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const outPath = path.join(process.cwd(), "data", "curated_tech_pm_business.csv");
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
console.log(`\nDONE: ${rows.length} rows written to data/curated_tech_pm_business.csv (${complete} complete, ${rows.length - complete} missing fields).`);
