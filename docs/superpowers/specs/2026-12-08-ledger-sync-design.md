# Ledger sync across devices: design

Status: **approved** · 2026-12-08

## Why
Aakashdeep uses Ledgerly on more than one device (phone on the go, iPad on the desk at night). Today each device keeps its own personal ledger in IndexedDB; the only link between devices is a manual encrypted backup that **replaces** the other device's data on restore. He wants entries made on any device to show up on the others without thinking about it, and without giving up the privacy promise: the server never sees an amount, note, category, date or ledger name.

## Goals
- Personal ledger data (debits, credits, ledgers, categories, budget) converges on every device signed in to the same account and unlocked.
- No silent data loss: entries added or edited on two devices while offline both survive.
- Deletes spread to other devices (a deleted entry doesn't come back).
- Server still stores ciphertext only. No new key material, no change to how keys are made, wrapped or recovered.
- Works offline exactly as today; sync catches up when the device is online and unlocked.

## Non-goals
- Real-time push (sync on change, focus, open and reconnect is enough for one person).
- Merging two edits of the **same** entry field by field (newest edit of that entry wins).
- Syncing group expenses (already server-side).
- Sharing a personal ledger with another person (that's what groups are for).

## Anti-goals (failure even if it "works")
- Any path where the server or an admin can read ledger contents.
- A sync that can wipe a device's unsynced entries (the current Restore does this; sync must not).
- Requiring sign-in for people who only use one device. Local-only use stays exactly as it is.

## Constraints (from the code and DECISIONS.md)
- MongoDB behind Next.js route handlers; no realtime (DECISIONS 2026-12-03).
- Personal backup is one encrypted blob per user, `Backup { userId, data: Sealed }`, `PUT /api/backup` overwrites with no version check.
- Request body cap ~4.5 MB on Vercel; `backupSchema` allows 4,000,000 chars of ciphertext.
- Entries already have `id`, `createdAt`, `updatedAt`. Deletes currently remove the entry outright (`removeEntry`, `deleteBook`, `clearExpenses`), so they can't be told apart from "never seen".
- Books have no timestamps; categories are keyed by name and renames cascade into entries.
- Master key lives unlocked in IndexedDB per device (`vault.tsx`); while a device is locked it can't encrypt or decrypt.

## Approaches considered
| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | Encrypted snapshot + client-side merge + server version check | Whole ledger uploaded each sync (fine below ~15k entries); small server change; merge is pure, testable functions | **Chosen** |
| B | Each entry as its own encrypted server record (like groups) | Only deltas travel; scales indefinitely; but new collections, routes and a rebuilt store. Overkill for one person on 2–3 devices | Rejected |
| C | Last upload wins | ~1 hour of work; loses entries made on two devices before they sync | Rejected: unacceptable for money data |

## Design

### 1. Data format: version 4
`LedgerData` gains three things (migration from v3 fills them in):
- `deleted: { id: string; deletedAt: number }[]`: tombstones for debits/credits that were removed (by `removeEntry`, `deleteBook` without moving, or `clearExpenses`).
  - **Not** for `changeEntryKind`: moving an entry between debits and credits keeps its id and bumps `updatedAt`; the merge treats both lists as one id space (see 3), so a tombstone there would wrongly delete it everywhere.
  - **Undo** (`restoreEntry`) must set the entry's `updatedAt` to now **and** remove its tombstone locally, otherwise the older delete would win on other devices.
- `settingsUpdatedAt: number`: bumped by any change to `books`, `categories` or `monthlyBudget`.
- Each entry keeps `updatedAt`; list membership (debit or credit) stays the source of truth for its kind.

Tombstones older than **180 days** are pruned on save. Known limit, said in the UI help text: a device that stays offline for more than 180 days could bring back an entry deleted elsewhere in that time.

### 2. Server: versioned backup (compare-and-swap)
- `Backup` gets `rev: number` (default 0; existing documents read as 0).
- `GET /api/backup` returns `{ data, updatedAt, rev }`.
- `PUT /api/backup` body `{ data, baseRev }`. One atomic update: `findOneAndUpdate({ userId, rev: baseRev }, { $set: { data }, $inc: { rev: 1 } })`. First upload: upsert only when no document exists.
  - Match: returns `{ rev, updatedAt }`.
  - No match: **409** with `{ rev: currentRev }`; the client pulls, merges and retries (at most 3 times, then shows "Sync paused, will retry").
- Same `route()` wrapper: session, Origin/CSRF check, zod, generic 500. Add a rate limit: 120 backup writes per user per hour (Mongo TTL counter, same as login limits).
- `DELETE /api/backup`, account delete and encryption reset keep working; after a reset the next sync starts again at rev 0.

### 3. Merge (pure function, `app/lib/sync.ts`)
`mergeLedgers(local: LedgerData, remote: LedgerData): LedgerData`, deterministic and order-independent:
1. **Entries:** take every entry from both sides' `expenses` and `credits`, keyed by `id`. For each id, keep the copy with the larger `updatedAt` (tie: the copy whose JSON sorts higher, so every device picks the same one and merge stays order-independent; "remote wins" would make merge(a, b) differ from merge(b, a)). Its list (debit or credit) comes with it, which handles `changeEntryKind`.
2. **Tombstones:** union by id (keep the later `deletedAt`). Drop any entry whose tombstone `deletedAt` is **newer than** the entry's `updatedAt`. An entry edited after it was deleted elsewhere survives ("edit wins over an older delete").
3. **Settings** (`books`, `categories`, `monthlyBudget`): whole unit from the side with the larger `settingsUpdatedAt` (tie: same JSON rule as entries).
4. **Repair:** run the result through `migrateLedger` so entries pointing to a ledger or category that the winning settings don't have are fixed the same way old data is today (unknown category is added back; unknown ledger falls back to the first ledger).
5. `updatedAt` = max of both.

Known limits, stated plainly:
- "Newest" uses each device's clock. A device whose clock is far wrong can win a conflict it shouldn't. Acceptable for personal use; phones and iPads sync their clocks automatically.
- A category renamed on one device while another device adds an entry under the old name ends with the old name added back as its own category (via the repair step). It's visible and fixable in Settings, and nothing is lost.

Required properties, each a unit test: merge(a, b) equals merge(b, a); merge(a, a) equals a; merging the same remote twice changes nothing; no entry present on either side is lost unless a newer tombstone exists.

### 4. Client sync loop (`app/lib/client/sync.ts`)
Runs only when: signed in, device unlocked (`useVault`), and **Sync** is turned on for this device.
- **When:** after a local change (debounced 3 s), on app open, on tab focus/visibility, on the browser `online` event, and every 5 minutes while the app is open.
- **Steps:** pull (`GET`), decrypt, merge with local, write the merged ledger locally if it changed, then push (`PUT` with `baseRev`) if the merged ledger differs from what the server had. On 409, repeat from pull.
- Remembers `lastSyncedRev` in IndexedDB beside the ledger.
- Never runs two syncs at once (one in-flight promise).
- Size guard: if the sealed blob is over 3.5 MB, push anyway but show "Your ledger is close to the sync limit" in Settings; over the cap, sync pauses with a clear message (export still works).

### 5. UI (Settings → Encryption and backup)
- Replace **Back up now / Restore** with a **Sync this device** switch and a status line: "Synced just now" · "Syncing…" · "Offline, will sync when you're back online" · "Locked, unlock to sync" · "Sync paused: <reason>, retrying".
- Turning sync on for the **first time on a device that already has entries** merges (never replaces) and says so before confirming, with both counts: "N entries on this device + M in your synced ledger will be combined." The synced copy may be an old manual backup; entries deleted locally since that backup come back (it has no tombstones), so the dialog shows M to make that visible.
- Keep **Restore from backup** behind a "More" disclosure for the rare "make this device match exactly" case, with today's warning text.
- Small sync dot in the app shell header (green synced, grey off, amber pending/paused) so he can see it from the desk iPad.
- **Delete all entries** now says it also deletes them on synced devices.

### 6. Security review points
- Ciphertext only; `rev` and timestamps of uploads are the only new metadata the server sees (it already saw `updatedAt`).
- Tombstones are inside the encrypted blob, so the server can't see how many entries were deleted.
- 409 responses return only `rev`, never another session's data beyond what `GET` already returns to the same user.
- Authorization unchanged: `requireUser()` scopes every query by `userId`.

### 7. Testing
- Unit (`node --test`, like existing `*.test.ts`): merge properties above; v3→v4 migration; tombstone pruning; category/ledger repair after a settings conflict; kind change on one device + edit on another (entry must survive on both); delete then undo on one device (entry must come back on the other).
- Route: `PUT` with stale `baseRev` returns 409 and leaves data unchanged; first upload; rate limit.
- Manual: two browsers signed in as the same user, one offline, add/edit/delete on both, reconnect, both converge. Include the iPad at 375–768 px for the new Settings UI.

### 8. Rollout
- Feature branch `feat/ledger-sync`. Old clients (v3) still upload whole blobs without `baseRev`; the server accepts a missing `baseRev` only when `rev` is 0 **and** shows the client a "please refresh" error otherwise. This stops an old open tab from overwriting newer synced data.
- `DECISIONS.md`: new entry "Personal ledger sync: encrypted snapshot + client merge + server rev check". `FLOW.md`: rewrite the Backup section into Sync.

## Decided by Aakashdeep
- Ledger must sync between devices (2026-12-08).
- Approach A (2026-12-08).
- Calls 1–7 below approved (2026-12-08).
- Order: sync first, then the iPad dashboard.

## Calls made by Claude (check these)
1. Newest edit of an entry wins as a whole (no field-level merge).
2. An edit newer than a delete brings the entry back.
3. Ledgers, categories and budget sync as one unit, newest wins.
4. Tombstones kept 180 days.
5. Sync is opt-in per device, default off; turning it on merges, never replaces.
6. Manual Restore stays, hidden under "More".
7. 120 sync writes per user per hour.

## Left to the builder
Exact debounce/backoff numbers, component structure in Settings, wording polish, where the header sync dot sits.
