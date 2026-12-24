# Movie Shop frontend — Lessons 41–57

React 19, React Router 7, Vite 8, Tailwind CSS 4, Axios, Recharts, Lucide React, React Hot Toast and Playwright. This package extends the existing application without changing the backend, dependencies, or environment files.

## Upgrade from Lessons 50–52 (Windows PowerShell)

Starting checkpoint: 892e91c. Stop the frontend development server. Download the new ZIP, then run from the repository root:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app
git status
$zip = Join-Path $HOME "Downloads\Movie-Rental-Lessons-53-55.zip"
$stage = Join-Path $env:TEMP ("movie-rental-53-55-" + [guid]::NewGuid())
Expand-Archive -LiteralPath $zip -DestinationPath $stage
powershell -NoProfile -ExecutionPolicy Bypass -File "$stage\Apply-Lessons53-55.ps1" -ProjectRoot (Get-Location).Path
```

The installer checks a clean Git tree and verifies every changed file against the earlier package or the identical new file, ignoring CRLF differences. It copies only the files in the update manifest, leaving backend files, dependencies, local .env and unrelated frontend files untouched. If custom edits are detected it stops before copying; merge from the complete source in the ZIP manually instead.

## Install and test

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Frontend.ps1
```

This runs npm ci, 47 unit tests, the production build, Chromium installation, 57 automated browser tests and a production dependency audit. Browser tests use simulated API responses and never contact Atlas or OPay. Playwright enables sandbox UI only for its intercepted test server, with a fictitious cashier domain. Browser tests start Vite on port 5174.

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
| /customer | Customer dashboard and wallet balance |
| /customer/movies | Public movie catalogue, search and genre filters |
| /customer/movies/:id | Movie details and wallet checkout |
| /customer/rentals | Customer rental library and status filter |
| /customer/rentals/:id | Rental details and access countdown |
| /customer/invoices | Customer invoice list and status filter |
| /customer/invoices/:id | Invoice details and browser print/save PDF |
| /customer/account | Customer profile |
| /customer/wallet | Balance, filtered transaction history and read-only details |
| /customer/deposits | Sandbox OPay cashier initialization and reference lookup |
| /customer/deposits/:reference | Server deposit status and explicit verification |
| /customer/withdrawals | Bank list, account verification, confirmation and history |
| /customer/withdrawals/:reference | Server withdrawal status and explicit verification |

All admin pages use the existing role guard. No direct balance edit, deposit creation, payout creation, refund button, manual status forcing, invoice editing, rental editing or audit log mutation is exposed.

## Admin API contract (Lessons 47–49)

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

Export resources are transactions, payments, withdrawals, rentals, and invoices. The backend is authoritative for supported filters and date range limits. Lessons 47–49 live tests subsequently passed on the development machine, including payment/withdrawal/invoice searches and audit date filtering. Optional detail fields not delivered by the API display a dash rather than invented data.

Reconciliation is enabled in the frontend only when the selected record is explicitly OPay/sandbox. It submits only a reason and the existing reference; a provider-verified pending record may be settled or reversed by the backend. The frontend does not create a new payment or payout. Server environment and authorization controls remain essential. A verification failure refreshes the record and never automatically repeats the POST. CSV GETs produce audit entries and are also not automatically retried on 401.

Report values remain integer kobo until formatting. Gross rental charges are not net profit; customer wallet deposits are not rental revenue. Wallet balances are a current snapshot, not historical balances. Reports use UTC dates as provided by the API; individual record timestamps are displayed in WAT.

## Admin live API smoke tests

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

## Customer API contract (Lessons 50–52)

Relative to /api/v1:

| Method | Path | Purpose |
|---|---|---|
| GET | /movies | Published/available catalogue |
| GET | /movies/:id | Movie details |
| GET | /wallet/balance | Customer wallet snapshot |
| POST | /rentals/checkout | Body: only movieId and checkoutReference |
| GET | /rentals | page, limit, optional status (active/expired) |
| GET | /rentals/:id | Customer-owned rental detail |
| GET | /invoices | page, limit, optional status (paid) |
| GET | /invoices/:id | Customer-owned invoice detail |

The API validates access, prices rentals, writes the wallet ledger atomically and creates the rental and paid invoice. Checkout confirmation re-fetches the public movie and (for new purchases) the wallet immediately before submission. The server remains authoritative; a concurrent change after the recheck cannot be prevented by the current API contract. There is no gateway charge, manual wallet credit or withdrawal. The browser never auto-replays checkout.

A non-secret UUID reference, movie ID and quote are saved in sessionStorage per customer/movie before submission. Credentials remain in memory. If outcome is uncertain, check My rentals and only explicitly retry the same reference. A retry may complete a previously unprocessed purchase. If the quote changes, retry is blocked; check the library/contact support with the reference. A reference survives a reload/sign-in in the same tab, but not clearing storage or closing the tab; the backend also rejects duplicate active rentals. Do not clear storage or use a new checkout reference to troubleshoot an uncertain debit.

Catalogue search/genre filtering is local to the public catalogue response; rental/invoice lists use backend pagination and status filters. The adapter accepts array, items and explicitly named list envelopes; real list response shapes and the combined page/limit queries must be verified on your machine. Missing optional fields display a dash or generic label. Actual poster URLs from the public API are displayed where available; missing/broken posters get a neutral fallback. The rental countdown uses the server endDate and the browser clock; the backend controls access and expiration. Streaming/video delivery is not implemented because the existing movie model has no video source. Invoice printing uses the browser print dialog; select Save as PDF if desired.

## Customer live tests

With both development servers running:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-CustomerInterfaces.ps1
```

The default script signs into the development admin/customer, tests catalogue, role restrictions, wallet, rental/invoice lists/details/status filters, and checkout validation without attempting a successful debit. Record-dependent checks may skip when no fixtures exist. To test cross-customer ownership, supply -OtherCustomerEmail with an existing second development customer's email.

Optional: only in an isolated development database, with a funded test customer and no concurrent wallet activity:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-CustomerInterfaces.ps1 -ExerciseCheckout
```

Type RENTAL to authorize the NGN 1.00 (100 kobo) test wallet debit. The script creates a fresh published movie, verifies the rental, invoice, transaction, retry/idempotency and duplicate-active rejection, then archives the movie. The financial records and debit are retained intentionally. There are no gateway calls. If checkout is interrupted, investigate the printed reference before repeating; do not submit a new reference for that purchase.

## Customer manual verification

- Sign in as customer; inspect Dashboard, wallet, account, movie search and genre filters.
- Select a published movie; inspect price/duration, cancel a checkout, then confirm only when you intend to rent using test funds.
- Verify My rentals (active/expired), access dates, My invoices (paid), linked details and Print invoice.
- Confirm customer/admin route separation and mobile behaviour.

## Customer wallet and OPay contract (Lessons 53–55)

Relative to /api/v1, using your earlier verified backend endpoints:

| Method | Path | Body/query |
|---|---|---|
| GET | /wallet/balance | Authenticated customer wallet |
| GET | /wallet/transactions | page, limit, optional type |
| POST | /payments/deposit | provider: OPay, amountKobo |
| GET | /payments/:reference | Customer-owned deposit |
| POST | /payments/:reference/verify | No body |
| GET | /withdrawals | page, limit |
| GET | /withdrawals/banks | Supported banks, explicit user request |
| POST | /withdrawals/verify-account | bankCode, accountNumber |
| POST | /withdrawals | bankCode, accountNumber, amountKobo, idempotencyKey |
| GET | /withdrawals/:reference | Customer-owned withdrawal |
| POST | /withdrawals/:reference/verify | No body |

The frontend accepts integer kobo only and does not create or edit the ledger directly. The deposit minimum/maximum is based on prior backend validation (NGN 100 to NGN 100,000); withdrawals are checked against the available balance, then the backend enforces its limits and fee rules. Deposit status, payout status, reversals and balance changes are server-authoritative. The frontend never treats opening or returning from a cashier as success.

The authenticated ledger is paginated, with a transaction-type filter. Pending deposits may not exist in the ledger yet. There is no new payment-list API assumption: use a saved reference or enter a known DEP reference. Withdrawal history uses its existing list endpoint. Individual records may come in direct or nested envelopes. The earlier logs show successful account verification but not its full response payload: the adapter expects accountName in data, data.beneficiary or data.account, and refuses returned mismatched bank/account values. Confirm this and the GET record envelopes during live API tests.

### Enable sandbox actions locally

All OPay customer actions are disabled by default. Read-only wallet and record lookup continue to work. First start the backend and confirm its existing OPay pay-in AND payout environments are sandbox. Run the live script below with -SandboxProviderChecks to confirm both server report fields. Do not use live credentials.

Open or create frontend/.env.local without replacing unrelated settings:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
code .env.local
```

Add these values, replacing the example origin with the exact HTTPS sandbox cashier origin approved for your merchant integration. Do not use the fictitious example origin for real testing.

```dotenv
VITE_OPAY_SANDBOX_ENABLED=true
VITE_OPAY_CHECKOUT_ORIGINS=https://your-authorized-sandbox-cashier-host
```

Only exact approved HTTPS origins are accepted for cashier links, not paths, wildcard domains, URLs with credentials, or non-HTTPS. Get the origin from your existing authorized OPay sandbox configuration or the checkoutUrl from an already-created sandbox order. Never publish a checkout URL, token, account number, or API secret. Restart Vite after changing the local file. The local file is ignored by Git. The flag is an opt-in UI configuration and is NOT a server-side environment/security check; both backend merchant configurations MUST also be sandbox. Explicitly production-marked records cannot be verified from these customer interfaces. Some legacy deposit responses omit environment; those rely on your confirmed sandbox backend.

### Customer payment safety and recovery

- A user must confirm before initializing a deposit or submitting a withdrawal. A cashier opens only via an explicit link in a new tab.
- No POST requests are automatically replayed. A local, account-scoped marker (UUID, amount, reference) is written before financial initiation and preserved across reloads. Web Locks prevent simultaneous initiation from same-origin browser tabs where supported. If locking/storage is unavailable, writes fail closed.
- The deposit backend's initiation contract does not accept a client idempotency key. If the response is lost the local marker blocks further initiation until the outcome is investigated. The local UUID is not a server deposit reference. Save the actual DEP reference when available. A checkout URL is not persisted; if the server GET does not return it after reload, use support/status lookup rather than creating a duplicate order.
- Withdrawal retry uses exactly the same original key, amount and beneficiary while the form remains open. The full bank account and beneficiary name remain only in transient component memory, never in browser storage. After navigating away/reloading, use withdrawal history or the saved request key to investigate; no automatic retry with a reconstructed account.
- Clear a matched saved request only after the backend reports a terminal status, or explicitly confirm with support before removing an unresolved local marker. Clearing cannot cancel or refund an operation. Browser storage/locking cannot protect different devices, cleared storage, direct APIs, or production settlement: server-side idempotency/authorization and reconciliation are essential.
- Authentication credentials remain in memory. Logout does not erase non-secret payment recovery markers; they are scoped to the original customer. No provider keys or callback secrets belong in VITE_* settings.

### Consolidated live wallet tests

Start both development servers, then from frontend:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-CustomerWallet.ps1
```

Default checks read wallet/history/details and send only denied or invalid initiation requests; no successful order or payout is initiated. Record-dependent checks can skip on an empty account. Some customer role and GET response checks are newly added and must be confirmed on your machine.

Optional sandbox provider checks (no new deposit or payout; verify previously successful sandbox records only):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-CustomerWallet.ps1 -SandboxProviderChecks
```

To additionally check a specific authorized sandbox beneficiary:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-CustomerWallet.ps1 -SandboxProviderChecks -VerifyBankAccount
```

Type SANDBOX when prompted. The script checks both server report environments before calling provider endpoints. Use only authorized sandbox bank data; the account is prompted with masked input and beneficiary details are not printed.

### Manual sandbox flow

1. Confirm backend environments and configure frontend sandbox flag and approved origin.
2. Customer > Wallet > Deposits. Enter a permitted test amount, review, cancel once, then initialize only if you intend to create a sandbox order. Open the approved cashier and complete payment using sandbox data.
3. Return to the app. Use the DEP reference and Verify with OPay. Confirm the server reports successful and the wallet credits once; repeat verification and confirm the wallet is unchanged.
4. Customer > Withdrawals. Load supported banks, select an authorized sandbox beneficiary, verify account, review the amount and confirm only if you intend to create a sandbox payout.
5. Use the WDR reference, verify status, confirm balance/ledger and recheck without making another payout. Pending/unknown/failed statuses do not imply a successful payout or an immediate refund.
6. Repeat the prior frontend and backend regression tests. Admin invoice/receipt PDF generation and video streaming remain scheduled for later lessons; no production credentials or new payment gateways are enabled here.

## Git

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app
git status
git add frontend
git diff --cached --stat
git diff --cached --check
git diff --cached --name-only
git commit -m "feat: add customer wallet OPay sandbox deposits and withdrawals"
git push origin main
git status
git log -1 --oneline
```

## Lessons 56–57 — Customer account and admin print documents

### Scope
- Customer > My account: fetch authoritative profile, edit first/last name and phone, refresh the displayed identity, and explicitly sign out all devices.
- Email, role, balance, wallet and activation are not editable. Phone clearing and password changes are not implemented because the available API evidence did not establish those contracts. Admin account remains read-only.
- Admin > Invoices or Transactions > View > Print / save invoice or transaction. A separate protected page fetches the selected record from the backend, verifies identity and integer NGN amount, and renders only that record. Browser Print / Save as PDF opens the system print dialog; choose Save as PDF for a local PDF. No PDF library, tax fields, business registration numbers or new APIs are introduced.
- A pending/failed transaction is a transaction record, not a receipt or proof of payment. A successful wallet ledger debit is not proof of external bank payout. Existing customer invoice printing is unchanged. No payment/payout records, provider config, backend files, secrets, local request markers or environment files are changed.

### Existing API contracts used

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /auth/me | Current authenticated profile |
| PATCH | /users/me | Allowlisted changed firstName, lastName, phone |
| POST | /auth/logout-all | Revoke all current account sessions |
| GET | /admin/invoices/:id | Admin invoice document |
| GET | /admin/transactions/:id | Admin wallet transaction document |

A successful profile PATCH is followed by GET /auth/me; a failed/uncertain write is not replayed. Refresh before trying again. Logout-all requires confirmation; if the server cannot confirm revocation, local sign-out still occurs with an explicit warning. Auth credentials remain in memory. Document print previews contain existing customer/transaction information; treat saved PDFs as confidential.

### Local tests

From frontend (backend running in development):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Frontend.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-AccountDocuments.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-AccountDocuments.ps1 -ExerciseProfileAndSessions
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-BackendRegression.ps1
```

The optional profile/session test requires TEST confirmation and a dedicated customer; it temporarily changes the name and restores it, revokes all that customer's sessions, and confirms fresh login. It makes no payment requests. Run on isolated development data. Backend regression requires the existing isolated test database/config. The original 57 browser tests plus nine new tests are included, along with 54 unit tests. The 66 browser tests require local Chromium.

### Manual acceptance

1. Customer > My account: edit and save name/phone, refresh, verify displayed identity. Cancel an edit and verify no change. Sign out all devices only when intended.
2. Admin > Invoices > View > Print / save invoice. Verify invoice number, paid status, amount, transaction/rental links. Print / Save as PDF. Confirm PDF contains only the selected document, no sidebar or dashboard.
3. Admin > Transactions > View > Print / save transaction. Check exact status, amount and reference. Confirm pending/failed records clearly state that they are not payment proof. Save a PDF and verify its content.
4. Test at mobile width. Do not use new transactions to test printing; existing records suffice.

Git: stage only the manifest's frontend paths, review the diff, commit and push. No local secrets or environment file changes.


## Movie Shop branding and light/dark appearance

- The public-facing product name is now Movie Shop. The original cinema-ticket/play logo is in `public/movie-shop.svg`; the 32 px favicon and 180 px Apple touch icon are in `public/favicon-32.png` and `public/apple-touch-icon.png`.
- Login, registration, administrator and customer workflows use the same logo and theme toggle. The receipt and invoice headings use Movie Shop. Historic server-supplied descriptions are not rewritten.
- Click the moon/sun button to switch appearance. The non-sensitive `movie-shop:theme` preference is stored in localStorage only after an explicit selection. Until then, appearance follows the operating-system preference. The choice survives logout, navigation and reload, synchronizes across tabs, and does not persist auth credentials.
- The dark palette covers navigation, auth forms, dashboard, catalogue, wallet, forms, dialogs, tables, charts and alerts. Printable documents are always light. Reduced-motion handling and the existing layout are retained.
- The repository path/name, package name, database, JWT configuration, environment variables, backend, OPay integration and saved transaction markers are unchanged. No new package dependency is required.

### Test and acceptance

From frontend:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Frontend.ps1
```

Expected 58 unit tests and 71 browser tests. The build and unit tests passed in the packaging environment; the local browser suite must be run on a machine with Playwright Chromium available. Check the login and register pages, both dashboards, tables, dialogs and chart text in dark mode. Switch back to light mode, refresh, and confirm the preference is retained. Verify invoice and transaction print previews remain white. If the old tab icon is cached, hard-refresh (Ctrl+F5). The existing backend regression and live scripts still apply.

## Movie Shop private playback — Lessons 58–60

- Admin Movies → Media: upload a licensed MP4 (up to 512 MiB), or explicitly replace its current version.
- Customer My rentals → rental details → Watch movie: active, owned rentals only. My rentals and invoices remain unchanged.
- Watch history shows latest 50 saved viewing records, including expired rentals; expired playback is refused. Position is saved every 15 seconds while playing and on pause/end. Reopen the player after replacing media.
- Private files: `backend/private-media/` (ignored by Git; back up separately). Never expose this directory through Express static hosting, a CDN, or the web server. Original and superseded media remain private; capacity/retention and safe cleanup need a later deployment plan.
- Use same-origin `/api/v1` proxy (already configured in Vite), HTTPS in production and a persistent private volume. No separate env keys or dependency changes. MP4 container structure is checked, not full decoding, copyright, or malware scanning. Use web-optimized H.264/AAC files you have rights to distribute. This is progressive MP4 playback, not DRM, HLS or adaptive bitrate.
- Upload the video before publishing/renting a title; checkout is unchanged and does not block movies without video. The player displays an unavailable-video error when media has not been uploaded.
- New playback history is per rental and media revision. Replacing a video resets its current resume position; old versions remain in history. Concurrent progress writes use last-write-wins semantics.
- Verify with `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Lessons58-60.ps1 -Integration -Regression` (requires configured isolated backend/.env.test and installed backend dependencies).

## Media & account enhancement

- Admin Add/Edit movie: genre checkbox multi-select, poster file upload or existing URL, YouTube/Vimeo/direct HTTPS MP4/WebM trailer link. Uploaded poster takes precedence over URL; remove the upload to return to URL fallback. Draft poster bytes are admin-only, published/available poster bytes use same-origin public URL. Uploaded poster max 5 MiB; avatar max 2 MiB. Supported JPEG, PNG, WebP. Images are stored in MongoDB as bounded binary fields (not included in catalogue/profile JSON); image signatures are checked, not fully decoded or malware-scanned.
- Admin movie Media screen: MP4, AVI, 3GP, MOV, MKV, WebM, original or 720p/1080p maximum output. New non-MP4 uploads or selected conversion options require FFmpeg on backend PATH, with H.264/AAC encoding support. Conversion preserves aspect, avoids upscaling, produces MP4 and keeps the existing 512 MiB input/output cap. Original MP4 passthrough still needs browser-compatible codecs. Conversion is synchronous to upload request, up to 30 minutes; the browser waits up to 35 minutes. Do not close the page. Production needs a background job/worker, durable storage and a suitably configured proxy.
- Admin/customer account settings: first name, last name, phone, photo upload/removal. Email change is separate: current password, code sent to new email, expiry after 15 minutes, one request/minute, code bound to current session, one use. New address does not replace old until verified.
- Backend email verification uses Resend HTTP API. Configure `RESEND_API_KEY` and `MOVIE_SHOP_EMAIL_FROM` in ignored backend/.env with a verified sender. No dependency changes. With no configuration, email changes fail closed. The integration test substitutes an in-process fake sender and does not send real email.
- Top-right user button opens profile menu with account, workspace links, logout. All payment/rental access rules retained. Use licensed media/trailers and providers that allow embedding.
- Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-MediaAccount.ps1 -Integration -Regression` with an isolated backend/.env.test.

### Lessons 61–63: customer engagement

- Customer **Saved movies** has independent favourites and watchlist tabs. A published, available movie may be saved from its details page; unavailable movies are hidden from saved lists without deleting the preference.
- **Ratings and reviews** lets a customer with an active/expired, started rental create, edit, or delete one rating (1–5) and optional review (500 characters) per movie. Other customers see an anonymous aggregate and the latest 20 reviews. No email, name, account ID or wallet details are returned. This is not yet a moderation workflow.
- **Notifications** shows the latest 30 derived rental and terminal wallet ledger events from recent records. Rental expiry reminders appear within six hours. Read markers persist server-side. Updates are fetched on navigation or every minute; this is an in-app feed, not push/email or a permanent notification history.
- Routes under `/api/v1/engagement` are customer-only. No gateway requests, financial writes, or new dependencies are introduced.
- Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\frontend\scripts\Test-Lessons61-63.ps1 -Integration -Regression` from the repository root with an isolated `backend/.env.test`. Confirm each test database prompt only after checking the target. Browser tests use one worker and a 60-second timeout to reduce resource contention.

### Lessons 64–66: store operations

- Admin **System settings**: support email/hours, new-ticket availability and review submission/edit policy. Safe defaults preserve the previous customer experience. Settings writes require the current revision and a reason.
- Admin **Announcements**: publish plain-text in-app announcements to all customers or one active customer ID, with a 1–30-day lifetime. Archive announcements with a reason. Customers receive them in the existing notification feed and can mark them read.
- Admin **Review moderation**: hide/restore reviews and their contribution to ratings. Review edits do not clear hidden state; a hidden review deleted by its owner keeps a text-cleared moderation marker to prevent reposting from bypassing the hidden state.
- **Help centre / Support tickets**: customer FAQ, private categorized tickets, two-way replies, administrator queue and resolve/reopen actions. Replies use revision checks, and resolved tickets reject new replies until reopened. A conversation is limited to 50 messages. New-ticket admission also checks the number of open tickets; this is not a distributed rate limiter.
- Only the latest settings/moderation/status actor and reason are stored on records; this update does not integrate those actions into the existing central audit log. Announcements are in-app only. Review text and ticket messages remain user-generated content; support retention, reporting/escalation, notification delivery and production abuse controls require further work.
- Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\frontend\scripts\Test-Lessons64-66.ps1 -Integration -Regression` from the repository root. It invokes the existing suites. Use only an isolated test database.

## Lessons 67–69 — Runtime security, monitoring and staging

- The API restricts browser origins, applies IP and account quotas, issues request IDs and logs only bounded request metadata. Authentication and session renewal have separate quotas.
- Administrators can open **System health** to see process-local request counts, failure classes, latency and MongoDB readiness. `GET /api/v1/health` is liveness; `GET /api/v1/ready` checks database readiness and returns 503 if unavailable.
- Development defaults still use localhost and the existing Windows DNS workaround. Set `MOVIE_SHOP_DEV_ORIGINS` to comma-separated exact additional development origins if needed.
- Run from the repository root: `powershell -NoProfile -ExecutionPolicy Bypass -File .\frontend\scripts\Test-Lessons67-69.ps1 -Integration -Regression`. Integration checks require the existing isolated `backend/.env.test`. Production npm audit may halt the command if review is needed.
- Local Docker staging uses an isolated Atlas database, its own access secret, private media volume, and Nginx at `http://localhost:8080`. Follow the package's INSTALL.md. Never use a development or live database or OPay credentials. This release deliberately disables OPay and external email in staging. The Compose secrets are mounted files, not encrypted host storage.
- In-memory quotas and metrics are single-process only. This is a local staging milestone, not public production rollout, and is not a full penetration/security audit.

## Lessons 70–72 — CI and cloud preview

See [cloud deployment and recovery](../deploy/cloud/README.md). Run `frontend/scripts/Test-Lessons70-72.ps1` for the new deployment tests and existing checks. The GitHub Actions workflow performs isolated CI and publishes scanned digest-pinned images; cloud preview uses Caddy HTTPS, a free Duck DNS hostname, one permitted public IPv4, a separate demo Atlas database, and an encrypted backup/restore drill. Payment and external email remain disabled in cloud preview.
