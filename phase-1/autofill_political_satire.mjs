/**
 * Look up 6 political satire / power-politics books (House of Cards vibe).
 * Writes to data/curated_political_satire.csv with verified_by BLANK.
 */
import fs from "node:fs";
import path from "node:path";
import { lookupSingleBook, sleep } from "./lookup_book.mjs";

const CANDIDATES = [
  { title: "House of Cards", author: "Michael Dobbs", genre: "political_satire" },
  { title: "All the King's Men", author: "Robert Penn Warren", genre: "political_satire" },
  { title: "Yes Minister", author: "Jonathan Lynn", genre: "political_satire" },
  { title: "The Prince", author: "Niccolo Machiavelli", genre: "political_satire" },
  { title: "Thank You for Smoking", author: "Christopher Buckley", genre: "political_satire" },
  { title: "The Art of War", author: "Sun Tzu", genre: "political_satire" },
];

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const outPath = path.join(process.cwd(), "data", "curated_political_satire.csv");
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
  console.log(`[${i + 1}/${CANDIDATES.length}] ${isComplete ? "COMPLETE" : "MISSING "} | ${c.title} | pages=${pageCount || "-"} | summary=${summary ? "yes" : "no"}`);
  await sleep(1050);
}

fs.writeFileSync(outPath, [header, ...rows].join("\n") + "\n", "utf8");
console.log(`\nDONE: ${rows.length} rows (${complete} complete).`);
