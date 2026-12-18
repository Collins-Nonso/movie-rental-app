# Movie Rental frontend — Lessons 41–49

React 19, React Router 7, Vite 8, Tailwind CSS 4, Axios, Recharts, Lucide React, React Hot Toast and Playwright. This package extends the existing application without changing the backend, dependencies, or environment files.

## Upgrade from Lessons 44–46 (Windows PowerShell)

Starting checkpoint: 20a8378. Stop the frontend development server. Download the new ZIP, then run from the repository root:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app
git status
$zip = Join-Path $HOME "Downloads\Movie-Rental-Lessons-47-49.zip"
$stage = Join-Path $env:TEMP ("movie-rental-47-49-" + [guid]::NewGuid())
Expand-Archive -LiteralPath $zip -DestinationPath $stage
powershell -NoProfile -ExecutionPolicy Bypass -File "$stage\Apply-Lessons47-49.ps1" -ProjectRoot (Get-Location).Path
```

The installer checks a clean Git tree and verifies every changed file against the earlier package or the identical new file, ignoring CRLF differences. It copies only the files in the update manifest, leaving backend files, dependencies, local .env and unrelated frontend files untouched. If custom edits are detected it stops before copying; merge from the complete source in the ZIP manually instead.

## Install and test

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Frontend.ps1
```

This runs npm ci, 26 unit tests, the production build, Chromium installation, 33 automated browser tests and a production dependency audit. Browser tests use simulated API responses and never contact Atlas or OPay. Browser tests start Vite on port 5174.

Start the backend in its own terminal:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\backend
npm run dev
```

Start frontend in another:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
npm run dev
```

Open http://localhost:5173. Vite forwards /api to http://localhost:5000. Existing proxy settings are unchanged.

## Pages

| Route | Purpose |
|---|---|
| /login | Login |
| /register | Public customer registration |
| /admin/dashboard | Existing administrator overview |
| /admin/movies | Movie management |
| /admin/customers | Customer management |
| /admin/wallets | Wallet management |
| /admin/transactions | Read-only transaction management |
| /admin/payments | Deposit and withdrawal tabs; sandbox reconciliation |
| /admin/rentals | Rental history and details |
| /admin/invoices | Invoice search and details |
| /admin/reports | Summary, daily chart, top movies, breakdowns, CSV exports |
| /admin/audit-logs | Paginated administrative audit logs |
| /admin/account | Administrator profile |
| /customer | Customer account and balance |

All admin pages use the existing role guard. No direct balance edit, deposit creation, payout creation, refund button, manual status forcing, invoice editing, rental editing or audit log mutation is exposed.

## New API contract

Paths are relative to /api/v1. Based on the earlier backend test outputs, payments and withdrawals use their reference, while rentals and invoices use MongoDB ID. Lists are paginated via page and limit. Summary and daily/top movie reports return a period object, and audit logs return period, items and pagination. The report frontend pins all detail and export requests to the same server-selected UTC period.

| Method | Path | Body/query |
|---|---|---|
| GET | /admin/payments | page, limit, search, status, provider |
| GET | /admin/payments/:reference | Deposit details |
| POST | /admin/payments/:reference/verify | reason |
| GET | /admin/withdrawals | page, limit, search, status, provider |
| GET | /admin/withdrawals/:reference | Withdrawal details |
| POST | /admin/withdrawals/:reference/verify | reason |
| GET | /admin/rentals | page, limit, status |
| GET | /admin/rentals/:id | Rental details |
| GET | /admin/invoices | page, limit, search, status |
| GET | /admin/invoices/:id | Invoice details |
| GET | /admin/reports/summary | from, to (optional UTC date pair) |
| GET | /admin/reports/daily | from, to |
| GET | /admin/reports/top-movies | from, to |
| GET | /admin/reports/export/:resource | from, to; authenticated CSV download |
| GET | /admin/audit-logs | page, limit, from, to, action |

Export resources are transactions, payments, withdrawals, rentals, and invoices. The backend is authoritative for supported filters and date range limits. Live validation is required for search on payment, withdrawal and invoice lists and audit date filtering; those query combinations were not verified directly in the earlier PowerShell output. Optional detail fields not delivered by the API display a dash rather than invented data.

Reconciliation is enabled in the frontend only when the selected record is explicitly OPay/sandbox. It submits only a reason and the existing reference; a provider-verified pending record may be settled or reversed by the backend. The frontend does not create a new payment or payout. Server environment and authorization controls remain essential. A verification failure refreshes the record and never automatically repeats the POST. CSV GETs produce audit entries and are also not automatically retried on 401.

Report values remain integer kobo until formatting. Gross rental charges are not net profit; customer wallet deposits are not rental revenue. Wallet balances are a current snapshot, not historical balances. Reports use UTC dates as provided by the API; individual record timestamps are displayed in WAT.

## Live API smoke tests

With both development servers running:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-AdminReports.ps1
```

The default mode checks access, list/detail/filter requests, report validation and matching periods, all five CSV resources, and audit log visibility. Exports create audit entries; the script does not save CSVs or print record contents. It does not run gateway verification, create payments or initiate withdrawals. Some record-dependent checks may be skipped if tables are empty.

Optional: run only in a confirmed isolated development database with the OPay sandbox configuration, without concurrent balance-changing activity:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-AdminReports.ps1 -VerifySettledSandbox
```

Type SANDBOX when prompted. The script checks the backend report environments and selects only already successful OPay sandbox records, verifies the record again, and compares the recorded wallet balance before/after. It may contact the payment provider, so do not run against production or with live credentials. No payment/payout creation is performed. Skips verification if no suitable records are present.

## Previous live checks and regression suites

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-AdminInterfaces.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-BackendRegression.ps1
```

The second command runs the existing 12 backend regression suites. Confirm backend/.env.test points to an isolated test database and sandbox configuration; enter TEST when prompted. Previous admin write smoke tests remain available with -ExerciseWrites and a confirmed development database.

## Manual UI verification

- Sign in as administrator. Open Payments, switch Deposits/Withdrawals, apply filters and inspect details. Use only a previously settled sandbox test record for explicit verification.
- Open Rentals and Invoices; inspect related IDs, charge/amount and status.
- Open Reports; load default period, change dates, review daily chart and top movies, download an approved CSV.
- Open Audit logs and confirm the export action appears. Test date and report-export action filters.
- Test mobile sidebar, horizontal scrolling and all prior interfaces; customer cannot access admin routes.

## Session and production notes

Tokens remain in memory. Reloading or opening a new tab requires signing in again. Only safe reads automatically refresh/replay after 401; verification and audited exports do not replay. Persistent HttpOnly-cookie authentication and production deployment security remain later work. Live OPay remains deferred until production-readiness testing. Paystack and Monnify remain deferred.

## Git

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app
git status
git add frontend
git diff --cached --stat
git diff --cached --check
git diff --cached --name-only
git commit -m "feat: add admin reconciliation rentals invoices reports and audit interfaces"
git push origin main
git status
git log -1 --oneline
```
