import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");

// Shortening a looping animation without stopping the loop makes it flicker, the opposite of less motion.
test("reduced motion plays each animation once instead of looping it very fast", () => {
  const rule = css.match(/@media \(prefers-reduced-motion:\s*reduce\)\s*\{\s*\*[^{]*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(rule, /animation-duration/);
  assert.match(rule, /animation-iteration-count:\s*1\s*!important/);
});
