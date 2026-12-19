# RestVault Auth: showcase

One command starts the whole thing on a throwaway setup and proves it works:

```
npm run showcase          # from this folder; opens http://localhost:3000
npm run showcase:check    # same, then exits 0/1 after the test suites (good for CI or a quick check)
npm run showcase:headed   # watch Chrome run the Selenium tests
```

Needs `npm install` once in `backend/`, `frontend/` and `selenium-tests/`, and ports 3000 and 5000 free.

## What it does
1. Creates a new SQLite database in the temp folder and migrates it. `backend/.env` and `prisma/dev.db` are never used.
2. Generates fresh JWT and encryption keys in memory (never written to disk).
3. Builds the front end if the source changed since the last build (about 30 s; cached after that).
4. Starts the API (5000) and web app (3000), seeds a demo account (`demo@restvault.dev` / `Demo@1234`) and a legacy AES account that gets upgraded to bcrypt.
5. Runs the API tests and the Selenium E2E tests (headless) and streams results to the **Security & status** page.
6. Ctrl+C stops everything and deletes the scratch folder.

## Tour for a reviewer (2 minutes)
1. **Home**: what it is and the stack.
2. **Create account**: live password rules; the request inspector shows the real request, status and time.
3. **Sign in**: wrong password, then "Fill in demo account". Same generic error for unknown emails.
4. **Dashboard**: session countdown, masked token, server check that guards the page, Logout.
5. **Security & status** (`/status`): 8 live probes run from the browser (bad input, duplicate email, no account probing, alg:none and tampered JWTs, 404 JSON, bcrypt cost), before/after hardening table, both test suites with timings, startup timeline, and the actual bcrypt hashes stored in the database.

## Flags
`--check` `--no-tests` `--no-e2e` `--headed` `--no-open` `--rebuild`

## Static replay (GitHub Pages)
`docs/` is a self-contained replay of one recorded run: sign-up, sign-in, dashboard, the security probes, both test suites and startup timings, all from real responses (tokens masked, throwaway accounts only). No server needed; publish `docs/` with GitHub Pages ("Deploy from a branch", folder `/docs`).

To re-record: run `npm run showcase`, then in a second terminal `npm run record:replay` (writes `docs/recording.js`).
