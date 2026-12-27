/**
 * Look up 5 verified books each for 9 newly requested genres (45 total).
 * Checks duplicates against existing CSVs and skips any match.
 * 1 req/sec, User-Agent, strict title+author match.
 * Writes to data/curated_extra_genres.csv with verified_by BLANK.
 */
import fs from "node:fs";
import path from "node:path";
import { lookupSingleBook, sleep } from "./lookup_book.mjs";

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const EXISTING_TITLES = new Set();
for (const file of ["data/curated_books.csv", "data/curated_expand_candidates.csv", "data/curated_missing_genres.csv"]) {
  if (!fs.existsSync(file)) continue;
  const lines = fs.readFileSync(file, "utf8").trim().split("\n").slice(1);
  for (const line of lines) {
    const title = line.startsWith('"')
      ? line.slice(1).split('",')[0]
      : line.split(",")[0];
    EXISTING_TITLES.add(norm(title));
  }
}

const RAW_CANDIDATES = [
  // romance (5)
  { title: "Pride and Prejudice", author: "Jane Austen", genre: "romance" },
  { title: "Me Before You", author: "Jojo Moyes", genre: "romance" },
  { title: "The Notebook", author: "Nicholas Sparks", genre: "romance" },
  { title: "Normal People", author: "Sally Rooney", genre: "romance" },
  { title: "Jane Eyre", author: "Charlotte Bronte", genre: "romance" },

  // dystopian (5)
  { title: "1984", author: "George Orwell", genre: "dystopian" },
  { title: "Brave New World", author: "Aldous Huxley", genre: "dystopian" },
  { title: "The Handmaid's Tale", author: "Margaret Atwood", genre: "dystopian" },
  { title: "The Hunger Games", author: "Suzanne Collins", genre: "dystopian" },
  { title: "The Giver", author: "Lois Lowry", genre: "dystopian" },

  // horror (5)
  { title: "Dracula", author: "Bram Stoker", genre: "horror" },
  { title: "Frankenstein", author: "Mary Shelley", genre: "horror" },
  { title: "The Shining", author: "Stephen King", genre: "horror" },
  { title: "Mexican Gothic", author: "Silvia Moreno-Garcia", genre: "horror" },
  { title: "Carrie", author: "Stephen King", genre: "horror" },

  // action_adventure (5)
  { title: "Treasure Island", author: "Robert Louis Stevenson", genre: "action_adventure" },
  { title: "The Count of Monte Cristo", author: "Alexandre Dumas", genre: "action_adventure" },
  { title: "Life of Pi", author: "Yann Martel", genre: "action_adventure" },
  { title: "Into the Wild", author: "Jon Krakauer", genre: "action_adventure" },
  { title: "The Three Musketeers", author: "Alexandre Dumas", genre: "action_adventure" },

  // magical_realism (5)
  { title: "One Hundred Years of Solitude", author: "Gabriel Garcia Marquez", genre: "magical_realism" },
  { title: "Kafka on the Shore", author: "Haruki Murakami", genre: "magical_realism" },
  { title: "The House of the Spirits", author: "Isabel Allende", genre: "magical_realism" },
  { title: "The Night Circus", author: "Erin Morgenstern", genre: "magical_realism" },
  { title: "Beloved", author: "Toni Morrison", genre: "magical_realism" },

  // literary_fiction (5)
  { title: "To Kill a Mockingbird", author: "Harper Lee", genre: "literary_fiction" },
  { title: "The Great Gatsby", author: "F. Scott Fitzgerald", genre: "literary_fiction" },
  { title: "The Catcher in the Rye", author: "J. D. Salinger", genre: "literary_fiction" },
  { title: "Norwegian Wood", author: "Haruki Murakami", genre: "literary_fiction" },
  { title: "Little Women", author: "Louisa May Alcott", genre: "literary_fiction" },

  // food_travel_arts (5)
  { title: "Eat, Pray, Love", author: "Elizabeth Gilbert", genre: "food_travel_arts" },
  { title: "Salt, Fat, Acid, Heat", author: "Samin Nosrat", genre: "food_travel_arts" },
  { title: "A Walk in the Woods", author: "Bill Bryson", genre: "food_travel_arts" },
  { title: "In Patagonia", author: "Bruce Chatwin", genre: "food_travel_arts" },
  { title: "Big Magic", author: "Elizabeth Gilbert", genre: "food_travel_arts" },

  // poetry_drama (5)
  { title: "Gitanjali", author: "Rabindranath Tagore", genre: "poetry_drama" },
  { title: "Milk and Honey", author: "Rupi Kaur", genre: "poetry_drama" },
  { title: "Romeo and Juliet", author: "William Shakespeare", genre: "poetry_drama" },
  { title: "Hamlet", author: "William Shakespeare", genre: "poetry_drama" },
  { title: "A Doll's House", author: "Henrik Ibsen", genre: "poetry_drama" },

  // graphic_novels_manga (5)
  { title: "Persepolis", author: "Marjane Satrapi", genre: "graphic_novels_manga" },
  { title: "Maus", author: "Art Spiegelman", genre: "graphic_novels_manga" },
  { title: "Watchmen", author: "Alan Moore", genre: "graphic_novels_manga" },
  { title: "V for Vendetta", author: "Alan Moore", genre: "graphic_novels_manga" },
  { title: "Understanding Comics", author: "Scott McCloud", genre: "graphic_novels_manga" },
];

const seen = new Set();
const CANDIDATES = RAW_CANDIDATES.filter((c) => {
  const k = norm(c.title);
  if (EXISTING_TITLES.has(k) || seen.has(k)) {
    console.log("SKIP DUPLICATE:", c.title);
    return false;
  }
  seen.add(k);
  return true;
});

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const outPath = path.join(process.cwd(), "data", "curated_extra_genres.csv");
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
console.log(`\nDONE: ${rows.length} rows written to data/curated_extra_genres.csv (${complete} complete, ${rows.length - complete} missing fields).`);
