# RestVault Auth

A full-stack authentication service: an **Express + Prisma** API with bcrypt-hashed passwords and JWT sessions, a **Next.js 15** web app, and **Selenium** end-to-end tests. One command starts the whole thing on a throwaway setup and shows, live in the browser, that the security checks pass.

**Live app:** RENDER_URL · **Recorded replay (no server):** https://restvault-auth-demo.pages.dev

![Security & status page](docs/screenshots/restvault-status-dark.jpg)

## Features

**API** (`backend/`, Express 5, Prisma 6 on SQLite)
- `POST /api/auth/signup`, `POST /api/auth/signin`, and `GET /api/auth/me` behind a Bearer JWT.
- Passwords are hashed with **bcrypt** (cost 10). Accounts from the earlier reversible-AES scheme still sign in and are re-hashed to bcrypt on their first successful login.
- Input validation returns 400, never 500. Bad JSON gets a clean 400, unknown routes get a JSON 404, and clients never see stack traces.
- **No user enumeration:** an unknown email and a wrong password give the same error, and the legacy comparison runs in constant time.
- The server refuses to start without `JWT_SECRET`, and the CORS origin is configurable.

**Web app** (`frontend/`, Next.js 15, React 19, Tailwind 4)
- Sign-up with a live password meter, and sign-in with a one-click demo account.
- A **request inspector** on both forms shows the method, path, status, time and body, with the token masked.
- A dashboard guarded by `/me`, with a session countdown, masked JWT and logout.
- **Security & status** page: 8 live probes run from your browser (validation, duplicate email, no enumeration, `alg:none` and tampered JWTs, JSON 404, bcrypt cost). It also shows a before/after hardening table, test results and the real stored hashes.
- Navy and emerald theme in dark and light, and status is never shown by colour alone.

**Tests**
- API: 8 tests (`node --test`) against the real app and a real SQLite database.
- End-to-end: 10 Selenium tests covering sign-up, duplicate email, sign-in, the logged-out redirect and logout.

## Quick start

Needs Node 20+ and Chrome (for the Selenium tests).

```powershell
cd backend;        npm install; cd ..
cd frontend;       npm install; cd ..
cd selenium-tests; npm install; cd ..
npm run showcase          # opens http://localhost:3000
```

The showcase launcher builds a scratch SQLite database in your temp folder and generates JWT and encryption keys in memory, so `backend/.env` is never read. It then seeds a demo account (`demo@restvault.dev` / `Demo@1234`), starts the API on port 5000 and the web app on port 3000, and runs both test suites, streaming the results to the status page. Press Ctrl+C to stop everything and delete the scratch data. `npm run showcase:check` does the same, then exits 0 or 1. More detail is in [SHOWCASE.md](SHOWCASE.md).

### Running the parts yourself

```powershell
cd backend
copy .env.example .env     # set JWT_SECRET
npx prisma migrate deploy
npm start                  # http://localhost:5000

cd frontend
npm run dev                # http://localhost:3000
```

## Deployment

- **Live app on Render:** `render.yaml` is a Blueprint for two free web services, `restvault-api` and `restvault-web`. Render generates `JWT_SECRET`, and you enter `CORS_ORIGIN` and `NEXT_PUBLIC_API_URL` in the dashboard. Nothing secret is committed. Free instances have no persistent disk, so the SQLite database resets on every redeploy and the demo account is re-seeded at start.
- **Static replay on Cloudflare Pages:** `docs/` is a self-contained replay of one recorded run built from real responses, with tokens masked and throwaway accounts only. `wrangler.toml` points Pages at it. To re-record, run `npm run showcase`, then `npm run record:replay` in a second terminal.

## Project layout

| Path | Purpose |
|---|---|
| `backend/` | Express API, Prisma schema and migrations, tests, `.env.example` |
| `frontend/` | Next.js web app |
| `selenium-tests/` | End-to-end tests (`BASE_URL` and `API_URL` can be overridden, `HEADLESS=1`) |
| `showcase.mjs` | One-command launcher |
| `docs/` | Static replay page |
| `render.yaml`, `wrangler.toml` | Deployment configuration |

## Tech

Node.js · Express 5 · Prisma 6 · SQLite · bcrypt · jsonwebtoken · Next.js 15 · React 19 · Tailwind CSS 4 · Selenium WebDriver

## License

MIT, see [LICENSE](LICENSE).
