import Link from "next/link";
import { ArrowRight, KeyRound, Lock, ShieldCheck, Timer, ServerCog, Database, MonitorSmartphone } from "lucide-react";
import { TopBar } from "@/components/ui";

const FEATURES = [
  {
    icon: Lock,
    title: "Hashed, never stored",
    text: "Passwords are bcrypt-hashed (cost 10). Accounts from the old reversible-encryption scheme are upgraded on their next sign-in.",
  },
  {
    icon: KeyRound,
    title: "Token sessions",
    text: "Sign-in returns a 1-hour JWT. Protected pages ask the server to verify it before they render anything.",
  },
  {
    icon: ShieldCheck,
    title: "Fails safely",
    text: "Bad input gets a clean 400 with a message, unknown routes a JSON 404, and no stack trace ever reaches the client.",
  },
  {
    icon: Timer,
    title: "Tested end to end",
    text: "API tests hit the real app and database; Selenium drives Chrome through sign-up, sign-in and logout.",
  },
];

const TOUR = [
  ["Create an account", "Watch the password rules tick off, then see the real request in the inspector.", "/signup"],
  ["Sign in", "Try a wrong password, then the right one. Both answers show status code and time.", "/signin"],
  ["Open the dashboard", "A live session timer and the server check that guards the page.", "/dashboard"],
  ["Run the security probes", "Eight live attacks and edge cases against the API, with results in about a second.", "/status"],
] as const;

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col bg-grid">
      <TopBar
        right={
          <>
            <Link href="/signin" className="hover:text-slate-50">
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-md bg-emerald-500 text-slate-950 font-semibold px-3 py-1.5 hover:bg-emerald-400"
            >
              Create account
            </Link>
          </>
        }
      />

      <main id="main" className="flex-1">
        <section className="max-w-6xl mx-auto px-5 pt-20 pb-14 text-center animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Auth service for RestVault, a cemetery-records
            platform
          </span>
          <h1 className="mt-6 text-4xl md:text-6xl font-semibold tracking-tight">
            Sign-in you can{" "}
            <span className="text-emerald-400 underline decoration-emerald-500/40 decoration-2 underline-offset-8">inspect</span>.
          </h1>
          <p className="mt-5 max-w-2xl mx-auto text-lg text-slate-300">
            A full-stack login system: Next.js front end, Express API, Prisma with SQLite. Every form shows the real
            request it sends, and a live panel proves each security property against the running server.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold px-5 py-3 hover:bg-emerald-400"
            >
              Create an account <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/status"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-5 py-3 hover:border-emerald-500/60"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" /> See security &amp; test results
            </Link>
          </div>
        </section>

        {/* Architecture strip */}
        <section className="max-w-4xl mx-auto px-5 pb-14">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 text-sm">
            {[
              { icon: MonitorSmartphone, name: "Next.js 15 · React 19", sub: "port 3000" },
              { icon: ServerCog, name: "Express 5 API", sub: "bcrypt · JWT · port 5000" },
              { icon: Database, name: "Prisma 6 · SQLite", sub: "users table" },
            ].map(({ icon: Icon, name, sub }, i, arr) => (
              <div key={name} className="flex-1 flex items-center gap-3">
                <div className="flex-1 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 flex items-center gap-3">
                  <Icon className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-medium">{name}</div>
                    <div className="text-xs text-slate-400">{sub}</div>
                  </div>
                </div>
                {i < arr.length - 1 && <ArrowRight className="hidden md:block w-4 h-4 text-slate-500 shrink-0" />}
              </div>
            ))}
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-5 pb-16 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
              <Icon className="w-6 h-6 text-emerald-400" />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">{text}</p>
            </div>
          ))}
        </section>

        <section className="max-w-6xl mx-auto px-5 pb-20">
          <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-4">Two-minute tour</h2>
          <ol className="grid md:grid-cols-4 gap-4">
            {TOUR.map(([title, text, href], i) => (
              <li key={title}>
                <Link
                  href={href}
                  className="block h-full rounded-xl border border-slate-800 bg-slate-900/40 p-5 hover:border-emerald-500/50 transition"
                >
                  <span className="text-emerald-400 font-mono text-sm">0{i + 1}</span>
                  <h3 className="mt-1 font-semibold">{title}</h3>
                  <p className="mt-1 text-sm text-slate-400">{text}</p>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="py-6 text-center text-xs text-slate-500 border-t border-slate-800">
        RestVault Auth · demo build · runs on throwaway secrets and a scratch database
      </footer>
    </div>
  );
}
