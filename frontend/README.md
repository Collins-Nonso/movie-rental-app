# Movie Rental frontend — Lessons 41–46

React 19, React Router 7, Vite 8, Tailwind CSS 4, Axios, Recharts, Lucide React, React Hot Toast and Playwright. The package extends the existing Express/Mongoose app without backend changes or additional dependencies. No credentials or database data are included.

## Upgrade from Lessons 41–43 (Windows PowerShell)

Starting checkpoint supplied by the learner: commit 5da8508. Stop the frontend dev server, download the ZIP, then from the repository root:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app
git status
$zip = Join-Path $HOME "Downloads\Movie-Rental-Lessons-44-46.zip"
$stage = Join-Path $env:TEMP ("movie-rental-44-46-" + [guid]::NewGuid())
Expand-Archive -LiteralPath $zip -DestinationPath $stage
powershell -NoProfile -ExecutionPolicy Bypass -File "$stage\Apply-Lessons44-46.ps1" -ProjectRoot (Get-Location).Path
```

The installer checks for a clean Git tree and verifies the changed files against the original Lessons 41–43 source (ignoring CRLF differences). It copies only the files in the update manifest, leaving backend files, dependencies, local .env, and other frontend files untouched. If it detects custom edits, it stops before copying; merge the corresponding full files from the archive manually. The archive also contains the complete frontend source for reference.

## Install and test

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Frontend.ps1
```

This runs npm ci, all unit tests, the production build, Chromium installation, all browser tests and production dependency audit. Browser tests intercept the API; they never contact Atlas or OPay. Existing browser tests run on port 5174.

Start the backend in one terminal:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\backend
npm run dev
```

Start the frontend in another:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
npm run dev
```

Open http://localhost:5173. Vite forwards /api to http://localhost:5000. Existing local proxy settings are unchanged.

## Pages and routes

| Route | Purpose |
|---|---|
| /login | Administrator/customer login |
| /register | Public customer registration |
| /admin/dashboard | Existing admin dashboard |
| /admin/movies | Search, filter, create, edit, publish, archive |
| /admin/customers | Server search/filter, detail, suspend/reactivate, revoke sessions |
| /admin/wallets | Server status filter, balances, suspend/reactivate |
| /admin/transactions | Reference search, type/status filters, read-only details |
| /admin/account | Admin profile |
| /customer | Customer account and wallet balance |

All management routes are under the existing admin role guard. Monetary values are stored in kobo and shown in naira. A decimal price field is converted using integer digit arithmetic. Server-side validation is authoritative. No direct wallet credit/debit, balance modification, transaction editing, wallet closure, reconciliation or gateway calls are exposed in this batch.

## Backend contract

Endpoints are relative to /api/v1. The API routes were taken from your earlier backend test outputs. The client supports the two observed list shapes (data array for movies/customers, data.items for business resources) and both top-level and nested pagination metadata.

| Method | Path | Body/query |
|---|---|---|
| GET | /movies/admin | Existing active admin catalogue; search and visibility filtering are client-side |
| GET | /movies/admin/:id | Movie details |
| POST | /movies | Allowed movie fields; price in kobo |
| PATCH | /movies/:id | Allowed movie fields; boolean publication/availability |
| DELETE | /movies/:id | Soft archive |
| GET | /admin/customers | search, status, page, limit |
| GET | /admin/customers/:id | Details |
| PATCH | /admin/customers/:id/status | isActive, reason |
| POST | /admin/customers/:id/revoke-sessions | reason |
| GET | /admin/wallets | status, page, limit |
| GET | /admin/wallets/:id | Details |
| PATCH | /admin/wallets/:id/status | status (active/suspended), reason |
| GET | /admin/transactions | search, type, status, page, limit |
| GET | /admin/transactions/:id | Read-only details |

The list/pagination and detail rendering is defensive: when optional data is omitted, it displays a dash, not a fabricated zero. Transaction reference search is sent as the search query parameter; verify this against your running backend. Wallets are filtered by status rather than assuming an undocumented search parameter. The frontend does not fetch or embed poster URLs in the admin table; the poster URL is editable metadata.

## Live API smoke tests

With both dev servers running:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-AdminInterfaces.ps1
```

Provide existing administrator and customer passwords in credential prompts. The default mode reads records and validates authorization, filters, details, pagination and reference search; it creates login sessions and logs out afterward. Detail tests may be skipped if no records exist.

For a confirmed **development** database only, additionally run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-AdminInterfaces.ps1 -ExerciseWrites
```

Type DEV when prompted. This creates a uniquely named movie and customer, tests publishing/archiving, customer status, session revocation, wallet status and balance preservation. It does not call payment gateways. The movie is archived and disposable customer disabled in cleanup. These records remain in Atlas for history; no automatic destructive database cleanup is attempted. If a request fails ambiguously, check the reported fixture ID and database before retrying.

For original backend regression suites, confirm your .env.test uses an isolated test database and sandbox configuration. Run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-BackendRegression.ps1
```

## Manual UI smoke test

- Sign in as administrator and verify all six sidebar links. Use only development test records for state-changing operations.
- Movies: add a disposable draft, edit price and publish, mark unavailable, archive using confirmation. Check the admin list and public catalogue API.
- Customers: search for a disposable account, view its details and activity, suspend/reactivate with reasons, revoke sessions.
- Wallets: inspect a disposable wallet, suspend/reactivate with reasons and verify balance remains unchanged.
- Transactions: search reference, apply type/status filters, navigate pagination and view a transaction; no write controls.
- Verify responsive layout at 390px with the side menu and horizontally scrollable tables.
- Sign out. Confirm anonymous routes redirect to login and a customer cannot access any admin page.

## Session and production notes

Access/refresh tokens remain in memory. Reloading or opening a new tab requires signing in again. Only safe GET requests are automatically replayed after token refresh; write requests are never automatically repeated. A failed or uncertain action triggers an explicit error and data refresh. Server authorization is authoritative; browser guards do not replace it. Persistent HttpOnly-cookie authentication and production deployment security remain later work.

OPay remains in sandbox until production-readiness checks are complete; this package adds no gateway integration and does not use live credentials. Paystack and Monnify remain deferred.

## Git

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app
git status
git add frontend
git diff --cached --stat
git diff --cached --check
git diff --cached --name-only
git commit -m "feat: add admin movie customer wallet and transaction interfaces"
git push origin main
git status
git log -1 --oneline
```
