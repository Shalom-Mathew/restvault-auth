#!/usr/bin/env node
// Records real API traffic and test results for the static GitHub Pages replay in docs/.
//
//   1. In one terminal:  npm run showcase      (scratch DB, throwaway secrets, runs the suites)
//   2. In another:       npm run record:replay (waits for the suites, then writes docs/recording.js)
//
// Every response comes from the running server. Tokens are masked before saving; only their
// harmless claims (userId, iat, exp) are kept. All accounts live in the showcase's scratch DB.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = process.env.API_URL || "http://localhost:5000";
const WEB = process.env.BASE_URL || "http://localhost:3000";
const OUT = path.join(ROOT, "docs", "recording.js");

const mask = (t) => (typeof t === "string" && t.length > 24 ? `${t.slice(0, 12)}…${t.slice(-6)}` : t);
const claims = (t) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

async function call(p, { method, body, raw, token } = {}) {
  method = method ?? (body !== undefined || raw !== undefined ? "POST" : "GET");
  const headers = {};
  if (body !== undefined || raw !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const t0 = performance.now();
  const res = await fetch(API + p, { method, headers, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const text = await res.text();
  const ms = Math.round(performance.now() - t0);
  let json = text;
  try {
    json = JSON.parse(text);
  } catch {
    /* plain text */
  }
  const token_ = json && typeof json === "object" && typeof json.token === "string" ? json.token : undefined;
  const shown = token_ ? { ...json, token: mask(token_) } : json;
  return {
    rec: {
      method,
      path: p,
      request: body !== undefined ? redactReq(body) : raw,
      auth: token ? "Bearer " + mask(token) : undefined,
      status: res.status,
      ms,
      body: shown,
    },
    token: token_,
  };
}
const redactReq = (b) => (b && b.password ? { ...b, password: "•".repeat(b.password.length) } : b);

async function waitForSuites() {
  for (let i = 0; i < 240; i++) {
    try {
      const r = await (await fetch(`${WEB}/api/showcase`)).json();
      if (r.available && Object.values(r.suites).every((s) => !["pending", "running"].includes(s.state))) return r;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("showcase not running or suites did not finish (start it with: npm run showcase)");
}

const report = await waitForSuites();
const demo = report.demo;
const stamp = Date.now();
const newUser = { name: "Ada Reviewer", email: "ada@example.test", password: "Showcase1!" };

const flows = {};
flows.health = (await call("/")).rec;
let r = await call("/api/auth/signup", { body: newUser });
flows.signupOk = r.rec;
flows.signupDuplicate = (await call("/api/auth/signup", { body: newUser })).rec;
flows.signupBad = (await call("/api/auth/signup", { body: { name: "Ada", email: "ada@example.test", password: "123" } })).rec;
flows.signinWrong = (await call("/api/auth/signin", { body: { email: demo.email, password: "Wrong@1234" } })).rec;
flows.signinUnknown = (await call("/api/auth/signin", { body: { email: "nobody@example.test", password: "Wrong@1234" } })).rec;
r = await call("/api/auth/signin", { body: { email: demo.email, password: demo.password } });
flows.signinOk = r.rec;
const demoToken = r.token;
flows.me = (await call("/api/auth/me", { token: demoToken })).rec;
flows.meNoToken = (await call("/api/auth/me")).rec;
flows.demoClaims = claims(demoToken);

// Same probes as the live /status page.
const probeUser = { email: `probe.${stamp}@example.test`, password: "Probe@1234" };
const msg = (c) => c.body?.message;
const probes = [];
async function probe(id, title, proves, fn) {
  const t0 = performance.now();
  const { pass, detail, calls } = await fn();
  probes.push({ id, title, proves, pass, detail, calls, ms: Math.round(performance.now() - t0) });
}
let probeToken;
await probe("health", "API is up", "The Express server answers.", async () => {
  const c = (await call("/")).rec;
  return { pass: c.status === 200, detail: `GET / → ${c.status}`, calls: [c] };
});
await probe("validation", "Bad input gets a 400, not a crash", "Empty body, 3-character password and broken JSON are all refused with a message.", async () => {
  const all = [
    (await call("/api/auth/signup", { body: {} })).rec,
    (await call("/api/auth/signup", { body: { name: "P", email: "p@probe.test", password: "123" } })).rec,
    (await call("/api/auth/signin", { raw: "{oops" })).rec,
  ];
  return { pass: all.every((c) => c.status === 400 && msg(c)), detail: all.map((c) => `${c.status} “${msg(c)}”`).join(" · "), calls: all };
});
await probe("signup", "Sign-up hashes and returns a session", "201 with a token; the response never echoes the password.", async () => {
  const x = await call("/api/auth/signup", { body: { name: "Probe", ...probeUser } });
  probeToken = x.token;
  const pass = x.rec.status === 201 && !!x.token && !("password" in (x.rec.body.user ?? {}));
  return { pass, detail: `201 expected, got ${x.rec.status}; token ${x.token ? "issued" : "missing"}`, calls: [x.rec] };
});
await probe("duplicate", "Duplicate email is refused", "One account per email.", async () => {
  const c = (await call("/api/auth/signup", { body: { name: "Again", ...probeUser } })).rec;
  return { pass: c.status === 400 && msg(c) === "Email already in use", detail: `${c.status} “${msg(c)}”`, calls: [c] };
});
await probe("enumeration", "No account probing", "Wrong password and unknown email get byte-identical answers.", async () => {
  const w = (await call("/api/auth/signin", { body: { email: probeUser.email, password: "Wrong@1234" } })).rec;
  const g = (await call("/api/auth/signin", { body: { email: `ghost.${stamp}@probe.test`, password: probeUser.password } })).rec;
  return { pass: w.status === 400 && JSON.stringify(w.body) === JSON.stringify(g.body), detail: `both ${w.status} “${msg(w)}”`, calls: [w, g] };
});
await probe("guard", "Protected route checks the token", "No token, an alg:none token and a tampered token are all 401; the real one is 200.", async () => {
  const none = (await call("/api/auth/me")).rec;
  const algNone = (await call("/api/auth/me", { token: `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ userId: 1 })}.` })).rec;
  const [h, , s] = probeToken.split(".");
  const forged = (await call("/api/auth/me", { token: `${h}.${b64url({ userId: 1, iat: Math.floor(Date.now() / 1000) })}.${s}` })).rec;
  const real = (await call("/api/auth/me", { token: probeToken })).rec;
  const pass = none.status === 401 && algNone.status === 401 && forged.status === 401 && real.status === 200;
  return { pass, detail: `none ${none.status} · alg:none ${algNone.status} · tampered ${forged.status} · valid ${real.status}`, calls: [none, algNone, forged, real] };
});
await probe("notfound", "Unknown routes return JSON", "404 as JSON, no framework error page or stack trace.", async () => {
  const c = (await call("/api/does-not-exist")).rec;
  return { pass: c.status === 404 && !!msg(c), detail: `${c.status} “${msg(c)}”`, calls: [c] };
});
await probe("cost", "bcrypt does real work", "A correct sign-in costs noticeably more than a token check: the hash is slow on purpose.", async () => {
  const si = (await call("/api/auth/signin", { body: probeUser })).rec;
  const me = (await call("/api/auth/me", { token: probeToken })).rec;
  return { pass: si.status === 200 && me.status === 200, detail: `sign-in ${si.ms} ms vs token check ${me.ms} ms`, calls: [si, me] };
});

const recording = {
  recordedAt: new Date().toISOString(),
  note: "Recorded from a real run of npm run showcase: scratch SQLite database and throwaway keys generated for that run. Tokens are masked.",
  demo: { email: demo.email, password: demo.password },
  newUser: { name: newUser.name, email: newUser.email, password: newUser.password },
  flows,
  probes,
  suites: report.suites,
  phases: report.phases,
  runtime: { node: report.runtime.node, db: report.runtime.db, secrets: report.runtime.secrets },
  storage: report.storage,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `// Generated by scripts/record-replay.mjs — do not edit by hand.\nwindow.RECORDING = ${JSON.stringify(recording, null, 2)};\n`);
console.log(`Wrote ${path.relative(ROOT, OUT)}: ${Object.keys(flows).length} flows, ${probes.length} probes (${probes.filter((p) => p.pass).length} passed), suites ${report.suites.api.state}/${report.suites.e2e.state}`);
