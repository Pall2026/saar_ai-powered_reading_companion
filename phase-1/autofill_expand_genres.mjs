/**
 * Look up 10 new English candidates per genre (60 total) from Open Library.
 * - 1 request/sec, strict title + author match, User-Agent header.
 * - Never invents page counts or summaries; leaves blank if missing.
 * - Writes to data/curated_expand_candidates.csv with verified_by BLANK.
 * - Does NOT seed dev-b1.
 */
import fs from "node:fs";
import path from "node:path";
import { lookupSingleBook, sleep } from "./lookup_book.mjs";

const CANDIDATES = [
  // light_fiction (10)
  { title: "The Little Prince", author: "Antoine de Saint-Exupery", genre: "light_fiction" },
  { title: "The Curious Incident of the Dog in the Night-Time", author: "Mark Haddon", genre: "light_fiction" },
  { title: "The Midnight Library", author: "Matt Haig", genre: "light_fiction" },
  { title: "The House in the Cerulean Sea", author: "TJ Klune", genre: "light_fiction" },
  { title: "Eleanor Oliphant Is Completely Fine", author: "Gail Honeyman", genre: "light_fiction" },
  { title: "Convenience Store Woman", author: "Sayaka Murata", genre: "light_fiction" },
  { title: "Sweet Bean Paste", author: "Durian Sukegawa", genre: "light_fiction" },
  { title: "Anxious People", author: "Fredrik Backman", genre: "light_fiction" },
  { title: "The Rosie Project", author: "Graeme Simsion", genre: "light_fiction" },
  { title: "Swami and Friends", author: "R. K. Narayan", genre: "light_fiction" },

  // thriller (10)
  { title: "The Thursday Murder Club", author: "Richard Osman", genre: "thriller" },
  { title: "A Study in Scarlet", author: "Arthur Conan Doyle", genre: "thriller" },
  { title: "The Sign of the Four", author: "Arthur Conan Doyle", genre: "thriller" },
  { title: "Death on the Nile", author: "Agatha Christie", genre: "thriller" },
  { title: "The ABC Murders", author: "Agatha Christie", genre: "thriller" },
  { title: "Angels & Demons", author: "Dan Brown", genre: "thriller" },
  { title: "Sharp Objects", author: "Gillian Flynn", genre: "thriller" },
  { title: "Before I Go to Sleep", author: "S. J. Watson", genre: "thriller" },
  { title: "The Woman in the Window", author: "A. J. Finn", genre: "thriller" },
  { title: "The Guest List", author: "Lucy Foley", genre: "thriller" },

  // short_stories (10)
  { title: "Unaccustomed Earth", author: "Jhumpa Lahiri", genre: "short_stories" },
  { title: "The Blue Umbrella", author: "Ruskin Bond", genre: "short_stories" },
  { title: "Stories of Your Life and Others", author: "Ted Chiang", genre: "short_stories" },
  { title: "Dubliners", author: "James Joyce", genre: "short_stories" },
  { title: "Men Without Women", author: "Haruki Murakami", genre: "short_stories" },
  { title: "Tenth of December", author: "George Saunders", genre: "short_stories" },
  { title: "The Thing Around Your Neck", author: "Chimamanda Ngozi Adichie", genre: "short_stories" },
  { title: "Exhalation", author: "Ted Chiang", genre: "short_stories" },
  { title: "A Good Man Is Hard to Find", author: "Flannery O'Connor", genre: "short_stories" },
  { title: "The Night Train at Deoli", author: "Ruskin Bond", genre: "short_stories" },

  // self_growth (10)
  { title: "The Psychology of Money", author: "Morgan Housel", genre: "self_growth" },
  { title: "Make Your Bed", author: "William H. McRaven", genre: "self_growth" },
  { title: "The Subtle Art of Not Giving a F*ck", author: "Mark Manson", genre: "self_growth" },
  { title: "Essentalism", author: "Greg McKeown", genre: "self_growth" },
  { title: "Essentialism", author: "Greg McKeown", genre: "self_growth" },
  { title: "The Four Agreements", author: "Don Miguel Ruiz", genre: "self_growth" },
  { title: "Who Moved My Cheese?", author: "Spencer Johnson", genre: "self_growth" },
  { title: "Grit", author: "Angela Duckworth", genre: "self_growth" },
  { title: "Mindset", author: "Carol S. Dweck", genre: "self_growth" },
  { title: "The Courage to Be Disliked", author: "Ichiro Kishimi", genre: "self_growth" },
  { title: "Four Thousand Weeks", author: "Oliver Burkeman", genre: "self_growth" },

  // biography (10)
  { title: "The Story of My Experiments with Truth", author: "Mahatma Gandhi", genre: "biography" },
  { title: "Long Walk to Freedom", author: "Nelson Mandela", genre: "biography" },
  { title: "I Am Malala", author: "Malala Yousafzai", genre: "biography" },
  { title: "Steve Jobs", author: "Walter Isaacson", genre: "biography" },
  { title: "Becoming", author: "Michelle Obama", genre: "biography" },
  { title: "Open", author: "Andre Agassi", genre: "biography" },
  { title: "Can't Hurt Me", author: "David Goggins", genre: "biography" },
  { title: "Into Thin Air", author: "Jon Krakauer", genre: "biography" },
  { title: "The Glass Castle", author: "Jeannette Walls", genre: "biography" },
  { title: "Surely You're Joking, Mr. Feynman!", author: "Richard P. Feynman", genre: "biography" },

  // business (10)
  { title: "Rework", author: "Jason Fried", genre: "business" },
  { title: "The Mom Test", author: "Rob Fitzpatrick", genre: "business" },
  { title: "The $100 Startup", author: "Chris Guillebeau", genre: "business" },
  { title: "The Hard Thing About Hard Things", author: "Ben Horowitz", genre: "business" },
  { title: "Creativity, Inc.", author: "Ed Catmull", genre: "business" },
  { title: "Zero to One", author: "Peter Thiel", genre: "business" },
  { title: "The Lean Startup", author: "Eric Ries", genre: "business" },
  { title: "Good to Great", author: "Jim Collins", genre: "business" },
  { title: "Start with Why", author: "Simon Sinek", genre: "business" },
  { title: "Remote", author: "Jason Fried", genre: "business" },
].filter((c) => c.title !== "Essentalism");

function csvEscape(v) {
  const s = String(v ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const outPath = path.join(process.cwd(), "data", "curated_expand_candidates.csv");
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
    "", // verified_by intentionally BLANK
  ].join(","));
  console.log(`[${i + 1}/${CANDIDATES.length}] ${isComplete ? "COMPLETE" : "MISSING "} | ${c.genre} | ${c.title} | pages=${pageCount || "-"} | summary=${summary ? "yes" : "no"}`);
  await sleep(1050);
}

fs.writeFileSync(outPath, [header, ...rows].join("\n") + "\n", "utf8");
console.log(`\nDONE: ${rows.length} rows written to data/curated_expand_candidates.csv (${complete} complete, ${rows.length - complete} missing fields).`);
