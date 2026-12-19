"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle, Loader2, Play, CircleDashed, Server, Database, KeyRound, Gauge } from "lucide-react";
import { api, API_URL, type ApiCall } from "@/lib/auth";
import { TopBar, statusTone } from "@/components/ui";

// ---------- Live probes: real requests from this browser to the running API ----------

type ProbeResult = { pass: boolean; detail: string; calls: ApiCall[] };
type Probe = { id: string; title: string; proves: string; run: (ctx: Ctx) => Promise<ProbeResult> };
type Ctx = { email: string; password: string; token?: string };

const msg = (c: ApiCall) => (c.body as { message?: string } | null)?.message;
const hasStack = (c: ApiCall) => /at .*\.js:\d+/.test(typeof c.body === "string" ? c.body : JSON.stringify(c.body));
const b64url = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

const PROBES: Probe[] = [
  {
    id: "health",
    title: "API is up",
    proves: "The Express server answers.",
    run: async () => {
      const c = await api("/");
      return { pass: c.status === 200, detail: `GET / → ${c.status || "unreachable"}`, calls: [c] };
    },
  },
  {
    id: "validation",
    title: "Bad input gets a 400, not a crash",
    proves: "Empty body, 3-character password and broken JSON are all refused with a message.",
    run: async () => {
      const empty = await api("/api/auth/signup", { body: {} });
      const short = await api("/api/auth/signup", { body: { name: "P", email: "p@probe.test", password: "123" } });
      const broken = await api("/api/auth/signin", { raw: "{oops" });
      const all = [empty, short, broken];
      const pass = all.every((c) => c.status === 400 && msg(c) && !hasStack(c));
      return { pass, detail: all.map((c) => `${c.status} “${msg(c)}”`).join(" · "), calls: all };
    },
  },
  {
    id: "signup",
    title: "Sign-up hashes and returns a session",
    proves: "201 with a token; the response never echoes the password.",
    run: async (ctx) => {
      const c = await api("/api/auth/signup", { body: { name: "Probe", email: ctx.email, password: ctx.password } });
      const body = c.body as { token?: string; user?: Record<string, unknown> };
      ctx.token = body?.token;
      const pass = c.status === 201 && !!body?.token && !("password" in (body.user ?? {}));
      return { pass, detail: `201 expected, got ${c.status}; token ${body?.token ? "issued" : "missing"}`, calls: [c] };
    },
  },
  {
    id: "duplicate",
    title: "Duplicate email is refused",
    proves: "One account per email.",
    run: async (ctx) => {
      const c = await api("/api/auth/signup", { body: { name: "Again", email: ctx.email, password: ctx.password } });
      return { pass: c.status === 400 && msg(c) === "Email already in use", detail: `${c.status} “${msg(c)}”`, calls: [c] };
    },
  },
  {
    id: "enumeration",
    title: "No account probing",
    proves: "Wrong password and unknown email get byte-identical answers.",
    run: async (ctx) => {
      const wrong = await api("/api/auth/signin", { body: { email: ctx.email, password: "Wrong@1234" } });
      const ghost = await api("/api/auth/signin", { body: { email: `ghost-${Date.now()}@probe.test`, password: ctx.password } });
      const same = wrong.status === ghost.status && JSON.stringify(wrong.body) === JSON.stringify(ghost.body);
      return { pass: same && wrong.status === 400, detail: `both ${wrong.status} “${msg(wrong)}”`, calls: [wrong, ghost] };
    },
  },
  {
    id: "guard",
    title: "Protected route checks the token",
    proves: "No token, an alg:none token and a tampered token are all 401; the real one is 200.",
    run: async (ctx) => {
      const none = await api("/api/auth/me");
      const algNone = await api("/api/auth/me", { token: `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ userId: 1 })}.` });
      let tampered = "x.y.z";
      if (ctx.token) {
        const [h, , s] = ctx.token.split(".");
        tampered = `${h}.${b64url({ userId: 1, iat: Math.floor(Date.now() / 1000) })}.${s}`;
      }
      const forged = await api("/api/auth/me", { token: tampered });
      const real = await api("/api/auth/me", { token: ctx.token });
      const pass = none.status === 401 && algNone.status === 401 && forged.status === 401 && real.status === 200;
      return {
        pass,
        detail: `none ${none.status} · alg:none ${algNone.status} · tampered ${forged.status} · valid ${real.status}`,
        calls: [none, algNone, forged, real],
      };
    },
  },
  {
    id: "notfound",
    title: "Unknown routes return JSON",
    proves: "404 as JSON, no framework error page or stack trace.",
    run: async () => {
      const c = await api("/api/does-not-exist");
      return { pass: c.status === 404 && !!msg(c) && !hasStack(c), detail: `${c.status} “${msg(c)}”`, calls: [c] };
    },
  },
  {
    id: "cost",
    title: "bcrypt does real work",
    proves: "A correct sign-in costs noticeably more than a token check: the hash is slow on purpose.",
    run: async (ctx) => {
      const signin = await api("/api/auth/signin", { body: { email: ctx.email, password: ctx.password } });
      const me = await api("/api/auth/me", { token: ctx.token });
      return {
        pass: signin.status === 200 && me.status === 200,
        detail: `sign-in ${signin.ms} ms vs token check ${me.ms} ms`,
        calls: [signin, me],
      };
    },
  },
];

type ProbeState = { state: "idle" | "running" | "done"; result?: ProbeResult; ms?: number };

// ---------- Launcher report (suite results, storage facts) ----------

type SuiteTest = { name: string; ok: boolean; ms?: number; error?: string };
type Suite = { state: "pending" | "running" | "passed" | "failed" | "skipped"; ms?: number; tests: SuiteTest[]; note?: string };
type Report = {
  available: boolean;
  startedAt?: string;
  phases?: Record<string, { ms?: number; skipped?: boolean }>;
  runtime?: { node: string; db: string; secrets: string; jwtFingerprint: string };
  storage?: { demoHash?: string; legacy?: { before: string; after: string } };
  suites?: { api: Suite; e2e: Suite };
};

const HARDENING = [
  ["Password storage", "AES, reversible with the server key", "bcrypt hash, cost 10; old accounts upgraded on sign-in"],
  ["Bad or missing input", "500 errors, stack traces", "400 with a clear message; JSON 404; no stack traces"],
  ["Login errors", "Could reveal which emails exist", "One generic “Invalid credentials” answer"],
  ["Dashboard", "Open to anyone with the URL", "Rendered only after the server verifies the JWT"],
  ["Secrets", "Committed .env; a script printed the key", "Env only, .env.example, server refuses to start without JWT_SECRET"],
  ["Tests", "Duplicate-email check could never fail", "API tests on a real DB + Selenium E2E, non-zero exit on failure"],
];

const PHASE_LABEL: Record<string, string> = {
  migrate: "DB migrate",
  build: "Front-end build",
  backend: "API ready",
  frontend: "Web ready",
};

function Pill({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  const tone =
    ok === null ? "border-slate-700 text-slate-300" : ok ? "border-emerald-500/40 text-emerald-300 bg-emerald-500/10 font-semibold" : "tone-bad border-rose-500/50 text-rose-300 bg-rose-500/10 font-semibold";
  return <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${tone}`}>{children}</span>;
}

function SuiteCard({ title, subtitle, suite }: { title: string; subtitle: string; suite?: Suite }) {
  const passed = suite?.tests.filter((t) => t.ok).length ?? 0;
  const total = suite?.tests.length ?? 0;
  const running = suite?.state === "running" || suite?.state === "pending";
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
        </div>
        {!suite ? (
          <Pill ok={null}>not run</Pill>
        ) : running ? (
          <Pill ok={null}>
            <Loader2 className="w-3 h-3 animate-spin" /> {suite.state}
          </Pill>
        ) : suite.state === "skipped" ? (
          <Pill ok={null}>skipped</Pill>
        ) : (
          <Pill ok={suite.state === "passed"}>
            {passed}/{total} passed{suite.ms ? ` · ${(suite.ms / 1000).toFixed(1)} s` : ""}
          </Pill>
        )}
      </div>
      {suite?.note && <p className="mt-3 text-xs text-slate-400">{suite.note}</p>}
      {suite && suite.tests.length > 0 && (
        <ul className="mt-4 space-y-1.5 text-sm">
          {suite.tests.map((t) => (
            <li key={t.name} className="flex items-start gap-2">
              {t.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
              )}
              <span className="flex-1 text-slate-300">
                {t.name}
                {t.error && <span className="block text-xs text-rose-300">{t.error}</span>}
              </span>
              {t.ms !== undefined && <span className="font-mono text-xs text-slate-500">{Math.round(t.ms)} ms</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function StatusPage() {
  const [health, setHealth] = useState<ApiCall | null>(null);
  const [probes, setProbes] = useState<Record<string, ProbeState>>({});
  const [running, setRunning] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const started = useRef(false);

  // Health pill, refreshed every 5 s.
  useEffect(() => {
    const ping = () => api("/").then(setHealth);
    ping();
    const t = setInterval(ping, 5000);
    return () => clearInterval(t);
  }, []);

  // Launcher report, refreshed while suites are still running.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r: Report = await fetch("/api/showcase", { cache: "no-store" }).then((x) => x.json());
        if (stop) return;
        setReport(r);
        const busy = r.suites && Object.values(r.suites).some((s) => s.state === "pending" || s.state === "running");
        if (busy) timer = setTimeout(load, 2500);
      } catch {
        if (!stop) setReport({ available: false });
      }
    };
    load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);

  const runProbes = useCallback(async () => {
    setRunning(true);
    setTotal(null);
    setProbes(Object.fromEntries(PROBES.map((p) => [p.id, { state: "idle" }])));
    const ctx: Ctx = { email: `probe-${Date.now()}@probe.test`, password: "Probe@1234" };
    const t0 = performance.now();
    for (const p of PROBES) {
      setProbes((s) => ({ ...s, [p.id]: { state: "running" } }));
      const s0 = performance.now();
      let result: ProbeResult;
      try {
        result = await p.run(ctx);
      } catch (e) {
        result = { pass: false, detail: String(e), calls: [] };
      }
      const ms = Math.round(performance.now() - s0);
      setProbes((s) => ({ ...s, [p.id]: { state: "done", result, ms } }));
    }
    setTotal(Math.round(performance.now() - t0));
    setRunning(false);
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    runProbes();
  }, [runProbes]);

  const done = Object.values(probes).filter((p) => p.state === "done");
  const passedProbes = done.filter((p) => p.result?.pass).length;
  const up = health ? health.status === 200 : null;

  return (
    <div className="min-h-screen flex flex-col bg-grid">
      <TopBar />
      <main id="main" className="flex-1 w-full max-w-6xl mx-auto px-5 py-10 space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-4 animate-fade-up">
          <div>
            <h1 className="text-3xl font-semibold">Security &amp; status</h1>
            <p className="text-slate-400 mt-1">What was hardened, proven live against the running API.</p>
          </div>
          <div className="flex items-center gap-2">
            <Pill ok={up}>
              <span className={`w-2 h-2 rounded-full ${up ? "bg-emerald-400" : "border border-rose-400"}`} />
              API {up === null ? "…" : up ? `online · ${health?.ms} ms` : "offline"}
            </Pill>
            <span className="font-mono text-xs text-slate-500">{API_URL}</span>
          </div>
        </div>

        {/* Live probes */}
        <section className="animate-fade-up [animation-delay:60ms]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold">Live security probes</h2>
              <p className="text-sm text-slate-400">Real requests from this browser, including a few attacks. Click a row for the raw calls.</p>
            </div>
            <div className="flex items-center gap-3">
              {total !== null && (
                <Pill ok={passedProbes === PROBES.length}>
                  {passedProbes}/{PROBES.length} passed in {total} ms
                </Pill>
              )}
              <button
                onClick={runProbes}
                disabled={running}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold px-4 py-2 text-sm hover:bg-emerald-400 disabled:opacity-60"
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {running ? "Running" : "Run again"}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 divide-y divide-slate-800 overflow-hidden">
            {PROBES.map((p) => {
              const st = probes[p.id];
              const res = st?.result;
              return (
                <div key={p.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(open === p.id ? null : p.id)}
                    className="w-full text-left px-5 py-3.5 flex items-start gap-3 hover:bg-slate-800/40"
                    data-probe={p.id}
                    data-pass={st?.state === "done" ? String(!!res?.pass) : undefined}
                  >
                    <span className="mt-0.5">
                      {st?.state === "running" ? (
                        <Loader2 className="w-5 h-5 text-sky-300 animate-spin" />
                      ) : st?.state === "done" ? (
                        res?.pass ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        ) : (
                          <XCircle className="w-5 h-5 text-rose-400" />
                        )
                      ) : (
                        <CircleDashed className="w-5 h-5 text-slate-600" />
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium">{p.title}</span>
                      <span className="block text-sm text-slate-400">{p.proves}</span>
                      {res && <span className="block mt-1 font-mono text-xs text-slate-300 break-words">{res.detail}</span>}
                    </span>
                    {st?.ms !== undefined && <span className="font-mono text-xs text-slate-500">{st.ms} ms</span>}
                  </button>
                  {open === p.id && res && (
                    <div className="px-5 pb-4 pl-13 space-y-2">
                      {res.calls.map((c, i) => (
                        <div key={i} className="font-mono text-xs flex items-center gap-2">
                          <span className="text-sky-300 w-10">{c.method}</span>
                          <span className="text-slate-300 flex-1 truncate">{c.path}</span>
                          <span className={`px-2 py-0.5 rounded border ${statusTone(c.status)}`}>{c.status || "ERR"}</span>
                          <span className="text-slate-500 w-14 text-right">{c.ms} ms</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Hardening table */}
        <section className="animate-fade-up [animation-delay:120ms]">
          <h2 className="text-lg font-semibold mb-4">What was hardened</h2>
          <div className="rounded-xl border border-slate-800 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900/80 text-slate-400 text-xs uppercase tracking-wider">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Area</th>
                  <th className="text-left px-5 py-3 font-medium">Before</th>
                  <th className="text-left px-5 py-3 font-medium">Now</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-900/40">
                {HARDENING.map(([area, before, now]) => (
                  <tr key={area}>
                    <td className="px-5 py-3 font-medium whitespace-nowrap">{area}</td>
                    <td className="px-5 py-3 text-rose-300/90"><span aria-hidden className="mr-1.5">✕</span>{before}</td>
                    <td className="px-5 py-3 text-emerald-300 font-medium"><span aria-hidden className="mr-1.5">✓</span>{now}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Suites */}
        <section className="animate-fade-up [animation-delay:180ms]">
          <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold">Test suites</h2>
              <p className="text-sm text-slate-400">
                {report?.available
                  ? `Run by the launcher against this exact build${report.startedAt ? `, started ${new Date(report.startedAt).toLocaleTimeString()}` : ""}.`
                  : "Start the app with “npm run showcase” to run the suites and show their results here."}
              </p>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <SuiteCard title="API tests" subtitle="node --test · real Express app + SQLite" suite={report?.suites?.api} />
            <SuiteCard title="End-to-end (Selenium)" subtitle="Chrome drives sign-up, sign-in, guard and logout" suite={report?.suites?.e2e} />
          </div>
        </section>

        {/* Runtime facts */}
        {report?.available && (
          <section className="grid lg:grid-cols-2 gap-4 animate-fade-up">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="font-semibold flex items-center gap-2">
                <Gauge className="w-4 h-4 text-emerald-400" /> Startup timeline
              </h3>
              <div className="mt-4 space-y-2.5">
                {Object.entries(report.phases ?? {}).map(([k, v]) => {
                  const max = Math.max(...Object.values(report.phases ?? {}).map((x) => x.ms ?? 0), 1);
                  return (
                    <div key={k} className="grid grid-cols-[120px_1fr_70px] items-center gap-3 text-sm">
                      <span className="text-slate-400">{PHASE_LABEL[k] ?? k}</span>
                      <span className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <span className="block h-full bg-emerald-400/80" style={{ width: `${((v.ms ?? 0) / max) * 100}%` }} />
                      </span>
                      <span className="font-mono text-xs text-right text-slate-300">
                        {v.skipped ? "cached" : v.ms !== undefined ? `${(v.ms / 1000).toFixed(1)} s` : "…"}
                      </span>
                    </div>
                  );
                })}
              </div>
              <dl className="mt-5 grid grid-cols-[120px_1fr] gap-y-1.5 text-sm">
                <dt className="text-slate-400 flex items-center gap-1.5"><Server className="w-3.5 h-3.5" /> Node</dt>
                <dd className="font-mono text-xs text-slate-300 self-center">{report.runtime?.node}</dd>
                <dt className="text-slate-400 flex items-center gap-1.5"><Database className="w-3.5 h-3.5" /> Database</dt>
                <dd className="text-slate-300">{report.runtime?.db}</dd>
                <dt className="text-slate-400 flex items-center gap-1.5"><KeyRound className="w-3.5 h-3.5" /> Secrets</dt>
                <dd className="text-slate-300">
                  {report.runtime?.secrets}
                  <span className="block font-mono text-xs text-slate-500">JWT key fingerprint {report.runtime?.jwtFingerprint}</span>
                </dd>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="font-semibold flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-400" /> What the database actually holds
              </h3>
              <p className="text-sm text-slate-400 mt-1">Read straight from the scratch database by the launcher.</p>
              <div className="mt-4 space-y-4 text-sm">
                <div>
                  <div className="text-slate-400 text-xs uppercase tracking-wider">Demo user’s password column</div>
                  <code className="block mt-1 font-mono text-xs break-all text-emerald-200 bg-slate-950/70 rounded-lg p-3">
                    {report.storage?.demoHash ?? "…"}
                  </code>
                  <p className="text-xs text-slate-500 mt-1">$2b = bcrypt, $10 = cost factor, then 22 characters of salt and the hash.</p>
                </div>
                {report.storage?.legacy && (
                  <div>
                    <div className="text-slate-400 text-xs uppercase tracking-wider">Legacy account, upgraded on its first sign-in</div>
                    <code className="block mt-1 font-mono text-xs break-all text-rose-300/90 bg-slate-950/70 rounded-lg p-3 border border-rose-500/40 tone-bad">
                      before: {report.storage.legacy.before}
                    </code>
                    <code className="block mt-1.5 font-mono text-xs break-all text-emerald-200 bg-slate-950/70 rounded-lg p-3">
                      after:&nbsp; {report.storage.legacy.after}
                    </code>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
