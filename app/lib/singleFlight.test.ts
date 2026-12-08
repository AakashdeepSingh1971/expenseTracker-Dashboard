import { test } from "node:test";
import assert from "node:assert/strict";
import { singleFlight } from "./singleFlight.ts";

function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}

test("calls during a run schedule exactly one more run, so a change made mid-sync is still uploaded", async () => {
  const gates = [gate(), gate()];
  let runs = 0;
  const run = singleFlight(async () => {
    await gates[runs++].p;
  });
  const first = run();
  const second = run();
  const third = run();
  gates[0].open();
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  gates[1].open();
  await Promise.all([first, second, third]);
  assert.equal(runs, 2);
});

test("a call after a run finished starts a new run", async () => {
  let runs = 0;
  const run = singleFlight(async () => {
    runs++;
  });
  await run();
  await run();
  assert.equal(runs, 2);
});

test("a failing run doesn't block later runs", async () => {
  let runs = 0;
  const run = singleFlight(async () => {
    runs++;
    if (runs === 1) throw new Error("boom");
  });
  await run().catch(() => {});
  await run();
  assert.equal(runs, 2);
});
