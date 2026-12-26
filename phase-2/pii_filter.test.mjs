import test from "node:test";
import assert from "node:assert/strict";
import { filterPii, isValidIsbn10 } from "./pii_filter.mjs";

test("isValidIsbn10 validates checksum", () => {
  assert.equal(isValidIsbn10("0062315005"), true); // The Alchemist
  assert.equal(isValidIsbn10("9876543211"), false); // Phone-like 10 digits (invalid checksum)
});

test("allows valid ISBN-10 inside reflection text", () => {
  const res = filterPii("I finished ISBN 0062315005 and loved it.");
  assert.equal(res.safe, true);
  assert.equal(res.sanitized, "I finished ISBN 0062315005 and loved it.");
});

test("blocks 10-digit Indian phone numbers", () => {
  const res = filterPii("Call me at 9876543211 to talk about books");
  assert.equal(res.safe, false);
  assert.deepEqual(res.found, ["phone"]);
  assert.equal(res.sanitized.includes("9876543211"), false);
});

test("blocks email, PAN, and Aadhaar", () => {
  const res = filterPii("Email a@b.com PAN ABCDE1234F Aadhaar 2345 6789 0123");
  assert.equal(res.safe, false);
  assert.deepEqual(res.found, ["email", "pan", "aadhaar"]);
  assert.equal(res.sanitized.includes("a@b.com"), false);
  assert.equal(res.sanitized.includes("ABCDE1234F"), false);
  assert.equal(res.sanitized.includes("2345 6789 0123"), false);
});
