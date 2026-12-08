# Ledger Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The personal ledger stays the same on every signed-in, unlocked device that has Sync on, with the server still holding only ciphertext.

**Architecture:** Each device keeps its ledger in IndexedDB as today. Sync pulls the one encrypted blob, decrypts it on the device, merges it with the local ledger using a pure `mergeLedgers` function (newest entry wins, tombstones carry deletes), then pushes the result. The server accepts a push only if the caller's `baseRev` matches the stored `rev` (compare-and-swap), so a stale device has to merge first.

**Tech Stack:** Next.js 16 route handlers, Mongoose, zod 4, WebCrypto (`encryptJSON`/`decryptJSON` in `app/lib/crypto.ts`), IndexedDB (`app/lib/client/idb.ts`), `node --test --experimental-strip-types`.

**Spec:** `docs/superpowers/specs/2026-12-08-ledger-sync-design.md` (approved 2026-12-08). Read it before starting.

## Global Constraints

- Server sees ciphertext only. No change to how keys are made, wrapped or recovered. Tombstones live inside the encrypted blob.
- Branch `feat/ledger-sync`, created from `feat/local-first-rebuild` (the current working branch, ahead of `main`).
- **Commits:** only when Aakashdeep has said to commit on this branch; otherwise stage the files and list the suggested message. Conventional Commits. **No `Co-Authored-By` or any AI attribution** (his rule overrides any harness default).
- Files under `app/lib/` that tests import (`books.ts`, `sync.ts`, `syncRun.ts`) use relative imports with the `.ts` suffix, never `@/`, because `node --test --experimental-strip-types` has no path aliases.
- Tests: `node:test` + `node:assert/strict`, beside the file as `*.test.ts`. One file: `node --test --experimental-strip-types app/lib/<name>.test.ts`. All: `npm test`.
- Numbers from the spec: tombstone retention **180 days**; debounce **3 s** after a local change; periodic sync **every 5 min** while open; **3** retries on 409; warn when sealed `ct` is over **3,500,000** chars; `backupSchema` cap stays **4,000,000**; rate limit **120 backup writes per user per hour**, key `backup:${userId}`.
- UI copy (exact): status lines "Synced just now" · "Syncing…" · "Offline, will sync when you're back online" · "Locked, unlock to sync" · "Sync paused: <reason>, retrying"; size warning "Your ledger is close to the sync limit"; first-enable "N entries on this device + M in your synced ledger will be combined."
- `DECISIONS.md` and `FLOW.md` are updated in this branch but never committed unless he asks.
- Fix #1 is already done in the working tree: `.gitignore` no longer ignores `*.test.ts` / `*.spec.ts`, so the 5 existing test files and the new ones can be committed.

## Review Focus

1. **The synced copy is an old manual backup** (version 3, no tombstones). On first enable, entries deleted locally since that backup come back. Expect: the dialog shows both counts before anything changes, and no local entry is lost. Test: Task 2 `v3 remote merges with v4 local without losing either side`; UI in Task 7.
2. **He adds an entry while a sync is in flight.** Expect: the new entry is kept and pushed, not overwritten by the merged snapshot. Test: Task 5 `an entry added during the pull is included in the push`.
3. **This device can't decrypt the blob** (encryption reset on another device, so a new key). Expect: sync pauses with a clear reason and never pushes over the server copy. Test: Task 5 `decrypt failure pauses and does not push`.
4. **Offline, rate-limited or 409 that never settles.** Expect: status says offline/paused, no tight retry loop, no throw into React. Tests: Task 5 `network error reports offline`, `429 pauses with the server message`, `gives up after 3 conflicts`.
5. **Category renamed on one device while the other adds entries under the old name.** Expect: the old name comes back as its own category and no entry is lost. Test: Task 2 `entry under a category the winning settings dropped gets the category added back`.

Known gaps, by design: two tabs on the same device still keep separate in-memory stores (true today); clock skew is accepted (spec section 3).

---

### Task 1: Data format version 4 (pure helpers)

**Files:**
- Modify: `app/lib/books.ts` (types at 26-39, `migrateLedger` at 72-123)
- Test: `app/lib/books.test.ts` (update the two `version, 3` asserts at lines 27 and 94 to 4, then add tests)

**Interfaces:**
- Produces:
  - `interface Tombstone { id: string; deletedAt: number }`
  - `LedgerData` becomes `{ version: 4; …existing; deleted: Tombstone[]; settingsUpdatedAt: number }`
  - `const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000`
  - `addTombstones(deleted: Tombstone[], ids: string[], now: number): Tombstone[]`: one tombstone per id, keeping the later `deletedAt`
  - `removeTombstone(deleted: Tombstone[], id: string): Tombstone[]`
  - `pruneTombstones(deleted: Tombstone[], now: number): Tombstone[]`: drops those older than `TOMBSTONE_TTL_MS`
  - `settingsChanged(a: SettingsPart, b: SettingsPart): boolean` where `type SettingsPart = Pick<LedgerData, "books" | "categories" | "monthlyBudget">`; reference comparison (the store always replaces changed parts)
  - `migrateLedger` returns version 4; reads `deleted` (keeps only `{id: string, deletedAt: number}` items, de-duplicated by id keeping the later one) and `settingsUpdatedAt` (number, else 0)

- [ ] **Step 1: Write the failing tests** in `books.test.ts`:
  - `a version 3 ledger upgrades to version 4 with no tombstones and settingsUpdatedAt 0`: `migrateLedger({version:3, books:[home], expenses:[], credits:[], monthlyBudget:null})` gives `version === 4`, `deleted` deep-equal `[]`, `settingsUpdatedAt === 0`.
  - `migrateLedger keeps valid tombstones and drops junk`: input `deleted: [{id:"a",deletedAt:5},{id:"a",deletedAt:9},{id:7},null,{id:"b",deletedAt:"x"}]` gives `[{id:"a",deletedAt:9}]`.
  - `addTombstones keeps the later deletedAt and adds new ids`: `addTombstones([{id:"a",deletedAt:10}], ["a","b"], 5)` gives a list containing `{id:"a",deletedAt:10}` and `{id:"b",deletedAt:5}`, length 2.
  - `pruneTombstones drops tombstones older than 180 days`: with `now = TOMBSTONE_TTL_MS + 100`, `[{id:"old",deletedAt:99},{id:"new",deletedAt:100}]` gives only `new`.
  - `settingsChanged is true only when books, categories or budget objects change`.
- [ ] **Step 2: Run** `node --test --experimental-strip-types app/lib/books.test.ts`. Expected: the new tests FAIL (missing exports / version 3).
- [ ] **Step 3: Implement** the types, constant, helpers and `migrateLedger` changes in `books.ts`. Update the doc comment on `migrateLedger` to "valid version 4 ledger".
- [ ] **Step 4: Run** the same command. Expected: all books tests PASS. Then `npx tsc --noEmit`: expect errors only in `app/lib/client/ledger.ts` (`empty` lacks the new fields). Task 3 fixes them.
- [ ] **Step 5: Commit** (see Global Constraints): `feat: add ledger data version 4 with tombstones`

### Task 2: Merge function

**Files:**
- Create: `app/lib/sync.ts`
- Test: `app/lib/sync.test.ts`

**Interfaces:**
- Consumes: `LedgerData`, `PersonalExpense`, `Tombstone`, `migrateLedger` from `./books.ts`.
- Produces:
  - `mergeLedgers(local: LedgerData, remote: LedgerData): LedgerData`: spec section 3, steps 1-5. Tie on `updatedAt` (entries) or `settingsUpdatedAt` (settings): keep the copy whose `JSON.stringify` is greater (spec, as amended). Output entry lists sorted by `createdAt` descending, then `id`; `deleted` sorted by `id`. This makes the output order-independent. Ends with `migrateLedger(result)` for repair.
  - `sameLedger(a: LedgerData, b: LedgerData): boolean`: equal entries (with their list), tombstones, settings and `settingsUpdatedAt`, ignoring list order and the top-level `updatedAt`.
  - `entryCount(d: Pick<LedgerData, "expenses" | "credits">): number`

- [ ] **Step 1: Write the failing tests** (build fixtures with a small `ledger(partial)` helper that runs `migrateLedger`):
  - `merge is commutative`: for 3 hand-built pairs (disjoint adds; same id edited on both; delete vs edit), `sameLedger(mergeLedgers(a,b), mergeLedgers(b,a))`.
  - `merge is idempotent`: `sameLedger(mergeLedgers(a,a), a)` and `sameLedger(mergeLedgers(mergeLedgers(a,b), b), mergeLedgers(a,b))`.
  - `entries added on both devices both survive`.
  - `newer edit of the same entry wins as a whole`: amount and note both come from the side with the larger `updatedAt`.
  - `equal updatedAt picks the same copy in both directions`.
  - `delete newer than the entry's last edit removes it`; `edit newer than the delete keeps it`.
  - `kind change on one device + edit on another keeps the entry`: local has id `x` in `credits` with `updatedAt 20`; remote has `x` in `expenses` with `updatedAt 10`. The result has `x` in `credits` only and no tombstone.
  - `delete then undo on one device brings the entry back on the other`: local has `x` with `updatedAt 30` and no tombstone; remote has no `x` and a tombstone `{x, 20}`. The result has `x`.
  - `settings come whole from the side with the newer settingsUpdatedAt`.
  - `entry under a category the winning settings dropped gets the category added back` (Review Focus 5).
  - `entry pointing to a ledger the winning settings deleted moves to the first ledger`.
  - `v3 remote merges with v4 local without losing either side` (Review Focus 1): remote built from a raw `{version:3,…}` object.
  - `updatedAt is the max of both`.
- [ ] **Step 2: Run** `node --test --experimental-strip-types app/lib/sync.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `sync.ts` per the interfaces.
- [ ] **Step 4: Run** the same command, then `npm test`. Expected: all PASS.
- [ ] **Step 5: Commit:** `feat: add order-independent ledger merge`

### Task 3: Store writes tombstones and settings time; accepts remote merges

**Files:**
- Modify: `app/lib/client/ledger.ts`

**Interfaces:**
- Consumes: Task 1 helpers; Task 2 `mergeLedgers`, `sameLedger`.
- Produces:
  - `onLocalChange(fn: () => void): () => void`: called after every `commit()` that saved a user change. **Not** called by `mergeRemote`.
  - `mergeRemote(remote: LedgerData): Promise<boolean>`: after `load()`, sets `state = mergeLedgers(currentState, remote)` **synchronously against the current state** (not a snapshot taken earlier), saves to IndexedDB, emits, returns whether the ledger changed (`!sameLedger(before, after)`). Does not bump `updatedAt` beyond what the merge gives. Does not call local-change listeners.
- Behaviour changes inside existing functions:
  - `empty`: `version: 4, deleted: [], settingsUpdatedAt: 0`.
  - `commit()`: after `change`, if `settingsChanged(prev, next)` set `settingsUpdatedAt = now`; always `deleted = pruneTombstones(next.deleted, now)`; then notify `onLocalChange` listeners.
  - `removeEntry`: also `addTombstones(s.deleted, [id], Date.now())`.
  - `restoreEntry`: puts the entry back with `updatedAt: Date.now()` and `removeTombstone(s.deleted, entry.id)`.
  - `clearExpenses`: tombstones every debit and credit id.
  - `deleteBook(id, null)`: tombstones the ids of the entries it drops. With `moveTo`: no tombstones (unchanged).
  - `changeEntryKind`: unchanged, **no tombstone** (spec section 1).
  - `replaceLedger`: unchanged (migration fills the new fields).

- [ ] **Step 1: Implement** the changes above. The store is browser-only (IndexedDB, `"use client"`), so it has no unit test; every rule it applies is a tested pure helper from Tasks 1 and 3.
- [ ] **Step 2: Run** `npx tsc --noEmit` and `npm test`. Expected: no type errors, all tests PASS.
- [ ] **Step 3: Manual check** with `npm run dev`: add an entry, delete it, press Undo; in DevTools → Application → IndexedDB → `ledger`, the entry is back and `deleted` has no tombstone for its id. Delete it again: a tombstone appears. Rename a ledger: `settingsUpdatedAt` changes.
- [ ] **Step 4: Commit:** `feat: record deletes and settings changes in the ledger store`

### Task 4: Server compare-and-swap on the backup

**Files:**
- Modify: `app/lib/server/models.ts` (`BackupSchema`, lines 19-25): add `rev: { type: Number, default: 0, min: 0 }`
- Modify: `app/lib/server/schemas.ts:56`: `backupSchema = z.object({ data: sealedSchema(4_000_000), baseRev: z.number().int().min(0).optional() })`
- Modify: `app/api/backup/route.ts`
- Test: `app/lib/server/schemas.test.ts`

**Interfaces:**
- Produces (HTTP):
  - `GET /api/backup` → `{ backup: { data: Sealed; updatedAt: string; rev: number } | null }` (`rev` is `b.rev ?? 0` for old documents).
  - `PUT /api/backup` body `{ data, baseRev? }` → 200 `{ rev: number; updatedAt: string }`, or **409** `{ message: string; rev: number }`.
  - `DELETE` unchanged.
- PUT logic:
  1. `requireUser()`, then `rateLimit(\`backup:${userId}\`, 120, 60 * 60)`, then `readBody`.
  2. `base = baseRev ?? 0`. Filter: `{ userId, $or: [{ rev: base }, ...(base === 0 ? [{ rev: { $exists: false } }] : [])] }`.
  3. `findOneAndUpdate(filter, { $set: { data }, $inc: { rev: 1 } }, { new: true, upsert: base === 0 })`. With upsert, a filter miss on an existing user document throws duplicate key (code `11000`, `userId` is unique); treat that like a miss.
  4. On a miss: read the current `rev` and return `json({ message, rev }, { status: 409 })`. Message: `"Your ledger changed on another device"` when `baseRev` was sent; `"This tab is out of date. Refresh the page to keep syncing."` when it wasn't (old client, spec section 8).
- Account delete (`app/api/auth/me/route.ts:31`) and key reset (`app/api/keys/route.ts:31`) already delete the document, so the next sync starts at rev 0. No change there.

- [ ] **Step 1: Write the failing tests** in `schemas.test.ts`: `backupSchema accepts a baseRev`, `backupSchema accepts a missing baseRev`, `backupSchema rejects a negative or fractional baseRev`.
- [ ] **Step 2: Run** `node --test --experimental-strip-types app/lib/server/schemas.test.ts`. Expected: the reject test FAILS (unknown key is stripped and passes, so it must fail on `-1`).
- [ ] **Step 3: Implement** the model, schema and route changes.
- [ ] **Step 4: Run** the schema tests (PASS) and `npx tsc --noEmit` (clean).
- [ ] **Step 5: Manual route check** (the repo has no DB test harness; say so in the summary). With `npm run dev`, signed in, in the browser console:
  - `fetch("/api/backup").then(r=>r.json())`: shows `rev`.
  - A PUT with the current `rev` as `baseRev`: 200, and `rev` goes up by 1.
  - The same PUT again with the old `baseRev`: 409 `{rev}`, and a GET shows the data unchanged.
  - A PUT without `baseRev` while `rev > 0`: 409 with the "Refresh the page" message.
- [ ] **Step 6: Commit:** `feat: version personal backups and reject stale writes`

### Task 5: Sync run (pure, injected I/O)

**Files:**
- Create: `app/lib/syncRun.ts`
- Test: `app/lib/syncRun.test.ts`

**Interfaces:**
- Consumes: `migrateLedger`, `LedgerData` (`./books.ts`); `sameLedger` (`./sync.ts`); `Sealed` type from `./crypto.ts`.
- Produces:
  ```ts
  export const SEALED_WARN_CHARS = 3_500_000;
  export const SEALED_MAX_CHARS = 4_000_000;
  export const MAX_CONFLICT_RETRIES = 3;
  export interface SyncDeps {
    pull(): Promise<{ sealed: Sealed; rev: number } | null>;
    push(sealed: Sealed, baseRev: number): Promise<{ rev: number }>; // rejects with { status, message, rev? }
    decrypt(sealed: Sealed): Promise<unknown>;
    encrypt(data: LedgerData): Promise<Sealed>;
    getLocal(): LedgerData;
    mergeRemote(remote: LedgerData): Promise<boolean>;
  }
  export type SyncResult =
    | { state: "synced"; rev: number; nearLimit: boolean }
    | { state: "offline" }
    | { state: "paused"; reason: string };
  export function runSync(deps: SyncDeps): Promise<SyncResult>; // never rejects
  ```
- Algorithm per attempt (at most `1 + MAX_CONFLICT_RETRIES` attempts):
  1. `pull`.
  2. If there is a remote copy: `decrypt`, then `migrateLedger`, then `mergeRemote`.
  3. `local = getLocal()`, read **after** the merge, so edits made during the pull are included.
  4. If the remote exists and `sameLedger(local, remote)`: return synced with the remote `rev`, no push.
  5. Otherwise `encrypt(local)`. If `ct.length > SEALED_MAX_CHARS`: paused "Your ledger is too big to sync. Export still works". Otherwise `push(sealed, remote?.rev ?? 0)`, returning `nearLimit = ct.length > SEALED_WARN_CHARS`.
- Error mapping:
  - `status === 0` → offline;
  - `409` → next attempt;
  - after the last attempt → paused "Sync paused, will retry";
  - `429` or any other status → paused with the server message;
  - a `decrypt` failure → paused "This device can't read your synced ledger. Its key may have been reset on another device";
  - anything else → paused "Something went wrong".

- [ ] **Step 1: Write the failing tests** with fake deps (an in-memory "server" `{sealed, rev}`, where encrypt/decrypt are JSON wrap/unwrap):
  - `first sync with no remote pushes the local ledger at baseRev 0`
  - `does not push when the merged ledger equals the remote`
  - `retries after a 409 and succeeds`: the fake push rejects once with `{status:409}`
  - `gives up after 3 conflicts`: 4 rejected pushes give paused "Sync paused, will retry"; push is called exactly 4 times
  - `network error reports offline`: pull rejects `{status:0}`
  - `429 pauses with the server message`
  - `decrypt failure pauses and does not push` (Review Focus 3): the push spy is never called
  - `an entry added during the pull is included in the push` (Review Focus 2): the fake `mergeRemote` adds an entry to local state before resolving, and the pushed payload contains it
  - `sealed blob over the warning size syncs with nearLimit true`; `over the cap pauses without pushing`
- [ ] **Step 2: Run** `node --test --experimental-strip-types app/lib/syncRun.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `runSync`.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat: add sync run with conflict retry`

### Task 6: Client sync loop, status store and header dot

**Files:**
- Create: `app/lib/client/syncLoop.ts`
- Create: `app/components/app/SyncDot.tsx`
- Modify: `app/components/app/AppShell.tsx` (mount the hook; dot in the mobile header next to `ThemeCycleButton`, about line 64, and in the sidebar footer beside "Signed in as", about line 55)
- Modify: `app/lib/client/backup.ts`: `restoreBackup` keeps working with the new GET shape; `backUpNow` is no longer used by the UI after Task 7, so delete it then

**Interfaces:**
- Consumes: `runSync`, `SyncDeps` (Task 5); `getLedgerData`, `mergeRemote`, `onLocalChange` (Task 3); `api`, `ApiError` (`./api`); `encryptJSON`/`decryptJSON`; `idbGet`/`idbSet`; `useVault()` (`status`, `keys`; locked means `status === "signed-in" && !keys`).
- Produces:
  - IndexedDB key `"sync"`: `{ enabled: boolean; lastSyncedRev: number; lastSyncedAt: number | null }`, per device, default `{ enabled: false, lastSyncedRev: 0, lastSyncedAt: null }`.
  - `type SyncStatus = { enabled: boolean; state: "off" | "syncing" | "synced" | "offline" | "locked" | "paused"; lastSyncedAt: number | null; reason?: string; nearLimit: boolean }`
  - `useSyncStatus(): SyncStatus` (`useSyncExternalStore`, same pattern as `useLedger`)
  - `syncStatusText(s: SyncStatus): string`: the exact copy in Global Constraints ("Synced just now" when `lastSyncedAt` is under a minute old, otherwise "Synced <relative time>")
  - `setSyncEnabled(on: boolean): Promise<void>`
  - `previewFirstSync(masterKey: CryptoKey): Promise<{ local: number; remote: number }>`
  - `syncNow(): Promise<void>`: single-flight (shares one in-flight promise)
  - `useLedgerSync(): void`: mounted once in `AppShell`. When enabled, signed in and unlocked, it runs `syncNow` on mount, 3 s after the last `onLocalChange`, on `visibilitychange` to visible, on `focus`, on `online`, and every 5 min. It sets `locked` or `off` otherwise. It cleans up all listeners and timers.
  - `SyncDot`: a 8 px dot. Green = synced, grey = off or not signed in, amber = syncing, offline, locked or paused. It has `role="img"` and `aria-label={syncStatusText(status)}`, and is hidden when signed out.

- [ ] **Step 1: Implement** the files above. The deps passed to `runSync` map `ApiError.status` and the 409 body. `api()` throws `ApiError(status, message)` and drops `rev`, but `runSync` only needs the status.
- [ ] **Step 2: Run** `npx tsc --noEmit`, `npm run lint`, `npm test`. Expected: clean, PASS.
- [ ] **Step 3: Manual check:** with sync enabled by hand (`idbSet("sync", {enabled:true,…})` in the console, or after Task 7), add an entry. About 3 s later the Network tab shows GET then PUT `/api/backup`, and the dot goes amber then green. Turn off Wi-Fi in DevTools (Offline): the dot is amber and the status reads offline. Back online: it syncs.
- [ ] **Step 4: Commit:** `feat: run ledger sync in the background with a status dot`

### Task 7: Settings UI

**Files:**
- Create: `app/components/app/SyncControls.tsx`
- Modify: `app/(app)/settings/page.tsx`: replace `BackupControls` (lines 80-151) with `<SyncControls />`. Update the section description at line 283 to mention sync. Change the "Delete all entries" text at line 321 when sync is on.

**Interfaces:**
- Consumes: `useSyncStatus`, `syncStatusText`, `setSyncEnabled`, `previewFirstSync`, `syncNow` (Task 6); `restoreBackup` (`backup.ts`); `useVault`; `useLedger`; `entryCount` (Task 2).
- Produces: no new exports beyond `SyncControls`.
- Behaviour:
  - **"Sync this device"** switch (labelled, keyboard-operable) plus the status line, and the size warning when `nearLimit`.
  - **First turn-on** (never enabled on this device) with local entries: call `previewFirstSync` first, then show an AlertDialog with "N entries on this device + M in your synced ledger will be combined." Enable only on confirm. With no local entries, enable directly.
  - **"More"** disclosure holding **Restore from backup** with today's warning dialog text (moved from `BackupControls`).
  - **Delete all entries** copy when sync is on: "Every expense and income entry is deleted on this device and on every device you sync with. Your ledgers, categories and budget stay." Off: today's text.
  - Signed out or locked: the switch is disabled with the status line explaining why.

- [ ] **Step 1: Implement.** Use the existing `ui/` switch and alert-dialog components; if no switch component exists, use a checkbox styled as one (left to the builder).
- [ ] **Step 2: Run** `npx tsc --noEmit`, `npm run lint`, `npm test`. Expected: clean, PASS.
- [ ] **Step 3: Manual check** at 375 px, 768 px (iPad portrait) and desktop: no horizontal scroll, the dialog fits, the switch is reachable by keyboard, and the status line updates.
- [ ] **Step 4: Commit:** `feat: replace manual backup with a sync switch in Settings`

### Task 8: Docs and full verification

**Files:**
- Modify: `DECISIONS.md`: newest first, `## 2026-12-08 — Personal ledger sync: encrypted snapshot + client merge + server rev check`, with Context / Decision / Alternatives (B per-entry records, C last-write-wins) / Consequences (clock skew, 180-day tombstones, 4 MB ceiling, old tabs must refresh)
- Modify: `FLOW.md`: rewrite the Backup section as Sync, including a Mermaid sequence: device → GET → decrypt → merge → PUT baseRev → 200 or 409 → retry

- [ ] **Step 1: Write** both docs (not committed unless he asks).
- [ ] **Step 2: Run** `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build`. Expected: all pass; report the test count.
- [ ] **Step 3: Two-browser check** (spec section 7). Sign in as the same user in Chrome and in Edge (or a private window), with sync on in both.
  - Take one offline. On both, add, edit and delete different entries, and edit the same entry on both.
  - Reconnect. Both converge: deletes stay deleted, the newer edit wins, and both adds exist.
  - Delete an entry and press Undo on one browser: it stays on the other.
  - Change an entry from debit to credit on one browser and edit its note on the other: the entry survives once, as a credit.
- [ ] **Step 4: Check** `~/.claude/checklists/done.md` and `~/.claude/checklists/security.md` (this touches encrypted data and an API route).
- [ ] **Step 5: Summary** to Aakashdeep: files, decisions, how to test on the iPad, and risks (clock skew, the manual route check standing in for route tests, tabs on one device).
