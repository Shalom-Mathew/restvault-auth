"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FaEnvelope, FaLock, FaUser } from "react-icons/fa";
import { AiFillEye, AiFillEyeInvisible } from "react-icons/ai";
import { Check, Circle } from "lucide-react";
import { api, saveToken, type ApiCall } from "@/lib/auth";
import { Field, RequestInspector, TopBar } from "@/components/ui";

const validateEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const RULES: { label: string; test: (p: string) => boolean; message: string }[] = [
  { label: "6+ characters", test: (p) => p.length >= 6, message: "Password must be at least 6 characters long." },
  { label: "Uppercase letter", test: (p) => /[A-Z]/.test(p), message: "Include at least one uppercase letter." },
  { label: "Lowercase letter", test: (p) => /[a-z]/.test(p), message: "Include at least one lowercase letter." },
  { label: "Number", test: (p) => /[0-9]/.test(p), message: "Include at least one number." },
  { label: "Special (!@#$%^&*)", test: (p) => /[!@#$%^&*]/.test(p), message: "Include at least one special character." },
];

export default function Signup() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [call, setCall] = useState<ApiCall | null>(null);

  const emailError = email && !validateEmail(email) ? "Invalid email format" : "";
  const failedRule = RULES.find((r) => !r.test(password));
  const passwordError = password && failedRule ? failedRule.message : "";
  const confirmPasswordError = confirmPassword && confirmPassword !== password ? "Passwords do not match" : "";
  const passed = RULES.filter((r) => r.test(password)).length;

  const isFormValid =
    !!name.trim() && !!email && !!password && !!confirmPassword && !emailError && !passwordError && !confirmPasswordError;

  const handleSignup = async () => {
    if (!isFormValid || busy) return;
    setBusy(true);
    setResult(null);
    const res = await api("/api/auth/signup", { body: { name, email, password } });
    setCall(res);
    setBusy(false);
    if (res.status === 201) {
      saveToken((res.body as { token: string }).token);
      setResult({ ok: true, message: "Signup successful! Redirecting..." });
      setTimeout(() => router.push("/dashboard"), 1500);
      return;
    }
    setResult({
      ok: false,
      message:
        res.status === 0
          ? "Failed to connect to server"
          : ((res.body as { message?: string })?.message ?? "Signup failed"),
    });
  };

  const eye = (shown: boolean, toggle: () => void, label: string) => (
    <button type="button" aria-label={label} onClick={toggle} className="text-slate-500 hover:text-slate-300">
      {shown ? <AiFillEyeInvisible /> : <AiFillEye />}
    </button>
  );

  return (
    <div className="min-h-screen flex flex-col bg-grid">
      <TopBar
        right={
          <Link href="/signin" className="hover:text-slate-50">
            Sign in
          </Link>
        }
      />

      <main id="main" className="flex-1 w-full max-w-6xl mx-auto px-5 py-12 grid lg:grid-cols-[minmax(0,440px)_1fr] gap-10 items-start">
        <form
          className="rounded-2xl border border-slate-800 bg-slate-900/70 backdrop-blur p-8 shadow-2xl shadow-emerald-950/30 animate-fade-up"
          onSubmit={(e) => {
            e.preventDefault();
            handleSignup();
          }}
          noValidate
        >
          <h1 className="text-2xl font-semibold">Create your account</h1>
          <p className="text-sm text-slate-400 mt-1 mb-6">It takes a few seconds. You are signed in right after.</p>

          <div className="space-y-4">
            <Field icon={<FaUser />} type="text" placeholder="Name" autoComplete="name" value={name}
              onChange={(e) => setName(e.target.value)} />
            <Field icon={<FaEnvelope />} type="email" placeholder="Email" autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} error={emailError} />
            <Field
              icon={<FaLock />}
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={passwordError}
              trailing={eye(showPassword, () => setShowPassword(!showPassword), "Show password")}
            />

            {/* Live strength meter */}
            <div>
              <div className="flex gap-1">
                {RULES.map((r, i) => (
                  <span
                    key={r.label}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      i < passed ? (passed === RULES.length ? "bg-emerald-400" : "bg-amber-400") : "bg-slate-700"
                    }`}
                  />
                ))}
              </div>
              <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                {RULES.map((r) => {
                  const ok = r.test(password);
                  return (
                    <li key={r.label} className={`flex items-center gap-1.5 ${ok ? "text-emerald-300" : "text-slate-500"}`}>
                      {ok ? <Check className="w-3 h-3" /> : <Circle className="w-3 h-3" />} {r.label}
                    </li>
                  );
                })}
              </ul>
            </div>

            <Field
              icon={<FaLock />}
              type={showConfirmPassword ? "text" : "password"}
              placeholder="Confirm Password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={confirmPasswordError}
              trailing={eye(showConfirmPassword, () => setShowConfirmPassword(!showConfirmPassword), "Show confirmation")}
            />
          </div>

          {result && (
            <div
              role="status"
              className={`mt-4 rounded-lg border px-3 py-2 text-sm flex items-center gap-2 ${
                result.ok
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 font-medium"
                  : "tone-bad border-rose-500/50 bg-rose-500/10 text-rose-200"
              }`}
            >
              <span aria-hidden className="font-bold">{result.ok ? "✓" : "✕"}</span>
              <span>{result.message}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!isFormValid || busy}
            className="mt-6 w-full py-2.5 rounded-lg font-semibold transition bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed"
          >
            {busy ? "Creating…" : "Sign Up"}
          </button>

          <p className="mt-6 text-sm text-slate-400 text-center">
            Already have an account?{" "}
            <Link href="/signin" className="text-emerald-400 hover:underline">
              Sign in
            </Link>
          </p>
        </form>

        <aside className="space-y-5 animate-fade-up [animation-delay:80ms]">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
            <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wider mb-3">
              Checked twice: here and on the server
            </h2>
            <ul className="space-y-2.5 text-sm text-slate-300">
              <li>
                <b>In the browser:</b> email format, password rules and matching confirmation, live as you type.
              </li>
              <li>
                <b>On the server:</b> the same checks again (name, email, 6–72 character password), answered with a
                clean <code className="font-semibold text-amber-300">400</code> and a message, never a crash.
              </li>
              <li>
                <b>Storage:</b> the password is hashed with bcrypt before it touches the database. Duplicate emails are
                refused.
              </li>
            </ul>
          </div>
          <RequestInspector call={call} hint="Create an account to see the real request, status code and timing." />
        </aside>
      </main>
    </div>
  );
}
