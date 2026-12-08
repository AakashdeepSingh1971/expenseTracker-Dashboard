# Decisions

Newest first. Only choices that are costly to reverse.

## 2026-12-08 — Personal ledger sync: encrypted snapshot + client merge + server rev check

**Context:** The personal ledger lives only in IndexedDB, and the only link between devices was a manual backup whose Restore replaced the other device's data. He uses a phone and a desk iPad and wants entries to appear on both, without the server ever reading ledger contents. Design: `docs/superpowers/specs/2026-12-08-ledger-sync-design.md`.

**Decision:** Keep one encrypted blob per user. Devices pull it, decrypt and merge on the device (`mergeLedgers`: newest entry wins as a whole, tombstones carry deletes, settings travel as one unit), then push with `baseRev`; the server accepts a write only if `rev` still matches (compare-and-swap, 409 otherwise). Ledger data becomes version 4 (`deleted`, `settingsUpdatedAt`). Sync is opt-in per device and tied to the account that turned it on.

**Alternatives:** Each entry as its own encrypted server record, like groups (scales further, but new collections, routes and a rebuilt store for one person on 2–3 devices). Last upload wins (an hour of work, but loses entries made on two devices before they sync).

**Consequences:** "Newest" uses device clocks, so a device with a badly wrong clock can win a conflict. Tombstones are kept 180 days; a device offline longer can bring back an entry deleted elsewhere. The whole ledger is uploaded on each change, capped at ~4 MB of ciphertext (roughly 15k entries); past that, move to per-entry records. Open tabs from before this change must refresh (their PUT without `baseRev` is refused once rev > 0). A category renamed on one device while another adds entries under the old name ends with both names.

## 2026-12-06 — Credits, custom categories and carry-forward balance (data version 3)

**Context:** Users want to record money they receive (salary, money from family) as credits (Cr), have spending (debits, Dr) come off it, carry what's left into the next month, and define their own categories and income sources.
**Decision:** The on-device ledger becomes version 3. Credits live in their own `credits` list next to `expenses` (debits), with the same entry shape; `category` holds the income source for a credit. Categories are per device: `categories: { debit: {name, color}[], credit: {name, color}[] }`, and entries store the category *name*. Renaming a category renames every entry that uses it; deleting one moves its entries to another, and each list keeps at least one. `migrateLedger()` gives version 1–2 data the default lists and empty credits, and adds back any category an entry uses that's missing from the list (nothing is relabelled). `monthBalance()` computes brought forward + Cr − Dr = carried forward, per ledger or across all; tracking starts in the month of the first credit, so spending logged before any income is ignored.
**Alternatives:** One entry list with a `type` field (every existing total would need a filter, and a missed one counts salary as spending); category ids instead of names (cleaner renames, but a bigger change to every display and export); carry-forward from the first expense (people who only tracked spending would start deeply negative).
**Consequences:** Spending totals, budget and charts are unchanged because they only read `expenses`. An older build reading version 3 data ignores `credits` and the custom lists, and if it then saves, those are lost on that device: update every device before using income. Backups stay one encrypted blob, so the server doesn't change.

## 2026-12-03 — Ledgers: separate books inside the personal store (data version 2)

**Context:** Users keep separate books (e.g. Home and Shop) and want a subtotal for each plus a grand total.
**Decision:** The on-device ledger becomes version 2. It holds a list of ledgers (`books: {id, name, color}[]`) and every expense gets a `bookId`. `migrateLedger()` in `app/lib/books.ts` upgrades version 1 data (from disk or a restored backup) by moving every expense into a default "Personal" ledger; orphaned expenses go to the first ledger. The UI calls them "Ledgers"; code calls them "books" so they don't clash with the on-device ledger store. One monthly budget covers all ledgers, and the selected ledger tab is remembered per device in localStorage.
**Alternatives:** Use categories or tags as books (no clean subtotal, a category can't belong to two books); a separate IndexedDB key per ledger (more storage code, harder backup); per-ledger budgets now (deferred until asked).
**Consequences:** Backups stay one encrypted blob, so the server and API don't change. A device running an older build would read version 2 data and ignore `bookId`; it would show all expenses together but not lose them. Deleting a ledger requires moving or deleting its expenses, and the last ledger can't be deleted. Excel export writes an "All ledgers" sheet with SUM subtotals plus one sheet per ledger.

## 2026-12-03 — Start fresh; no migration of existing Mongo data

**Context:** The app was a dummy project; the Mongo database holds no real data.
**Decision:** Drop the current `User`/`Expense` collections and design new schemas around encryption.
**Alternatives:** Migrate existing rows (nothing to migrate).
**Consequences:** Free to change every model and API shape. Existing test logins stop working.

## 2026-12-03 — MongoDB stays as the cloud store (not Supabase)

**Context:** Group expenses and personal backups need a server store. Supabase's free-tier project limit is already used by other projects.
**Decision:** Keep MongoDB (Mongoose) behind Next.js route handlers. Next.js API routes are the only backend; remove the `/api/*` rewrites to an external host and the Express/Vite leftovers.
**Alternatives:** Supabase Postgres + RLS + Realtime (no free slot); sharing Two Ribbons' Supabase project (rejected: shared auth users and anon key across unrelated apps).
**Consequences:** No database-level row security: every group route must call one shared `requireGroupMember()` check. No Realtime: group screens refresh by polling and refetch-on-focus. The DB stores only ciphertext and key material.

## 2026-12-03 — Personal data local-first; groups in the cloud

**Context:** Users want personal spending private and on their own device; groups need shared data.
**Decision:** Personal expenses live in IndexedDB on the device and work without login. Sign-in is needed only for encrypted backup or groups. Group expenses are stored in MongoDB.
**Alternatives:** Everything server-side (less private); everything local (no groups).
**Consequences:** Clearing browser data or losing the phone loses personal data unless encrypted backup is on. Request persistent storage (`navigator.storage.persist()`). Personal totals are computed on the device.

## 2026-12-03 — End-to-end encryption for personal backups and group expenses

**Context:** Amounts and descriptions must not be readable by the server or the admin.
**Decision:** WebCrypto only, no crypto library.
- Each user has a random master key (AES-256-GCM). The server stores two wrapped copies: one wrapped by a passphrase-derived key (PBKDF2, high iteration count) and one by a recovery key shown once at setup.
- Each user has an ECDH P-256 key pair; the private key is wrapped by the master key.
- Each group has a random group key, wrapped to each member's public key and stored on their membership.
- Personal backup is one encrypted snapshot blob per user. Group expenses are encrypted per entry.
**Alternatives:** Server-side encryption at rest only (admin can read); no backup (data loss).
**Consequences:** Server cannot compute totals, splits or search; all done on the device. Losing both the passphrase and the recovery key loses personal data permanently (say so in the UI). Group data is recoverable while any member keeps access: another member can re-wrap the group key for someone who lost theirs.

## 2026-12-03 — Removing a group member revokes access without key rotation

**Context:** The owner wants removal to be simple: revoke access, no new key.
**Decision:** Removal sets `removedAt` on the membership and clears its wrapped key; the API then refuses all reads and writes for that user. The row is kept so history can show "former member". The group key is not rotated. A member with a non-zero balance cannot be removed or leave until the balance is settled or written off (recorded in group history; clearing moves the balance to the owner).
**Alternatives:** Rotate the group key and re-encrypt on removal (stronger, more complex).
**Consequences:** Known risk: a removed member still holds the old group key, so data they saved earlier, or a future DB leak, could be decrypted by them. Acceptable for friend/family expense splitting. Rotation can be added later without a schema change. The zero-balance rule is enforced in the app only, because the server can't read amounts; a modified client could skip it.

## 2026-12-03 — Auth: httpOnly cookie sessions, one secret, no fallback

**Context:** Current auth stores a JWT in localStorage, has mismatched fallback secrets (`"secret"` vs `""`), logs plaintext passwords, and its middleware protects nothing.
**Decision:** For now, a hand-rolled HS256 JWT (jsonwebtoken) in an httpOnly, Secure, SameSite=Lax cookie, 30 days, signed with `SESSION_SECRET` (32+ characters, no fallback). Writes are also checked with Origin / Sec-Fetch-Site. Login and signup are rate-limited with Mongo TTL counters, and bcrypt cost is 12. **This is interim:** the security checklist asks for a proven auth library, and stateless JWTs can't be revoked before they expire. Moving to Better Auth (Mongo adapter, database sessions) is the top follow-up.
**Alternatives:** Keep a Bearer token in localStorage (XSS can steal it); adopt Better Auth or Auth.js now (bigger change, new dependency).
**Consequences:** The login password is never used as an encryption key. "Sign out" only clears this browser's cookie; other devices stay signed in until the 30 days run out. Swapping to a library later changes only `session.ts`, the auth routes and `requireUser()`.

## 2026-12-03 — Excel features: export + editable table; no import yet

**Context:** Some users prefer spreadsheet-style entry and Excel files.
**Decision:** A hand-built editable table with no grid library. Every cell is a native input, saved when you leave it; Enter moves down, Esc reverts, and there's a quick-add row. Phones default to a list view, with the table one tap away. Export to CSV (no library, protected against formula injection) and .xlsx (ExcelJS, loaded only when someone exports), both built on the device. Import is cut until requested.
**Alternatives:** A grid library (Glide Data Grid, react-data-grid, TanStack Table; Handsontable and AG Grid ruled out over licence and paid features); export only.
**Consequences:** No new grid dependency, but range selection, block copy/paste and undo history aren't available. Personal rows are local, so edits never reach the server. Keyboard and mobile behaviour must be tested by hand.

## 2026-12-03 — Upgrade to zod 4 and Next 16.5

**Context:** `npm audit` reported a critical Next.js advisory (fixed in 16.5.0) and a high zod advisory (memory exhaustion on oversized collections, fixed only in zod 4).
**Decision:** Upgrade both. zod is used only in `app/lib/server/schemas.ts`, the user lookup route and the route wrapper (`err.issues`).
**Alternatives:** Stay on zod 3 and rely on the size limits in the schemas.
**Consequences:** zod 3 code patterns (`.errors`) don't work any more. ExcelJS still pulls an old `uuid` (moderate); it isn't reachable in our use, so it's accepted.
