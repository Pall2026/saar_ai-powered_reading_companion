import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCoverUrl,
  filterUserShelf,
  hashPassword,
  isAdultConfirmed,
  isRateLimited,
  isValidPassword,
  isValidShelfStatus,
  isValidUsername,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from "../phase-2/lib/auth.mjs";

const TEST_SECRET = "test-session-secret-32-chars-minimum-value";

test("password hashing uses scrypt and verifies correctly", () => {
  const hash = hashPassword("reader-secret-123");
  assert.notEqual(hash, "reader-secret-123");
  assert.equal(verifyPassword("reader-secret-123", hash), true);
  assert.equal(verifyPassword("wrong-password", hash), false);
});

test("username and password validation reject email/phone-like junk", () => {
  assert.equal(isValidUsername("quiet_reader"), true);
  assert.equal(isValidUsername("a@b.com"), false); // No emails allowed
  assert.equal(isValidUsername("ab"), false);
  assert.equal(isValidPassword("12345"), false);
  assert.equal(isValidPassword("123456"), true);
});

test("session token signs, verifies, and rejects tampering", () => {
  const token = signSessionToken({ userId: "u1", username: "quiet" }, TEST_SECRET);
  const decoded = verifySessionToken(token, TEST_SECRET);
  assert.equal(decoded.userId, "u1");
  assert.equal(decoded.username, "quiet");
  assert.equal(verifySessionToken(token + "x", TEST_SECRET), null);
  assert.throws(() => signSessionToken({ userId: "u1" }, ""), /SESSION_SECRET/);
});

test("login rate limiter blocks after 5 failed attempts", () => {
  assert.equal(isRateLimited(4), false);
  assert.equal(isRateLimited(5), true);
  assert.equal(isRateLimited(9), true);
});

test("users only see their own shelf rows", () => {
  const rows = [
    { user_id: "user-a", book_id: "b1", status: "reading" },
    { user_id: "user-b", book_id: "b2", status: "reading" },
    { user_id: "user-a", book_id: "b3", status: "paused" },
  ];
  assert.deepEqual(filterUserShelf(rows, "user-a").map((r) => r.book_id), ["b1", "b3"]);
  assert.deepEqual(filterUserShelf(rows, "user-b").map((r) => r.book_id), ["b2"]);
  assert.deepEqual(filterUserShelf(rows, null), []);
});

test("shelf status accepts want_to_read alongside reading, paused, completed, abandoned", () => {
  assert.equal(isValidShelfStatus("want_to_read"), true);
  assert.equal(isValidShelfStatus("reading"), true);
  assert.equal(isValidShelfStatus("paused"), true);
  assert.equal(isValidShelfStatus("completed"), true);
  assert.equal(isValidShelfStatus("abandoned"), true);
  assert.equal(isValidShelfStatus("unknown_status"), false);
});

test("signup requires explicit 18+ confirmation on the server", () => {
  assert.equal(isAdultConfirmed(true), true);
  assert.equal(isAdultConfirmed(false), false);
  assert.equal(isAdultConfirmed("true"), false);
  assert.equal(isAdultConfirmed(undefined), false);
});

test("buildCoverUrl builds Open Library cover URL or returns null for fallback", () => {
  assert.equal(
    buildCoverUrl(8231856),
    "https://covers.openlibrary.org/b/id/8231856-M.jpg?default=false"
  );
  assert.equal(buildCoverUrl(null), null);
  assert.equal(buildCoverUrl(0), null);
});
