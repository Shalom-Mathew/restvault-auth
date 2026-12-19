"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FaEnvelope, FaLock, FaEye, FaEyeSlash } from "react-icons/fa";
import { KeyRound } from "lucide-react";
import { api, saveToken, type ApiCall } from "@/lib/auth";
import { Field, RequestInspector, TopBar } from "@/components/ui";

const validateEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export default function SignIn() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const [call, setCall] = useState<ApiCall | null>(null);
  const [demo, setDemo] = useState<{ email: string; password: string } | null>(null);

  // When started by the showcase launcher, offer its throwaway demo account.
  useEffect(() => {
    fetch("/api/showcase")
      .then((r) => r.json())
      .then((d) => d?.demo && setDemo(d.demo))
      .catch(() => {});
  }, []);

  const emailError = emailTouched && email && !validateEmail(email) ? "Invalid email format" : "";
  const isFormValid = validateEmail(email) && password.length >= 6;

  const handleSignIn = async () => {
    if (!isFormValid || busy) return;
    setBusy(true);
    setServerError("");
    const res = await api("/api/auth/signin", { body: { email, password } });
    setCall(res);
    setBusy(false);
    if (res.status === 200) {
      saveToken((res.body as { token: string }).token);
      router.push("/dashboard");
      return;
    }
    setServerError(
      res.status === 0
        ? "Cannot reach the server. Is the backend running?"
        : ((res.body as { message?: string })?.message ?? "Login failed"),
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-grid">
      <TopBar
        right={
          <Link href="/signup" className="hover:text-slate-50">
            Create account
          </Link>
        }
      />

      <main id="main" className="flex-1 w-full max-w-6xl mx-auto px-5 py-12 grid lg:grid-cols-[minmax(0,420px)_1fr] gap-10 items-start">
        <form
          className="rounded-2xl border border-slate-800 bg-slate-900/70 backdrop-blur p-8 shadow-2xl shadow-emerald-950/30 animate-fade-up"
          onSubmit={(e) => {
            e.preventDefault();
            handleSignIn();
          }}
          noValidate
        >
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <FaLock className="text-emerald-400 w-5 h-5" /> Sign In
          </h1>
          <p className="text-sm text-slate-400 mt-1 mb-6">Welcome back. Use your email and password.</p>

          <div className="space-y-4">
            <Field
              icon={<FaEnvelope />}
              type="email"
              placeholder="Email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setServerError("");
              }}
              onBlur={() => setEmailTouched(true)}
              error={emailError}
            />
            <Field
              icon={<FaLock />}
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setServerError("");
              }}
              trailing={
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="text-slate-500 hover:text-slate-300"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              }
            />
          </div>

          {serverError && (
            <div role="alert" className="mt-4 rounded-lg border tone-bad border-rose-500/50 bg-rose-500/10 px-3 py-2 text-sm text-rose-200 flex items-center gap-2">
              <span aria-hidden className="font-bold">✕</span>
              <span>{serverError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!isFormValid || busy}
            className="mt-6 w-full py-2.5 rounded-lg font-semibold transition bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed"
          >
            {busy ? "Checking…" : "Sign In"}
          </button>

          {demo && (
            <button
              type="button"
              onClick={() => {
                setEmail(demo.email);
                setPassword(demo.password);
                setEmailTouched(true);
                setServerError("");
              }}
              className="mt-3 w-full py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:border-emerald-500/60 hover:text-slate-50 flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" /> Fill in demo account
            </button>
          )}

          <p className="mt-6 text-sm text-slate-400 text-center">
            Don’t have an account?{" "}
            <Link href="/signup" className="text-emerald-400 hover:underline">
              Create one
            </Link>
          </p>
        </form>

        <aside className="space-y-5 animate-fade-up [animation-delay:80ms]">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
            <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wider mb-3">
              What happens when you sign in
            </h2>
            <ol className="space-y-2.5 text-sm text-slate-300 list-decimal list-inside marker:text-emerald-400">
              <li>The browser sends email and password once, over a JSON POST.</li>
              <li>
                The server compares the password with a <b>bcrypt hash</b> (cost 10). The password itself is never
                stored.
              </li>
              <li>
                Unknown email and wrong password get the <b>same answer</b>, so nobody can probe which emails exist.
              </li>
              <li>
                On success it returns a <b>JWT valid for 1 hour</b>; the dashboard checks it with{" "}
                <code className="text-emerald-300">GET /api/auth/me</code>.
              </li>
            </ol>
          </div>
          <RequestInspector call={call} hint="Submit the form to see the real request, status code and timing." />
        </aside>
      </main>
    </div>
  );
}
