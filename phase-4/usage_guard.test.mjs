import test from "node:test";
import assert from "node:assert/strict";
import { canCallAi, DEFAULT_DAILY_USER_TOKEN_CAP } from "../phase-3/usage_guard.mjs";

test("allows AI calls below daily token cap", () => {
  assert.equal(canCallAi(0), true);
  assert.equal(canCallAi(DEFAULT_DAILY_USER_TOKEN_CAP - 1), true);
});

test("blocks AI calls at or above daily token cap", () => {
  assert.equal(canCallAi(DEFAULT_DAILY_USER_TOKEN_CAP), false);
  assert.equal(canCallAi(DEFAULT_DAILY_USER_TOKEN_CAP + 500), false);
});
