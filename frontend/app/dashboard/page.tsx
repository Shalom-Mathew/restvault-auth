"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, FileText, MapPin, ShieldCheck, Clock, Fingerprint, Activity } from "lucide-react";
import { clearToken, fetchCurrentUser, getToken, maskToken, tokenClaims, type ApiCall, type User } from "@/lib/auth";
import { RequestInspector, TopBar } from "@/components/ui";

function useCountdown(exp?: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!exp) return null;
  const left = Math.max(0, exp * 1000 - now);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  return { text: `${m}:${s.toString().padStart(2, "0")}`, fraction: left / 3600000 };
}

export default function Dashboard() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [call, setCall] = useState<ApiCall | null>(null);
  const [token, setToken] = useState<string | null>(null);

  // Only signed-in users may see the dashboard: verify the saved token with the backend.
  useEffect(() => {
    const t = getToken();
    fetchCurrentUser()
      .then(({ user: u, call: c }) => {
        if (!u) return router.replace("/signin");
        setToken(t);
        setCall(c);
        setUser(u);
      })
      .catch(() => router.replace("/signin"));
  }, [router]);

  const claims = tokenClaims(token);
  const countdown = useCountdown(claims?.exp);

  const logout = () => {
    clearToken();
    router.push("/signin");
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-grid text-slate-400 flex items-center justify-center gap-3">
        <span className="w-4 h-4 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
        Checking your session…
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-grid">
      <TopBar />

      <main id="main" className="flex-1 w-full max-w-6xl mx-auto px-5 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8 animate-fade-up">
          <div>
            <h1 className="text-3xl font-semibold">Welcome, {user.name}</h1>
            <p className="text-slate-400 mt-1">Signed in as {user.name} ({user.email})</p>
          </div>
          <button
            onClick={logout}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-rose-500/60 hover:text-rose-300 text-sm font-medium"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>

        {/* Session facts */}
        <section className="grid md:grid-cols-3 gap-4 animate-fade-up [animation-delay:60ms]">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-400">
              <Clock className="w-4 h-4 text-emerald-400" /> Session expires in
            </div>
            <div className="mt-2 text-3xl font-mono tabular-nums">{countdown?.text ?? "–"}</div>
            <div className="mt-3 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-[width] duration-1000"
                style={{ width: `${Math.round((countdown?.fraction ?? 0) * 100)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-500">JWT signed with HS256, 1 hour lifetime.</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-400">
              <Fingerprint className="w-4 h-4 text-emerald-400" /> Your token
            </div>
            <div className="mt-2 font-mono text-sm break-all text-slate-300">{token ? maskToken(token) : "–"}</div>
            <dl className="mt-3 grid grid-cols-2 gap-1 text-xs text-slate-400">
              <dt>User id</dt>
              <dd className="font-mono text-slate-200">{claims?.userId ?? user.id}</dd>
              <dt>Issued</dt>
              <dd className="font-mono text-slate-200">
                {claims?.iat ? new Date(claims.iat * 1000).toLocaleTimeString() : "–"}
              </dd>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-400">
              <Activity className="w-4 h-4 text-emerald-400" /> Verified by the server
            </div>
            <div className="mt-2 text-3xl font-mono tabular-nums">
              {call?.ms ?? "–"}
              <span className="text-base text-slate-400"> ms</span>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              This page only renders after <code className="text-emerald-300">GET /api/auth/me</code> accepts the
              token. A missing or forged token sends you back to sign in.
            </p>
          </div>
        </section>

        <section className="mt-6 grid lg:grid-cols-[1fr_380px] gap-6 animate-fade-up [animation-delay:120ms]">
          <div>
            <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-3">RestVault roadmap</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              {[
                { icon: ShieldCheck, title: "Account & sessions", text: "Sign up, sign in, protected pages, logout.", live: true },
                { icon: FileText, title: "Record management", text: "Search, update and archive cemetery records.", live: false },
                { icon: MapPin, title: "Plot locator", text: "Find graves and free plots on a map.", live: false },
              ].map(({ icon: Icon, title, text, live }) => (
                <div key={title} className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
                  <div className="flex items-center justify-between">
                    <Icon className="w-6 h-6 text-emerald-400" />
                    <span
                      className={`text-xs uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                        live
                          ? "border-emerald-500/40 text-emerald-300 bg-emerald-500/10"
                          : "border-slate-700 text-slate-400"
                      }`}
                    >
                      {live ? "Live" : "Planned"}
                    </span>
                  </div>
                  <h3 className="mt-3 font-semibold">{title}</h3>
                  <p className="mt-1 text-sm text-slate-400">{text}</p>
                </div>
              ))}
            </div>
            <Link
              href="/status"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold px-5 py-2.5 hover:bg-emerald-400"
            >
              <ShieldCheck className="w-4 h-4" /> Open security &amp; status panel
            </Link>
          </div>
          <RequestInspector call={call} hint="" />
        </section>
      </main>
    </div>
  );
}
