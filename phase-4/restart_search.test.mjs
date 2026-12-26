import test from "node:test";
import assert from "node:assert/strict";
import { isDisplayableAuthor, mapSearchMatches } from "../phase-2/lib/search_matches.mjs";

test("mapSearchMatches returns up to 3 clean matches and hides unknown authors", () => {
  const docs = [
    { title: "The Alchemist", author_name: ["Paulo Coelho"], cover_i: 12345, number_of_pages_median: 197 },
    { title: "Unknown Book", author_name: ["Unknown author"], cover_i: null },
    { title: "Book Three", author_name: ["Author C"], cover_i: 99 },
    { title: "Book Four (should be sliced)", author_name: ["Author D"] },
  ];
  const matches = mapSearchMatches(docs);
  assert.equal(matches.length, 3);
  assert.equal(matches[0].title, "The Alchemist");
  assert.equal(matches[0].author, "Paulo Coelho");
  assert.equal(matches[0].coverUrl, "https://covers.openlibrary.org/b/id/12345-M.jpg?default=false");
  assert.equal(matches[1].author, "");
  assert.equal(matches[1].coverUrl, null);
});

test("isDisplayableAuthor hides empty, Unknown, and Unknown author", () => {
  assert.equal(isDisplayableAuthor(""), false);
  assert.equal(isDisplayableAuthor("Unknown"), false);
  assert.equal(isDisplayableAuthor("Unknown author"), false);
  assert.equal(isDisplayableAuthor("Ruskin Bond"), true);
});
