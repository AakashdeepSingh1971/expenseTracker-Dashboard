import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateLedger, type LedgerData, type PersonalExpense } from "./books.ts";
import { mergeLedgers } from "./sync.ts";
import type { Sealed } from "./crypto.ts";
import { SEALED_MAX_CHARS, SEALED_WARN_CHARS, runSync, type SyncDeps } from "./syncRun.ts";

const e = (id: string, updatedAt = 1): PersonalExpense => ({ id, bookId: "personal", date: "2026-12-01", amount: 100, category: "Food", note: "", createdAt: 1, updatedAt });
const ledger = (ids: string[]): LedgerData => migrateLedger({ version: 4, expenses: ids.map((id) => e(id)) });
const ids = (d: LedgerData) => d.expenses.map((x) => x.id).sort();

/** Fake world: a server holding {sealed, rev}, a device ledger, JSON "encryption". */
function world(opts: { local?: LedgerData; remote?: LedgerData | null; rev?: number } = {}) {
  let local = opts.local ?? ledger([]);
  const server = { sealed: opts.remote ? ({ iv: "x", ct: JSON.stringify(opts.remote) } as Sealed) : null, rev: opts.rev ?? (opts.remote ? 1 : 0) };
  const pushes: { data: LedgerData; baseRev: number }[] = [];
  const deps: SyncDeps = {
    pull: async () => (server.sealed ? { sealed: server.sealed, rev: server.rev } : null),
    push: async (sealed, baseRev) => {
      pushes.push({ data: JSON.parse(sealed.ct), baseRev });
      if (baseRev !== server.rev) throw { status: 409, message: "Your ledger changed on another device", rev: server.rev };
      server.sealed = sealed;
      server.rev += 1;
      return { rev: server.rev };
    },
    decrypt: async (s) => JSON.parse(s.ct),
    encrypt: async (d) => ({ iv: "x", ct: JSON.stringify(d) }),
    getLocal: async () => local,
    keyIsCurrent: async () => true,
    mergeRemote: async (remote) => {
      const merged = mergeLedgers(local, remote);
      const changed = JSON.stringify(merged) !== JSON.stringify(local);
      local = merged;
      return changed;
    },
  };
  return { deps, server, pushes, setLocal: (d: LedgerData) => (local = d), getLocal: () => local };
}

test("first sync with no remote pushes the local ledger at baseRev 0", async () => {
  const w = world({ local: ledger(["a"]) });
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "synced", rev: 1, nearLimit: false });
  assert.equal(w.pushes.length, 1);
  assert.equal(w.pushes[0].baseRev, 0);
  assert.deepEqual(ids(w.pushes[0].data), ["a"]);
});

test("does not push when the merged ledger equals the remote", async () => {
  const w = world({ local: ledger(["a"]), remote: ledger(["a"]), rev: 4 });
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "synced", rev: 4, nearLimit: false });
  assert.equal(w.pushes.length, 0);
});

test("pulls remote entries into this device and pushes the union", async () => {
  const w = world({ local: ledger(["a"]), remote: ledger(["b"]), rev: 2 });
  const r = await runSync(w.deps);
  assert.equal(r.state, "synced");
  assert.deepEqual(ids(w.getLocal()), ["a", "b"]);
  assert.deepEqual(ids(w.pushes[0].data), ["a", "b"]);
  assert.equal(w.pushes[0].baseRev, 2);
});

test("retries after a 409 and succeeds", async () => {
  const w = world({ local: ledger(["a"]), remote: ledger(["b"]), rev: 2 });
  const push = w.deps.push;
  let first = true;
  w.deps.push = async (s, base) => {
    if (first) {
      first = false;
      w.server.rev = 3; // another device wrote in between
      throw { status: 409, message: "Your ledger changed on another device", rev: 3 };
    }
    return push(s, base);
  };
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "synced", rev: 4, nearLimit: false });
});

test("gives up after 3 conflicts", async () => {
  const w = world({ local: ledger(["a"]) });
  let calls = 0;
  w.deps.push = async () => {
    calls++;
    throw { status: 409, message: "Your ledger changed on another device", rev: 9 };
  };
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "paused", reason: "another device keeps changing your ledger" });
  assert.equal(calls, 4);
});

test("network error reports offline", async () => {
  const w = world({ local: ledger(["a"]) });
  w.deps.pull = async () => {
    throw { status: 0, message: "You're offline" };
  };
  assert.deepEqual(await runSync(w.deps), { state: "offline" });
});

test("429 pauses with the server message", async () => {
  const w = world({ local: ledger(["a"]) });
  w.deps.push = async () => {
    throw { status: 429, message: "Too many attempts. Try again in 12 minutes." };
  };
  assert.deepEqual(await runSync(w.deps), { state: "paused", reason: "Too many attempts. Try again in 12 minutes." });
});

test("decrypt failure pauses and does not push", async () => {
  const w = world({ local: ledger(["a"]), remote: ledger(["b"]) });
  w.deps.decrypt = async () => {
    throw new Error("OperationError");
  };
  const r = await runSync(w.deps);
  assert.equal(r.state, "paused");
  assert.equal(w.pushes.length, 0);
  assert.deepEqual(ids(w.getLocal()), ["a"]);
});

test("an entry added during the pull is included in the push", async () => {
  const w = world({ local: ledger(["a"]), remote: ledger(["b"]), rev: 1 });
  const merge = w.deps.mergeRemote;
  w.deps.mergeRemote = async (remote) => {
    w.setLocal(mergeLedgers(w.getLocal(), ledger(["typed-meanwhile"]))); // the person adds an entry mid-sync
    return merge(remote);
  };
  await runSync(w.deps);
  assert.deepEqual(ids(w.pushes[0].data), ["a", "b", "typed-meanwhile"]);
});

test("sealed blob over the warning size syncs with nearLimit true", async () => {
  const w = world({ local: ledger(["a"]) });
  w.deps.encrypt = async () => ({ iv: "x", ct: "c".repeat(SEALED_WARN_CHARS + 1) });
  w.deps.push = async () => ({ rev: 1 });
  assert.deepEqual(await runSync(w.deps), { state: "synced", rev: 1, nearLimit: true });
});

test("over the cap pauses without pushing", async () => {
  const w = world({ local: ledger(["a"]) });
  w.deps.encrypt = async () => ({ iv: "x", ct: "c".repeat(SEALED_MAX_CHARS + 1) });
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "paused", reason: "Your ledger is too big to sync. Export still works" });
  assert.equal(w.pushes.length, 0);
});

test("waits for the local ledger to load before pushing (no server copy yet)", async () => {
  const w = world({ local: ledger(["a"]) });
  w.deps.getLocal = () => new Promise((r) => setTimeout(() => r(ledger(["a"])), 5));
  await runSync(w.deps);
  assert.deepEqual(ids(w.pushes[0].data), ["a"]);
});

// ---------- encryption reset on another device ----------

test("a device with an out-of-date key never uploads, even when the server copy is gone", async () => {
  const w = world({ local: ledger(["a"]) });
  w.deps.keyIsCurrent = async () => false;
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "paused", reason: "This device has an old encryption key. Lock it and unlock it again to use your new key" });
  assert.equal(w.pushes.length, 0);
});

test("unreadable server copy + this device has the current key: offers to replace the synced copy", async () => {
  const w = world({ local: ledger(["a"]), remote: ledger(["b"]) });
  w.deps.decrypt = async () => {
    throw new Error("OperationError");
  };
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "paused", reason: "Your synced ledger was saved with an old key, so this device can't read it", canReplace: true });
  assert.equal(w.pushes.length, 0);
});

test("unreadable server copy + this device has an old key: tells it to unlock again, no replace", async () => {
  const w = world({ local: ledger(["a"]), remote: ledger(["b"]) });
  w.deps.decrypt = async () => {
    throw new Error("OperationError");
  };
  w.deps.keyIsCurrent = async () => false;
  const r = await runSync(w.deps);
  assert.deepEqual(r, { state: "paused", reason: "This device has an old encryption key. Lock it and unlock it again to use your new key" });
  assert.equal(w.pushes.length, 0);
});

test("a failed key check counts as offline, not as an upload", async () => {
  const w = world({ local: ledger(["a"]) });
  w.deps.keyIsCurrent = async () => {
    throw { status: 0, message: "You're offline" };
  };
  assert.deepEqual(await runSync(w.deps), { state: "offline" });
  assert.equal(w.pushes.length, 0);
});
