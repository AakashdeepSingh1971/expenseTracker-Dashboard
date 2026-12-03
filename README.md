# Ledgerly

A private expense tracker for India.
- **Personal spending stays on your device.** No account is needed, and it works offline.
- **Group costs are split with end-to-end encryption.** The server stores only ciphertext.

## Features

- **Personal ledger on your device** (IndexedDB), with a monthly budget, a 6-month trend and a category breakdown, all in ₹.
- **Spreadsheet-style table:** edit cells in place (Enter moves down, Esc reverts), with a quick-add row, filters and search. Phones get a list view by default.
- **Export** to Excel (.xlsx) or CSV.
- **Accounts** (email and password), needed only for backup and groups.
- **End-to-end encryption** (WebCrypto: AES-256-GCM, PBKDF2, ECDH P-256):
  - encrypted backup and restore
  - a recovery key for a forgotten passphrase
  - a "start over" reset as a last resort
- **Groups:**
  - invite by email
  - equal or exact splits
  - balances and "who pays whom"
  - record payments
  - remove members only at a zero balance
  - re-share access to a member who reset their keys
- **PWA:** installable, with an app-shell cache and an offline page.
- **Light and dark mode,** plus "match device".

How it fits together: [FLOW.md](FLOW.md). Why it's built this way: [DECISIONS.md](DECISIONS.md).

## Stack

| Layer | Tech |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript |
| UI | Tailwind CSS, Radix/shadcn primitives, Recharts, Schibsted Grotesk |
| Device storage | IndexedDB (no library) |
| Crypto | WebCrypto only |
| Server | Next.js route handlers, zod 4 validation |
| Database | MongoDB via Mongoose (ciphertext, wrapped keys, memberships, rate limits) |
| Data fetching | TanStack Query |

## Setup

```bash
npm install --legacy-peer-deps
cp .env.example .env.local   # then fill in MONGODB_URI and SESSION_SECRET
npm run dev                  # http://localhost:3000
```

Personal mode works without MongoDB. Sign-in, backup and groups need it.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server (the service worker is off in dev) |
| `npm run build` / `npm start` | Production build / server (the service worker is on) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests for crypto, splits, money and request schemas (`node --test`) |

## Deploying (Vercel)

1. Set `MONGODB_URI` and `SESSION_SECRET` in the project's environment variables.
2. Allow Vercel's egress IPs in Atlas's network access list (or 0.0.0.0/0 on the free tier).
3. HTTPS is required for the service worker and for `Secure` cookies.
