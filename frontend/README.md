# Movie Rental frontend — Lessons 41–43

React 19, React Router 7, Vite 8, Tailwind CSS 4, Axios, Recharts, Lucide React, React Hot Toast and Playwright. Source is ESM JavaScript and JSX. This is a frontend-only module for the existing Express/Mongoose API. No backend credentials are included.

## Windows PowerShell quick start

From the repository root, make sure the existing frontend directory only contains placeholder files before copying the supplied frontend folder. If it already contains actual source or a package.json, back it up and merge deliberately instead of overwriting it.

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Start the existing backend in its own terminal:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\backend
npm run dev
```

Start the frontend in another terminal:

```powershell
cd C:\Users\Collins\Documents\Projects\movie-rental-app\frontend
npm run dev
```

Open http://localhost:5173. Vite forwards /api requests to http://localhost:5000. You do not need an additional .env file for local development.

## API contract

| Method | Path (relative to /api/v1) | Purpose |
|---|---|---|
| POST | /auth/login | email, password -> accessToken, refreshToken, user |
| POST | /auth/register | firstName, lastName, email, optional phone, password, confirmPassword |
| GET | /auth/me | Verify authenticated profile |
| POST | /auth/refresh | refreshToken -> rotated accessToken and refreshToken |
| POST | /auth/logout | Bearer access token, no body |
| GET | /admin/dashboard | Admin dashboard metrics and recent activity |
| GET | /admin/dashboard/customer-growth?months=12 | Monthly customer growth |
| GET | /wallet/balance | Customer wallet summary |

The API must return its existing success/data envelopes. The frontend shows kobo-denominated amounts in NGN and dates in Africa/Lagos time. Reports use existing server-defined totals, not frontend-calculated revenue or fabricated fallback data.

## Session behavior

Access and refresh tokens are stored in memory, never localStorage or sessionStorage. Reloading the page or opening a new tab requires signing in again. Concurrent expired-token GET requests share one refresh; financial writes are not automatically retried. Server logout is requested; if the request fails, the UI clears the local session and reports that server revocation could not be confirmed. Frontend route checks are not a substitute for backend authorization.

## Browser tests

The Playwright suite uses a simulated API, not your Atlas database or payment gateway. It tests anonymous protection, admin sign-in/dashboard/account/logout, invalid login, registration confirmation, customer role restriction, concurrent refresh, failed refresh, and mobile navigation. Local browser installation uses npx playwright install chromium; any existing backend or frontend on ports 5000/5173 is unaffected because browser tests launch Vite on port 5174.

## Live verification

1. Sign in with your existing admin01@example.com account and verify live dashboard values against the backend.
2. Refresh the data and navigate to My account.
3. Sign out and check that /admin/dashboard redirects to /login.
4. Sign in with customer01@example.com, confirm your wallet balance and try the admin route through SPA navigation, or verify backend 403 using PowerShell. A browser reload intentionally ends the in-memory session.
5. Register an explicitly disposable customer account in the development database only; registration never sends a role. Do not share tokens or credentials.
6. Resize to phone width and verify the side menu and table scrolling.

## Production notes

The Vite dev/preview proxy is not the production web server. Production hosting must serve the built SPA with history fallback and proxy /api/v1 to the HTTPS backend (or use an explicitly configured API origin and restricted CORS). Values in VITE_* variables are public. Persistent login is deferred until secure HttpOnly refresh-cookie support is implemented. Production controls and unresolved OPay settlement tests remain separate release gates.

Later lessons add the movie/customer/payment management pages and customer storefront. No unavailable pages are included as fake navigation items.
