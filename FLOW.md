# How Ledgerly works

Ledgerly is a Next.js app with two storage modes.
- **Personal expenses** live only on the device, in IndexedDB.
- **Group expenses and the optional synced copy of the personal ledger** live in MongoDB, encrypted on the device before upload.

The server never sees an amount, note, category, date or group name.

## Pages

| Route | What it does | Key files |
|---|---|---|
| `/` | Home page: features, how it works, privacy, and the "your phone vs our server" demo. If this device already has expenses or income, it redirects to `/expenses`; `/?home` (the in-app logo) skips the redirect | `app/page.tsx`, `app/components/landing/LedgerDemo.tsx`, `app/components/landing/ReturningUserRedirect.tsx` |
| `/dashboard` | Month overview for the selected ledger (or all): balance card (brought forward + Cr − Dr = carried forward, or an "Add income" prompt), spent vs budget, "By ledger" subtotals, 6-month chart, categories, recent | `app/(app)/dashboard/page.tsx` |
| `/expenses` | Ledger tabs, the month's balance card, an All / Debit (Dr) / Credit (Cr) switch (All is the default: both kinds together, tagged Dr/Cr, with Cr, Dr and net totals; net per ledger in "All ledgers"), then a spreadsheet-style editable table (list view by default on phones; below 640px each table row stacks into two lines). In "All ledgers" rows are grouped by ledger with a subtotal under each and a grand total. Filters, CSV/XLSX export of the shown kind (with a Balance sheet for a month) | `app/(app)/expenses/page.tsx`, `app/components/app/EditableTable.tsx`, `app/components/app/BalanceSummary.tsx` |
| `/groups`, `/groups/[id]` | Encrypted groups: add/split expenses, balances, settle up, members | `app/(app)/groups/**`, `app/components/app/GroupDialogs.tsx` |
| `/settings` | Colour scheme, theme, ledgers (add/rename/recolour/delete), categories and income sources (`CategoryManager.tsx`), budget, account, encryption (setup/unlock/recover/reset), "Sync this device" switch with status and Restore under "More" (`SyncControls.tsx`), full export (CSV with a Dr/Cr column; Excel with an Income sheet), delete | `app/(app)/settings/page.tsx`, `app/components/app/EncryptionPanels.tsx` |
| `/login` | Sign in / create account (only needed for sync and groups) | `app/login/page.tsx` |
| `/offline` | Fallback page served by the service worker | `app/offline/page.tsx`, `public/sw.js` |

## Data flow

```mermaid
flowchart LR
  subgraph Device
    UI[React pages] --> L[ledger.ts<br/>personal store]
    L <--> IDB[(IndexedDB<br/>ledger + unlocked keys)]
    UI --> V[vault.tsx<br/>session + keys]
    UI --> G[groups.ts<br/>react-query]
    L <--> S[syncLoop.ts<br/>sync on change, focus, online, 5 min]
    V & G & S --> C[crypto.ts<br/>WebCrypto]
  end
  C -- "ciphertext + wrapped keys only" --> API[Next.js route handlers<br/>app/api/**]
  API -- "route(): DB connect, CSRF check, errors<br/>requireUser / requireGroupMember" --> DB[(MongoDB<br/>users, backups, groups,<br/>memberships, entries, rate limits)]
```

### Personal ledger
`app/lib/client/ledger.ts` is a small external store (`useSyncExternalStore`) backed by one IndexedDB key.
- The data (version 4, types in `app/lib/books.ts`) holds a list of **ledgers** ("books" in code), **debits** (`expenses`, money spent) and **credits** (`credits`, money received), each entry carrying a `bookId`, plus the person's own **categories** (`categories.debit`) and **income sources** (`categories.credit`). Entries store the category name; renames and deletes cascade (`renameCategory()` / `deleteCategory()`). `migrateLedger()` upgrades older data on load, on restore and on every sync merge. Version 4 adds `deleted` (tombstones `{id, deletedAt}` written by delete, by delete-all only while sync is on, and by deleting a ledger without moving its entries; kept 180 days) and `settingsUpdatedAt` (bumped when ledgers, categories or the budget change; data from before sync uses its last `updatedAt`, so a fresh install never wins over a used device). Undo removes the tombstone and stamps the entry as a fresh edit.
- Store functions take a kind: `addEntry("debit" | "credit", …)`, `updateEntry`, `removeEntry`, `restoreEntry`; `entriesOf(data, kind)` picks the list. `changeEntryKind()` moves an entry between the lists (the add/edit form has a Dr/Cr toggle). Mixed views tag rows with `tagKind()` and total them with `flowTotals()` (in `books.ts`).| "credit", …)`, `updateEntry`, `removeEntry`, `restoreEntry`; `entriesOf(data, kind)` picks the list.
- **Carry-forward:** `monthBalance(debits, credits, month)` returns brought forward, Cr, Dr and carried forward. Tracking starts in the month of the first credit; earlier spending is ignored. Spending totals, budget and charts read debits only.
- The selected ledger tab (`all` or an id) lives in `app/lib/client/activeBook.ts`, in localStorage, and is shared by Overview and Expenses.
- Subtotals come from `subtotalsByBook()` / `groupByBook()`. Excel export (`export.ts`) writes an "All ledgers" sheet with SUM subtotals and a grand total, plus one sheet per ledger.
- All totals are computed on the device.
- Amounts are integer paise (`app/lib/money.ts`).
- The month's Spent total and Balance roll digit by digit when an entry changes (`app/components/app/RollingAmount.tsx`, digits keyed by place in `app/lib/odometer.ts`). Switching month or ledger shows the new total without rolling the Spent figure.
- If the browser blocks storage, loading gives up after 4 seconds. Data then stays in memory and the app shell shows a warning.

### Keys (see `app/lib/crypto.ts` for the full layout)
1. **Turning on encryption** (Settings) creates a random master key and an ECDH P-256 key pair.
   - The master key is wrapped twice: with PBKDF2(passphrase, 600k iterations) and with PBKDF2(recovery key).
   - The resulting bundle goes to `PUT /api/keys`.
   - The recovery key is shown once.
2. **Unlocking** fetches the bundle and unwraps it on the device. The resulting non-extractable `CryptoKey`s are kept in IndexedDB, so the device stays unlocked until "Lock this device" or sign out.
3. **Forgot passphrase:** the recovery key unwraps the master key, which is re-wrapped with a new passphrase (`mode: "update-passphrase"`; the server checks nothing else changed).
4. **Lost both:** `mode: "reset"`. New keys are created, the server deletes the backup, and every membership's `wrappedKey` is cleared. Another member then presses "Re-share access".

### Sync
Opt-in per device (Settings → "Sync this device"), only while signed in and unlocked. The switch remembers which account turned it on, so another account signing in on the same device never receives this ledger. The server holds one encrypted blob per user plus a `rev` number.

- **When:** on app open, 3 s after a local change (`onLocalChange` in `ledger.ts`), on focus / tab visible, on `online`, and every 5 minutes. One sync at a time (`syncLoop.ts`).
- **One pass** (`runSync` in `app/lib/syncRun.ts`): pull, decrypt, `mergeRemote()` into the store, then push if the server copy is behind.
- **Merge** (`mergeLedgers` in `app/lib/sync.ts`, pure): entries from both sides by id, newest `updatedAt` wins as a whole (ties broken by a fixed field order so every device agrees); a tombstone removes an entry only if it is newer than the entry's last edit; ledgers + categories + budget come together from the side with the newer `settingsUpdatedAt`; the result goes through `migrateLedger()` to repair missing ledgers or categories.
- **Server** (`app/api/backup/route.ts`): `PUT {data, baseRev}` succeeds only if `baseRev` matches the stored `rev` (atomic `findOneAndUpdate`), else **409** `{rev}`; the client pulls, merges and retries up to 3 times. A PUT without `baseRev` (an old open tab) is accepted only at rev 0. 120 writes per user per hour.
- **Status:** a dot in the header (green synced, amber syncing / offline / locked / paused) and a status line in Settings. Over 3.5 MB of ciphertext Settings warns; over 4 MB sync pauses (export still works).
- **First turn-on** on a device with entries shows "N on this device + M in your synced ledger will be combined" before merging. It never replaces.
- **Encryption reset:** a reset deletes the synced copy. Before creating a new one (or when the copy can't be decrypted), a device checks its public key against the account's key bundle (`GET /api/keys`). A device still holding the old key pauses with "Lock it and unlock it again" and never uploads. A device with the current key that finds an unreadable copy gets **Replace synced copy with this device** (deletes it, then uploads).
- **Restore from backup** (under "More", `backup.ts`) replaces this device's ledger with the synced copy.

```mermaid
sequenceDiagram
  participant D as Device (syncLoop + syncRun)
  participant API as /api/backup
  D->>API: GET
  API-->>D: {data (ciphertext), rev}
  D->>D: decrypt, mergeLedgers(local, remote), save
  alt merged differs from server copy
    D->>API: PUT {data, baseRev: rev}
    alt rev unchanged
      API-->>D: 200 {rev + 1}
    else another device wrote first
      API-->>D: 409 {rev}
      D->>API: pull, merge and retry (max 3)
    end
  end
```

### Groups
- **Create:** a random group key is generated. The name is encrypted with it, and the key is wrapped to your own public key.
- **Invite (owner):** `GET /api/users/lookup` returns the invitee's public key. The group key is wrapped to it, then `POST /members`.
- **Entries** (expense or settlement) are encrypted with the group key. Balances and "who pays whom" come from `app/lib/split.ts`, computed on the device.
- **Remove or leave:** the app refuses while the member's balance is non-zero. The owner can record "settled outside the app" or "write off", both of which move the balance to the owner. The server sets `removedAt` and clears `wrappedKey`; the row stays so history shows "former member". The key is not rotated (DECISIONS.md).
- **No realtime:** an open group polls every 20 seconds and refetches on focus.

### Server rules (`app/lib/server/http.ts`)
- Every route uses the `route()` wrapper:
  - DB connection via a shared promise
  - writes from another origin blocked via `Origin` / `Sec-Fetch-Site`
  - zod errors returned as 400
  - unexpected errors returned as a generic 500
- **Sessions:** an HS256 JWT in an httpOnly, SameSite=Lax cookie (`session.ts`), 30 days. `SESSION_SECRET` is required, with no fallback.
- **Group access:** every group route calls `requireGroupMember()`. A non-member gets 404, so group ids can't be probed.
- **Rate limits** use Mongo TTL counters:
  - login: 10 per email and 50 per IP, per 15 minutes
  - signup: 10 per IP per hour
  - user lookup: 30 per user per hour

### Appearance
- **Colour scheme** (Ember, the default; Graphite; Lavender) is separate from light/dark. It is stored in `localStorage` (`ledgerly-scheme`) and applied as `<html data-scheme>` by an inline script in `app/layout.tsx` before first paint. Each scheme's light and dark values live in `app/index.css`; the list is in `app/lib/schemes.ts`.
- **Light/dark/device** comes from next-themes. Switching either one cross-fades via the View Transitions API where supported.
- **Phones:** form fields are at least 16px so iOS doesn't zoom in on focus; pinch-zoom is left on.

### PWA
- `app/manifest.ts` defines the app (it starts at `/`, which forwards returning users to `/expenses`), and PNG icons are generated at build by `app/icons/[variant]/route.tsx`.
- `public/sw.js` caches the app shell and hashed static files. It never caches `/api/*`.
- The worker is registered only in production builds.
