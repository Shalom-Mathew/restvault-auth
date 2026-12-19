#!/usr/bin/env node
// One-command showcase for RestVault Auth.
//
//   npm run showcase            start API + web app on a scratch DB, run the test suites, open the browser
//   npm run showcase:check      same, then stop and exit non-zero if any suite failed
//
// Flags: --check  --no-tests  --no-e2e  --headed (show Chrome during E2E)  --no-open  --rebuild
//
// Safety: secrets are generated fresh in memory for every launch and never written to disk.
// The database is a new SQLite file in the OS temp folder, deleted on exit.
// backend/.env and prisma/dev.db are never read or touched.

import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.join(ROOT, "backend");
const FRONTEND = path.join(ROOT, "frontend");
const SELENIUM = path.join(ROOT, "selenium-tests");

const args = new Set(process.argv.slice(2));
const CHECK = args.has("--check");
const RUN_TESTS = !args.has("--no-tests");
const RUN_E2E = RUN_TESTS && !args.has("--no-e2e");
const API_PORT = 5000;
const WEB_PORT = 3000;
const API_URL = `http://localhost:${API_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;

const DEMO = { name: "Demo Reviewer", email: "demo@restvault.dev", password: "Demo@1234" };
const LEGACY = { name: "Legacy Account", email: "legacy@restvault.dev", password: "Legacy@1234" };

const c = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = c(32), red = c(31), dim = c(2), bold = c(1), cyan = c(36);
const log = (...a) => console.log(dim(new Date().toLocaleTimeString()), ...a);

// ---------- scratch environment ----------
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "restvault-showcase-"));
const dbFile = path.join(scratch, "showcase.db");
const reportFile = path.join(scratch, "report.json");
const emptyEnv = path.join(scratch, "empty.env");
fs.writeFileSync(emptyEnv, "");

const JWT_SECRET = randomBytes(32).toString("hex");
const ENCRYPTION_SECRET = randomBytes(32).toString("hex");

const childEnv = {
  ...process.env,
  PORT: String(API_PORT),
  DATABASE_URL: `file:${dbFile.replace(/\\/g, "/")}`,
  JWT_SECRET,
  ENCRYPTION_SECRET,
  CORS_ORIGIN: WEB_URL,
  DOTENV_CONFIG_PATH: emptyEnv, // keeps dotenv in server.js away from backend/.env
  NEXT_PUBLIC_API_URL: API_URL,
  NEXT_TELEMETRY_DISABLED: "1",
  SHOWCASE_RESULTS: reportFile, // read by the web app's /api/showcase route
};

const report = {
  startedAt: new Date().toISOString(),
  phases: { migrate: {}, build: {}, backend: {}, frontend: {} },
  runtime: {
    node: process.version,
    db: "Fresh SQLite file in the temp folder, deleted when the showcase stops",
    secrets: "JWT and encryption keys generated in memory at launch (32 random bytes each), never written to disk",
    jwtFingerprint: createHash("sha256").update(JWT_SECRET).digest("hex").slice(0, 12),
  },
  demo: { email: DEMO.email, password: DEMO.password },
  storage: {},
  suites: {
    api: { state: RUN_TESTS ? "pending" : "skipped", tests: [] },
    e2e: { state: RUN_E2E ? "pending" : "skipped", tests: [] },
  },
};
// Writes the report atomically; on Windows the rename can fail while the web app is
// reading the file, so retry briefly and fall back to a direct write.
const save = () => {
  const data = JSON.stringify(report, null, 2);
  const tmp = `${reportFile}.tmp`;
  fs.writeFileSync(tmp, data);
  for (let i = 0; i < 5; i++) {
    try {
      fs.renameSync(tmp, reportFile);
      return;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try {
    fs.writeFileSync(reportFile, data);
  } catch {
    /* the next save will catch up */
  }
};
save();

// ---------- process helpers ----------
const children = new Set();

function run(label, script, scriptArgs, { cwd, env = childEnv, onLine } = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(process.execPath, [script, ...scriptArgs], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    children.add(child);
    let out = "";
    const feed = (buf) => {
      const text = buf.toString();
      out += text;
      if (onLine) text.split(/\r?\n/).filter(Boolean).forEach((l) => onLine(l, Date.now()));
    };
    child.stdout.on("data", feed);
    child.stderr.on("data", feed);
    child.on("close", (code) => {
      children.delete(child);
      resolve({ code, out, ms: Date.now() - start, label });
    });
  });
}

function startServer(label, script, scriptArgs, cwd) {
  const child = spawn(process.execPath, [script, ...scriptArgs], { cwd, env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
  children.add(child);
  let out = "";
  child.stdout.on("data", (b) => (out += b));
  child.stderr.on("data", (b) => (out += b));
  child.on("close", (code) => {
    children.delete(child);
    if (!stopping) {
      console.error(red(`\n${label} exited (code ${code}). Last output:\n`) + out.slice(-2000));
      shutdown(1);
    }
  });
  return child;
}

async function waitFor(url, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${url} did not come up within ${timeoutMs / 1000}s`);
}

const portFree = (port) =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, () => s.close(() => resolve(true)));
  });

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const ch of children) ch.kill();
  setTimeout(() => {
    try {
      fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      console.error(dim(`(could not remove ${scratch}; safe to delete by hand)`));
    }
    process.exit(code);
  }, 500);
}
process.on("SIGINT", () => {
  console.log(dim("\nStopping, removing the scratch database…"));
  shutdown(0);
});
process.on("SIGTERM", () => shutdown(0));
process.on("uncaughtException", (e) => {
  console.error(red(`\nUnexpected error: ${e.stack || e}`));
  shutdown(1);
});

// ---------- build freshness ----------
function newestMtime(p) {
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(st.mtimeMs, ...fs.readdirSync(p).map((f) => newestMtime(path.join(p, f))));
}
function buildIsFresh() {
  const marker = path.join(FRONTEND, ".next", "showcase-build.json");
  if (!fs.existsSync(path.join(FRONTEND, ".next", "BUILD_ID")) || !fs.existsSync(marker)) return false;
  const m = JSON.parse(fs.readFileSync(marker, "utf8"));
  const src = Math.max(
    ...["app", "components", "lib", "public", "next.config.ts", "package.json"]
      .map((f) => path.join(FRONTEND, f))
      .filter(fs.existsSync)
      .map(newestMtime),
  );
  return m.apiUrl === API_URL && m.builtFrom >= src;
}

// ---------- test-output parsers ----------
function parseTap(out) {
  const lines = out.split(/\r?\n/);
  const tests = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(not )?ok \d+ - (.+?)(?: # .*)?$/.exec(lines[i]);
    if (!m) continue;
    const t = { name: m[2], ok: !m[1] };
    for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); j++) {
      const d = /duration_ms: ([\d.]+)/.exec(lines[j]);
      if (d) t.ms = Number(d[1]);
      const e = /^\s+error: '?(.+?)'?$/.exec(lines[j]);
      if (e && !t.ok) t.error = e[1].slice(0, 200);
    }
    tests.push(t);
  }
  return tests;
}

async function runApiSuite() {
  const s = report.suites.api;
  s.state = "running";
  save();
  log("API tests…");
  const r = await run("api", "--test", ["--test-reporter=tap", "tests/auth.test.js"], { cwd: BACKEND });
  s.tests = parseTap(r.out);
  s.ms = r.ms;
  s.state = r.code === 0 && s.tests.length > 0 && s.tests.every((t) => t.ok) ? "passed" : "failed";
  if (s.tests.length === 0) s.note = r.out.slice(-400);
  save();
  log(`API tests: ${s.state === "passed" ? green("passed") : red("failed")} ${s.tests.filter((t) => t.ok).length}/${s.tests.length} in ${(r.ms / 1000).toFixed(1)}s`);
}

async function runE2eSuite() {
  const s = report.suites.e2e;
  s.state = "running";
  s.note = args.has("--headed") ? "Chrome runs with a visible window." : "Chrome runs headless.";
  save();
  log("Selenium E2E…");
  const env = { ...childEnv, BASE_URL: WEB_URL, API_URL };
  if (!args.has("--headed")) env.HEADLESS = "1";
  const start = Date.now();
  let failed = false;
  for (const file of ["signup.test.js", "signin.test.js"]) {
    let last = Date.now();
    const r = await run("e2e", file, [], {
      cwd: SELENIUM,
      env,
      onLine: (line, at) => {
        const m = /^(✅|❌) (.+?) - (Passed|Failed: ?(.*))$/u.exec(line.trim());
        if (!m) return;
        s.tests.push({ name: m[2], ok: m[1] === "✅", ms: at - last, ...(m[4] ? { error: m[4].slice(0, 200) } : {}) });
        last = at;
        save();
      },
    });
    if (r.code !== 0) failed = true;
  }
  s.ms = Date.now() - start;
  s.state = !failed && s.tests.length > 0 && s.tests.every((t) => t.ok) ? "passed" : "failed";
  save();
  log(`Selenium E2E: ${s.state === "passed" ? green("passed") : red("failed")} ${s.tests.filter((t) => t.ok).length}/${s.tests.length} in ${(s.ms / 1000).toFixed(1)}s`);
}

function openBrowser(url) {
  const [cmd, a] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  spawn(cmd, a, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

// ---------- main ----------
async function main() {
  console.log(bold("\nRestVault Auth · showcase\n"));
  for (const [p, name] of [[API_PORT, "API"], [WEB_PORT, "web"]]) {
    if (!(await portFree(p))) throw new Error(`Port ${p} (${name}) is already in use. Stop whatever runs there and try again.`);
  }
  for (const dir of [BACKEND, FRONTEND, ...(RUN_E2E ? [SELENIUM] : [])]) {
    if (!fs.existsSync(path.join(dir, "node_modules"))) {
      throw new Error(`Missing ${path.relative(ROOT, dir)}/node_modules. Run "npm install" in that folder first.`);
    }
  }
  log(dim(`scratch folder ${scratch}`));

  const prismaCli = path.join(BACKEND, "node_modules", "prisma", "build", "index.js");
  if (!fs.existsSync(path.join(BACKEND, "node_modules", ".prisma", "client", "index.js"))) {
    log("Generating Prisma client…");
    await run("generate", prismaCli, ["generate"], { cwd: BACKEND });
  }
  log("Creating scratch database…");
  const mig = await run("migrate", prismaCli, ["migrate", "deploy"], { cwd: BACKEND });
  if (mig.code !== 0) throw new Error(`prisma migrate deploy failed:\n${mig.out}`);
  report.phases.migrate.ms = mig.ms;
  save();

  const nextCli = path.join(FRONTEND, "node_modules", "next", "dist", "bin", "next");
  if (!args.has("--rebuild") && buildIsFresh()) {
    log("Front-end build is up to date, reusing it.");
    report.phases.build = { skipped: true, ms: 0 };
  } else {
    log("Building the front end (about a minute the first time)…");
    const srcTime = Date.now();
    const b = await run("build", nextCli, ["build"], { cwd: FRONTEND });
    if (b.code !== 0) throw new Error(`next build failed:\n${b.out.slice(-3000)}`);
    fs.writeFileSync(
      path.join(FRONTEND, ".next", "showcase-build.json"),
      JSON.stringify({ apiUrl: API_URL, builtFrom: srcTime }),
    );
    report.phases.build.ms = b.ms;
  }
  save();

  let t = Date.now();
  startServer("API", "server.js", [], BACKEND);
  await waitFor(`${API_URL}/`);
  report.phases.backend.ms = Date.now() - t;
  save();
  log(`API ready on ${cyan(API_URL)}`);

  // Seed the demo account and show a legacy (AES) account being upgraded to bcrypt.
  const seed = await fetch(`${API_URL}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(DEMO),
  });
  if (seed.status !== 201) throw new Error(`could not create the demo account (HTTP ${seed.status})`);
  process.env.DATABASE_URL = childEnv.DATABASE_URL;
  process.env.ENCRYPTION_SECRET = ENCRYPTION_SECRET;
  const { PrismaClient } = createRequire(path.join(BACKEND, "package.json"))("@prisma/client");
  const { encrypt } = await import(pathToFileURL(path.join(BACKEND, "utils", "encryption.js")).href);
  const prisma = new PrismaClient();
  try {
    const legacyStored = encrypt(LEGACY.password);
    await prisma.user.create({ data: { name: LEGACY.name, email: LEGACY.email, password: legacyStored } });
    const up = await fetch(`${API_URL}/api/auth/signin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: LEGACY.email, password: LEGACY.password }),
    });
    const after = await prisma.user.findUnique({ where: { email: LEGACY.email } });
    const demo = await prisma.user.findUnique({ where: { email: DEMO.email } });
    report.storage = {
      demoHash: demo.password,
      legacy: {
        before: `${legacyStored.slice(0, 44)}… (AES-256-CBC, reversible)`,
        after: up.status === 200 ? after.password : `upgrade failed (HTTP ${up.status})`,
      },
    };
  } finally {
    await prisma.$disconnect();
  }
  save();
  log(`Seeded demo account ${cyan(DEMO.email)} / ${cyan(DEMO.password)} and upgraded a legacy account`);

  t = Date.now();
  startServer("Web", nextCli, ["start", "-p", String(WEB_PORT)], FRONTEND);
  await waitFor(`${WEB_URL}/`);
  report.phases.frontend.ms = Date.now() - t;
  save();

  console.log(
    `\n  ${bold("Open")}      ${cyan(WEB_URL)}\n  ${bold("Status")}    ${cyan(`${WEB_URL}/status`)}\n  ${bold("Demo")}      ${DEMO.email} / ${DEMO.password}\n  ${dim("Ctrl+C stops everything and deletes the scratch database.")}\n`,
  );
  if (!CHECK && !args.has("--no-open")) openBrowser(WEB_URL);

  if (RUN_TESTS) await runApiSuite();
  if (RUN_E2E) await runE2eSuite();

  if (CHECK) {
    const ok = Object.values(report.suites).every((s) => s.state === "passed" || s.state === "skipped");
    console.log(ok ? green("\nAll suites passed.") : red("\nSome suites failed."));
    shutdown(ok ? 0 : 1);
  } else if (RUN_TESTS) {
    log(`Results are on ${cyan(`${WEB_URL}/status`)}. Still running; Ctrl+C to stop.`);
  }
}

main().catch((e) => {
  console.error(red(`\n${e.message}`));
  shutdown(1);
});
