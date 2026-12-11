import { test } from "node:test";
import assert from "node:assert/strict";
import { barCompact } from "./barCompact.ts";

test("compacts when scrolling down past the threshold", () => {
  assert.equal(barCompact(100, 120, false), true);
});

test("expands when scrolling up past the threshold", () => {
  assert.equal(barCompact(300, 280, true), false);
});

test("keeps its state for small jitters", () => {
  assert.equal(barCompact(100, 104, true), true);
  assert.equal(barCompact(100, 96, false), false);
});

test("always expands near the top, including iOS overscroll", () => {
  assert.equal(barCompact(10, 20, true), false);
  assert.equal(barCompact(0, -40, true), false);
});
