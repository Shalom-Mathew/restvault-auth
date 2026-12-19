"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Moon, ShieldCheck, Sun } from "lucide-react";
import { redact, type ApiCall } from "@/lib/auth";

// Dark (default) / light switch. Icon-only, so page tests that look up buttons by
// their text never match it.
export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.dataset.theme === "light"), []);
  const toggle = () => {
    const next = !light;
    setLight(next);
    if (next) document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem("restvault_theme", next ? "light" : "dark");
    } catch {
      /* private mode */
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={light ? "Switch to dark theme" : "Switch to light theme"}
      title={light ? "Dark theme" : "Light theme"}
      className="grid place-items-center w-10 h-10 rounded-md border border-slate-700 text-slate-300 hover:text-slate-50 hover:border-slate-500"
    >
      {light ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
    </button>
  );
}

// Top bar used by every page: links plus the icon-only theme switch.
export function TopBar({ right }: { right?: React.ReactNode }) {
  return (
    <header className="w-full border-b border-slate-800/80 bg-slate-950/60 backdrop-blur">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid place-items-center w-7 h-7 rounded-md bg-emerald-500/15 text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <span>
            RestVault <span className="text-slate-400 font-normal">Auth</span>
          </span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-5 text-sm text-slate-300">
          <Link href="/status" className="hover:text-slate-50">
            Security &amp; status
          </Link>
          {right}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

// Status codes: colour plus line style, so they also read without colour:
// 2xx emerald solid, 4xx amber dashed, 5xx or unreachable rose dotted.
export function statusTone(status: number) {
  if (status >= 200 && status < 300) return "font-semibold text-emerald-300 bg-emerald-500/10 border-emerald-500/40 border-solid";
  if (status >= 400 && status < 500) return "text-amber-300 bg-amber-500/10 border-amber-500/40 border-dashed";
  return "font-semibold text-rose-300 bg-rose-500/10 border-rose-500/50 border-dotted border-2";
}

// Shows the last API call a form made: method, path, status, time and body.
export function RequestInspector({ call, hint }: { call: ApiCall | null; hint: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 text-left overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 text-xs text-slate-400">
        <span className="uppercase tracking-wider">Request inspector</span>
        {call && <span className="font-mono">{call.ms} ms</span>}
      </div>
      {call ? (
        <div className="p-4 space-y-2 animate-fade-up" key={`${call.path}-${call.ms}-${call.status}`}>
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="text-sky-300">{call.method}</span>
            <span className="text-slate-300 truncate">{call.path}</span>
            <span className={`ml-auto px-2 py-0.5 rounded border ${statusTone(call.status)}`}>
              {call.status || "ERR"}
            </span>
          </div>
          <pre className="font-mono text-xs leading-relaxed text-slate-300 whitespace-pre-wrap break-all max-h-40 overflow-auto">
            {JSON.stringify(redact(call.body), null, 2)}
          </pre>
        </div>
      ) : (
        <p className="p-4 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

// Input with a leading icon, matching across the auth pages.
export function Field({
  icon,
  trailing,
  error,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & {
  icon: React.ReactNode;
  trailing?: React.ReactNode;
  error?: string;
}) {
  return (
    <div>
      <div
        className={`flex items-center gap-3 rounded-lg border bg-slate-900/80 px-3 py-2.5 transition focus-within:border-emerald-500/60 ${
          error ? "border-rose-500/60 tone-bad" : "border-slate-700"
        }`}
      >
        <span className="text-slate-500">{icon}</span>
        <input
          {...input}
          className="bg-transparent outline-none text-slate-100 placeholder:text-slate-500 w-full text-sm"
        />
        {trailing}
      </div>
      {error && (
        <p className="text-rose-300 text-xs mt-1.5 flex items-center gap-1">
          <span aria-hidden>✕</span>
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
