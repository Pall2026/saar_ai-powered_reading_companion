/**
 * Auto-fill 40 English books (~8 each in light_fiction, thriller, short_stories,
 * self_growth, biography) in data/curated_books.csv using lookup_book.mjs
 * at 1 request/second. Never invents fields; leaves verified_by blank.
 */
import fs from "node:fs";
import path from "node:path";
import { parseCsv } from "./seed_curated_csv.mjs";
import { lookupSingleBook, sleep } from "./lookup_book.mjs";

const CSV_PATH = path.resolve("data/curated_books.csv");
const REPORT_PATH = path.resolve("phase-1/autofill_40_report.json");

const TARGET_GROUPS = {
  light_fiction: [
    "The Alchemist",
    "Days at the Morisaki Bookshop",
    "The Room on the Roof",
    "A Man Called Ove",
    "Before the Coffee Gets Cold",
    "The Old Man and the Sea",
    "Animal Farm",
    "Of Mice and Men",
  ],
  thriller: [
    "And Then There Were None",
    "Murder on the Orient Express",
    "The Murder of Roger Ackroyd",
    "The Silent Patient",
    "Gone Girl",
    "The Girl on the Train",
    "The Da Vinci Code",
    "The Hound of the Baskervilles",
  ],
  short_stories: [
    "The Little Prince",
    "Malgudi Days",
    "Interpreter of Maladies",
    "Men Without Women",
    "Wise and Otherwise",
    "Three Thousand Stitches",
    "Grandma's Bag of Stories",
    "The Adventures of Sherlock Holmes",
  ],
  self_growth: [
    "Atomic Habits",
    "The Psychology of Money",
    "Deep Work",
    "Digital Minimalism",
    "Ikigai",
    "Man's Search for Meaning",
    "Show Your Work!",
    "Steal Like an Artist",
  ],
  biography: [
    "Wings of Fire",
    "Tuesdays with Morrie",
    "When Breath Becomes Air",
    "Born a Crime",
    "Educated",
    "Shoe Dog",
    "Autobiography of a Yogi",
    "The Diary of a Young Girl",
  ],
};

function escapeCsv(val) {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function main() {
  const rows = parseCsv(fs.readFileSync(CSV_PATH, "utf8"));
  const targetMap = new Map();
  for (const [genre, titles] of Object.entries(TARGET_GROUPS)) {
    for (const t of titles) targetMap.set(t.toLowerCase(), genre);
  }

  const report = [];
  let reqCount = 0;

  for (const row of rows) {
    const groupGenre = targetMap.get(row.title.toLowerCase());
    if (!groupGenre) continue;

    if (reqCount > 0) await sleep(1050);
    reqCount++;

    console.log(`[${reqCount}/40] Looking up: ${row.title} — ${row.author}`);
    let result = null;
    try {
      result = await lookupSingleBook(row.title, row.author);
    } catch (err) {
      console.error(`  Error: ${err.message}`);
    }

    row.source = "openlibrary";
    row.verified_by = ""; // NEVER auto-verify
    row.source_url = result?.url ?? "";

    if (result?.page_count) row.page_count = String(result.page_count);
    else row.page_count = "";

    if (result?.summary) row.summary = result.summary;
    else row.summary = "";

    const missing = [];
    if (!result) missing.push("no_match");
    else {
      if (!row.page_count) missing.push("page_count");
      if (!row.summary) missing.push("summary");
      if (!row.source_url) missing.push("url");
    }

    report.push({
      title: row.title,
      author: row.author,
      genre: groupGenre,
      pages: row.page_count || "",
      summary: row.summary || "",
      url: row.source_url || "",
      missing,
      complete: missing.length === 0,
    });
  }

  const headers = ["title", "author", "language", "genres", "page_count", "summary", "source", "source_url", "verified_by"];
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsv(row[h] ?? "")).join(","));
  }
  fs.writeFileSync(CSV_PATH, lines.join("\n") + "\n", "utf8");
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");

  const completeCount = report.filter((r) => r.complete).length;
  console.log(`\nDone! Processed ${report.length} books. Complete (pages + summary + url): ${completeCount}/${report.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
