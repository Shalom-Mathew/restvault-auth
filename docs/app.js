// RestVault Auth: client-side replay of a recorded run (data in recording.js).
(() => {
  "use strict";
  const R = window.RECORDING;
  const $app = document.getElementById("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // ---------- icons (lucide-style strokes) ----------
  const P = {
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 12 0v1"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    check: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
    x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    idle: '<circle cx="12" cy="12" r="10" stroke-dasharray="3 3"/>',
    play: '<path d="m7 4 13 8-13 8z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    server: '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>',
    db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    arrow: '<path d="M5 12h14M13 5l7 7-7 7"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    gauge: '<path d="M12 14l4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
    terminal: '<path d="m4 17 6-6-6-6M12 19h8"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  };
  const ic = (n, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
  document.getElementById("brand-mark").innerHTML = ic("shield");
  document.getElementById("rec-date").textContent = new Date(R.recordedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  const codeClass = (s) => (s >= 200 && s < 300 ? "s2" : s >= 400 && s < 500 ? "s4" : "s5");
  const codeTag = (s) => `<span class="code ${codeClass(s)}">${s || "ERR"}</span>`;

  // ---------- theme ----------
  const isLight = () => document.documentElement.dataset.theme === "light";
  function toggleTheme() {
    if (isLight()) delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = "light";
    try { localStorage.setItem("restvault_theme", isLight() ? "light" : "dark"); } catch (e) { /* private mode */ }
    renderNav();
  }

  // ---------- replay session (sessionStorage only) ----------
  const session = {
    get: () => { try { return JSON.parse(sessionStorage.getItem("replay_session")); } catch { return null; } },
    set: (v) => sessionStorage.setItem("replay_session", JSON.stringify(v)),
    clear: () => sessionStorage.removeItem("replay_session"),
  };

  // ---------- nav ----------
  const ROUTES = [["#/", "Home"], ["#/signup", "Sign up"], ["#/signin", "Sign in"], ["#/status", "Security & status"], ["#/live", "Run it live"]];
  function renderNav() {
    const here = location.hash || "#/";
    document.getElementById("nav").innerHTML =
      ROUTES.map(([h, t]) => `<a href="${h}" class="${here === h ? "active" : ""}">${t}</a>`).join("") +
      `<button class="icon-btn" id="theme" aria-label="${isLight() ? "Switch to dark theme" : "Switch to light theme"}" title="${isLight() ? "Dark theme" : "Light theme"}">${ic(isLight() ? "moon" : "sun")}</button>`;
    document.getElementById("theme").onclick = toggleTheme;
  }

  // ---------- request inspector ----------
  function inspector(rec, { hint = "", pending = false } = {}) {
    if (pending) return `<div class="inspector"><header><span>Request inspector · replay</span><span class="spin"></span></header><div class="body small muted">Replaying the recorded request…</div></div>`;
    if (!rec) return `<div class="inspector"><header><span>Request inspector · replay</span></header><div class="body small faint">${esc(hint)}</div></div>`;
    return `<div class="inspector fade"><header><span>Request inspector · replay</span><span class="mono">${rec.ms} ms</span></header>
      <div class="body">
        <div class="row"><span class="method">${rec.method}</span><span class="path">${esc(rec.path)}</span><span style="margin-left:auto">${codeTag(rec.status)}</span></div>
        ${rec.auth ? `<div class="sec">Authorization</div><pre>${esc(rec.auth)}</pre>` : ""}
        ${rec.request !== undefined ? `<div class="sec">Request body</div><pre>${esc(typeof rec.request === "string" ? rec.request : JSON.stringify(rec.request, null, 2))}</pre>` : ""}
        <div class="sec">Recorded response</div><pre>${esc(typeof rec.body === "string" ? rec.body : JSON.stringify(rec.body, null, 2))}</pre>
      </div></div>`;
  }
  // Waits as long as the real request took, so the replay keeps the recorded timing.
  async function replay(rec, el) {
    el.innerHTML = inspector(null, { pending: true });
    await sleep(Math.max(rec.ms, 120));
    el.innerHTML = inspector(rec);
    return rec;
  }

  // ---------- pages ----------
  function home() {
    const f = R.flows;
    return `<section class="hero fade">
      <span class="pill ok">Auth service for RestVault, a cemetery-records platform</span>
      <h1>Sign-in you can <span class="accent">inspect</span>.</h1>
      <p>A full-stack login system: Next.js front end, Express API, Prisma with SQLite. Every form shows the real request it sent, and a live panel proves each security property against the running server. This page replays one recorded run.</p>
      <div class="row" style="justify-content:center;margin-top:28px">
        <a class="btn primary" href="#/signup">Create an account ${ic("arrow")}</a>
        <a class="btn ghost" href="#/status">${ic("shield")} Security &amp; test results</a>
      </div>
    </section>
    <section class="grid g3" style="max-width:900px;margin:12px auto 40px">
      ${[["monitor", "Next.js 15 · React 19", "port 3000"], ["server", "Express 5 API", "bcrypt · JWT · port 5000"], ["db", "Prisma 6 · SQLite", "users table"]]
        .map(([i, n, s]) => `<div class="card row"><span class="accent">${ic(i, 20)}</span><div><div style="font-weight:500">${n}</div><div class="xs muted">${s}</div></div></div>`).join("")}
    </section>
    <section class="grid g4" style="margin-bottom:40px">
      ${[
        ["lock", "Hashed, never stored", "Passwords are bcrypt-hashed (cost 10). Accounts from the old reversible-encryption scheme are upgraded on their next sign-in."],
        ["key", "Token sessions", "Sign-in returns a 1-hour JWT. Protected pages ask the server to verify it before they render anything."],
        ["shield", "Fails safely", "Bad input gets a clean 400 with a message, unknown routes a JSON 404, and no stack trace ever reaches the client."],
        ["clock", "Tested end to end", `API tests ${passed(R.suites.api)} and Selenium ${passed(R.suites.e2e)} in the recorded run. Sign-in took ${f.signinOk.ms} ms, a token check ${f.me.ms} ms.`],
      ].map(([i, t, d]) => `<div class="card soft"><span class="accent">${ic(i, 22)}</span><h3 style="margin-top:12px;font-size:16px">${t}</h3><p class="small muted" style="margin:6px 0 0">${d}</p></div>`).join("")}
    </section>
    <h2 class="label" style="margin-bottom:12px">Two-minute tour</h2>
    <ol class="grid g4" style="list-style:none;padding:0;margin:0">
      ${[["Create an account", "Watch the password rules tick off, then see the recorded request and response.", "#/signup"],
         ["Sign in", "Try a wrong password, then the demo account. Same answer for unknown emails.", "#/signin"],
         ["Open the dashboard", "Session countdown and the server check that guards the page.", "#/dashboard"],
         ["Security checks", "Eight recorded probes, including forged tokens, with their real timings.", "#/status"]]
        .map(([t, d, h], i) => `<li><a class="card soft" style="display:block;height:100%;text-decoration:none" href="${h}"><span class="mono accent">0${i + 1}</span><h3 style="font-size:16px;margin-top:4px">${t}</h3><p class="small muted" style="margin:6px 0 0">${d}</p></a></li>`).join("")}
    </ol>`;
  }
  const passed = (s) => `${s.tests.filter((t) => t.ok).length}/${s.tests.length}`;

  const RULES = [
    ["6+ characters", (p) => p.length >= 6, "Password must be at least 6 characters long."],
    ["Uppercase letter", (p) => /[A-Z]/.test(p), "Include at least one uppercase letter."],
    ["Lowercase letter", (p) => /[a-z]/.test(p), "Include at least one lowercase letter."],
    ["Number", (p) => /[0-9]/.test(p), "Include at least one number."],
    ["Special (!@#$%^&*)", (p) => /[!@#$%^&*]/.test(p), "Include at least one special character."],
  ];

  function field(id, icon, type, placeholder, value = "") {
    return `<div><div class="field" id="${id}-f"><span>${ic(icon)}</span><input id="${id}" type="${type}" placeholder="${placeholder}" value="${esc(value)}" autocomplete="off" /></div><div id="${id}-e"></div></div>`;
  }

  function signup() {
    return `<div class="split">
      <form class="card fade stack" id="form" novalidate>
        <div><h1>Create your account</h1><p class="small muted" style="margin:4px 0 0">Validation runs live in your browser. Submitting replays the recorded server answer.</p></div>
        ${field("name", "user", "text", "Name")}
        ${field("email", "mail", "email", "Email")}
        ${field("password", "lock", "password", "Password")}
        <div><div class="meter" id="meter">${RULES.map(() => "<span></span>").join("")}</div><ul class="rules" id="rules"></ul></div>
        ${field("confirm", "lock", "password", "Confirm Password")}
        <div id="result"></div>
        <button class="btn primary block" id="submit" disabled>Sign Up</button>
        <div><div class="xs faint" style="margin-bottom:6px">Replay a recorded case:</div>
          <div class="row"><button type="button" class="chip" data-case="ok">New account · 201</button><button type="button" class="chip" data-case="dup">Duplicate email · 400</button><button type="button" class="chip" data-case="bad">Server-side check · 400</button></div></div>
        <p class="small muted" style="text-align:center;margin-top:18px">Already have an account? <a class="accent" href="#/signin">Sign in</a></p>
      </form>
      <aside class="stack fade">
        <div class="card soft"><div class="label" style="margin-bottom:10px">Checked twice: here and on the server</div>
          <ul class="small" style="margin:0;padding-left:18px;color:var(--n-300)">
            <li><b>In the browser:</b> email format, password rules and matching confirmation, live as you type.</li>
            <li><b>On the server:</b> the same checks again (name, email, 6–72 character password), answered with a clean <code style="color:var(--w-300)">400</code> and a message, never a crash.</li>
            <li><b>Storage:</b> bcrypt hash before the database; duplicate emails are refused.</li></ul></div>
        <div id="insp">${inspector(null, { hint: "Submit the form or pick a recorded case to see the request, status code and timing." })}</div>
      </aside></div>`;
  }

  function mountSignup() {
    const $ = (id) => document.getElementById(id);
    const err = (id, msg) => {
      $(id + "-f").classList.toggle("err", !!msg);
      $(id + "-e").innerHTML = msg ? `<div class="err-text"><span aria-hidden="true">✕</span><span>${esc(msg)}</span></div>` : "";
    };
    const check = () => {
      const name = $("name").value, email = $("email").value, pw = $("password").value, cf = $("confirm").value;
      const emailErr = email && !EMAIL_RE.test(email) ? "Invalid email format" : "";
      const failed = RULES.find((r) => !r[1](pw));
      const pwErr = pw && failed ? failed[2] : "";
      const cfErr = cf && cf !== pw ? "Passwords do not match" : "";
      err("email", emailErr); err("password", pwErr); err("confirm", cfErr);
      const n = RULES.filter((r) => r[1](pw)).length;
      [...$("meter").children].forEach((s, i) => (s.className = i < n ? (n === RULES.length ? "full" : "part") : ""));
      $("rules").innerHTML = RULES.map((r) => `<li class="${r[1](pw) ? "ok" : ""}">${r[1](pw) ? "✓" : "○"} ${r[0]}</li>`).join("");
      $("submit").disabled = !(name.trim() && email && pw && cf && !emailErr && !pwErr && !cfErr);
    };
    ["name", "email", "password", "confirm"].forEach((id) => $(id).addEventListener("input", check));
    check();
    const show = async (rec) => {
      $("result").innerHTML = "";
      $("submit").disabled = true;
      $("submit").textContent = "Creating…";
      await replay(rec, $("insp"));
      $("submit").textContent = "Sign Up";
      check();
      const ok = rec.status === 201;
      $("result").innerHTML = `<div class="alert ${ok ? "ok" : "bad"} fade"><b aria-hidden="true">${ok ? "✓" : "✕"}</b><span>${ok ? "Signup successful! In the live app you are now signed in." : esc(rec.body.message)}</span></div>` +
        (ok ? `<a class="btn ghost block" style="margin-top:10px" href="#/signin">Continue to sign in with the demo account ${ic("arrow")}</a>` : "");
    };
    const fill = (u, pw) => { $("name").value = u.name; $("email").value = u.email; $("password").value = pw; $("confirm").value = pw; check(); };
    $("form").addEventListener("submit", (e) => {
      e.preventDefault();
      // Same email as the recorded account → the recorded duplicate answer; anything else → the recorded 201.
      show($("email").value.trim() === R.newUser.email && sessionStorage.getItem("replay_signed_up") ? R.flows.signupDuplicate : R.flows.signupOk);
      sessionStorage.setItem("replay_signed_up", "1");
    });
    document.querySelectorAll("[data-case]").forEach((b) => (b.onclick = () => {
      const c = b.dataset.case;
      if (c === "bad") { fill({ name: "Ada", email: "ada@example.test" }, "123"); return show(R.flows.signupBad); }
      fill(R.newUser, R.newUser.password);
      show(c === "ok" ? R.flows.signupOk : R.flows.signupDuplicate);
    }));
  }

  function signin() {
    return `<div class="split">
      <form class="card fade stack" id="form" novalidate>
        <div><h1><span class="accent">${ic("lock", 20)}</span> Sign In</h1><p class="small muted" style="margin:4px 0 0">The recorded demo account: <code>${esc(R.demo.email)}</code> / <code>${esc(R.demo.password)}</code></p></div>
        ${field("email", "mail", "email", "Email")}
        ${field("password", "lock", "password", "Password")}
        <div id="result"></div>
        <button class="btn primary block" id="submit" disabled>Sign In</button>
        <button type="button" class="btn ghost block" id="demo">${ic("key")} Fill in demo account</button>
        <div><div class="xs faint" style="margin-bottom:6px">Replay a recorded case:</div>
          <div class="row"><button type="button" class="chip" data-case="wrong">Wrong password · 400</button><button type="button" class="chip" data-case="unknown">Unknown email · 400</button><button type="button" class="chip" data-case="ok">Demo account · 200</button></div></div>
        <p class="small muted" style="text-align:center;margin-top:18px">Don’t have an account? <a class="accent" href="#/signup">Create one</a></p>
      </form>
      <aside class="stack fade">
        <div class="card soft"><div class="label" style="margin-bottom:10px">What happens when you sign in</div>
          <ol class="small" style="margin:0;padding-left:18px;color:var(--n-300)">
            <li>The browser sends email and password once, over a JSON POST.</li>
            <li>The server compares the password with a <b>bcrypt hash</b> (cost 10). The password itself is never stored.</li>
            <li>Unknown email and wrong password get the <b>same answer</b>, so nobody can probe which emails exist.</li>
            <li>On success it returns a <b>JWT valid for 1 hour</b>; the dashboard checks it with <code>GET /api/auth/me</code>.</li></ol></div>
        <div id="insp">${inspector(null, { hint: "Submit the form or pick a recorded case to see the request, status code and timing." })}</div>
      </aside></div>`;
  }

  function mountSignin() {
    const $ = (id) => document.getElementById(id);
    let touched = false;
    const check = () => {
      const email = $("email").value, pw = $("password").value;
      const bad = touched && email && !EMAIL_RE.test(email);
      $("email-f").classList.toggle("err", !!bad);
      $("email-e").innerHTML = bad ? `<div class="err-text"><span aria-hidden="true">✕</span><span>Invalid email format</span></div>` : "";
      $("submit").disabled = !(EMAIL_RE.test(email) && pw.length >= 6);
    };
    $("email").addEventListener("blur", () => { touched = true; check(); });
    ["email", "password"].forEach((id) => $(id).addEventListener("input", () => { $("result").innerHTML = ""; check(); }));
    const run = async (rec) => {
      $("result").innerHTML = "";
      $("submit").disabled = true;
      $("submit").textContent = "Checking…";
      await replay(rec, $("insp"));
      $("submit").textContent = "Sign In";
      check();
      if (rec.status === 200) {
        session.set({ at: Date.now() });
        await sleep(500);
        location.hash = "#/dashboard";
      } else {
        $("result").innerHTML = `<div class="alert bad fade" role="alert"><b aria-hidden="true">✕</b><span>${esc(rec.body.message)}</span></div>`;
      }
    };
    const fill = (e, p) => { $("email").value = e; $("password").value = p; touched = true; check(); };
    $("demo").onclick = () => { fill(R.demo.email, R.demo.password); $("result").innerHTML = ""; };
    $("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const email = $("email").value.trim(), pw = $("password").value;
      // The server's answer depends only on whether the pair matches; replay the matching recording.
      run(email === R.demo.email && pw === R.demo.password ? R.flows.signinOk : email === R.demo.email ? R.flows.signinWrong : R.flows.signinUnknown);
    });
    document.querySelectorAll("[data-case]").forEach((b) => (b.onclick = () => {
      const c = b.dataset.case;
      if (c === "wrong") { fill(R.demo.email, "Wrong@1234"); return run(R.flows.signinWrong); }
      if (c === "unknown") { fill("nobody@example.test", "Wrong@1234"); return run(R.flows.signinUnknown); }
      fill(R.demo.email, R.demo.password); run(R.flows.signinOk);
    }));
  }

  let timer;
  function dashboard() {
    const s = session.get();
    if (!s) return null;
    const u = R.flows.me.body.user, c = R.flows.demoClaims, tok = R.flows.signinOk.body.token;
    return `<div class="row between fade" style="margin-bottom:28px">
        <div><h1 style="font-size:30px;font-weight:600">Welcome, ${esc(u.name)}</h1><p class="muted" style="margin:4px 0 0">Signed in as ${esc(u.name)} (${esc(u.email)})</p></div>
        <button class="btn ghost" id="logout">${ic("logout")} Logout</button></div>
      <section class="grid g3 fade">
        <div class="card"><div class="label"><span class="accent">${ic("clock")}</span> Session expires in</div><div class="big" id="cd" style="margin-top:8px">60:00</div><div class="progress"><span id="cdbar" style="width:100%"></span></div><p class="xs faint" style="margin:8px 0 0">JWT signed with HS256, 1 hour lifetime (counted from your replayed sign-in).</p></div>
        <div class="card"><div class="label"><span class="accent">${ic("key")}</span> Token (masked)</div><div class="mono small" style="margin-top:8px;word-break:break-all">${esc(tok)}</div>
          <div class="xs muted" style="margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:4px"><span>User id</span><span class="mono">${c.userId}</span><span>Lifetime</span><span class="mono">${(c.exp - c.iat) / 60} min</span></div></div>
        <div class="card"><div class="label"><span class="accent">${ic("activity")}</span> Verified by the server</div><div class="big" style="margin-top:8px">${R.flows.me.ms}<span class="small muted"> ms</span></div><p class="xs faint" style="margin:10px 0 0">The page renders only after <code>GET /api/auth/me</code> accepts the token. Without one it answers ${codeTag(R.flows.meNoToken.status)} and you go back to sign in.</p></div>
      </section>
      <section class="split wide fade" style="margin-top:24px">
        <div><div class="label" style="margin-bottom:12px">RestVault roadmap</div>
          <div class="grid g3">${[["shield", "Account & sessions", "Sign up, sign in, protected pages, logout.", true], ["file", "Record management", "Search, update and archive cemetery records.", false], ["pin", "Plot locator", "Find graves and free plots on a map.", false]]
            .map(([i, t, d, live]) => `<div class="card soft"><div class="row between"><span class="accent">${ic(i, 22)}</span><span class="badge ${live ? "live" : ""}">${live ? "✓ Live" : "Planned"}</span></div><h3 style="font-size:16px;margin-top:12px">${t}</h3><p class="small muted" style="margin:4px 0 0">${d}</p></div>`).join("")}</div>
          <a class="btn primary" style="margin-top:22px" href="#/status">${ic("shield")} Open security &amp; status panel</a></div>
        ${inspector(R.flows.me)}
      </section>`;
  }
  function mountDashboard() {
    const s = session.get();
    const tick = () => {
      const left = Math.max(0, s.at + 3600e3 - Date.now());
      const el = document.getElementById("cd");
      if (!el) return clearInterval(timer);
      el.textContent = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
      document.getElementById("cdbar").style.width = `${(left / 3600e3) * 100}%`;
    };
    tick();
    timer = setInterval(tick, 1000);
    document.getElementById("logout").onclick = () => { session.clear(); location.hash = "#/signin"; };
  }

  const HARDENING = [
    ["Password storage", "AES, reversible with the server key", "bcrypt hash, cost 10; old accounts upgraded on sign-in"],
    ["Bad or missing input", "500 errors, stack traces", "400 with a clear message; JSON 404; no stack traces"],
    ["Login errors", "Could reveal which emails exist", "One generic “Invalid credentials” answer"],
    ["Dashboard", "Open to anyone with the URL", "Rendered only after the server verifies the JWT"],
    ["Secrets", "Committed .env; a script printed the key", "Env only, .env.example, server refuses to start without JWT_SECRET"],
    ["Tests", "Duplicate-email check could never fail", "API tests on a real DB + Selenium E2E, non-zero exit on failure"],
  ];
  const PHASE = { migrate: "DB migrate", build: "Front-end build", backend: "API ready", frontend: "Web ready" };

  function suiteCard(title, sub, s) {
    const ok = s.state === "passed";
    return `<div class="card"><div class="row between" style="align-items:flex-start"><div><h3 style="font-size:16px">${title}</h3><p class="xs muted" style="margin:2px 0 0">${sub}</p></div>
      <span class="pill ${ok ? "ok" : "bad"}">${ok ? "✓" : "✕"} ${passed(s)} passed · ${(s.ms / 1000).toFixed(1)} s</span></div>
      <ul class="tests">${s.tests.map((t) => `<li><span class="${t.ok ? "mark-ok" : "mark-bad"}">${ic(t.ok ? "check" : "x", 16)}</span><span style="color:var(--n-300)">${esc(t.name)}</span><span class="mono xs faint">${Math.round(t.ms)} ms</span></li>`).join("")}</ul></div>`;
  }

  function status() {
    const ph = R.phases, max = Math.max(...Object.values(ph).map((p) => p.ms || 0), 1);
    return `<div class="row between fade" style="margin-bottom:28px"><div><h1 style="font-size:30px;font-weight:600">Security &amp; status</h1><p class="muted" style="margin:4px 0 0">What was hardened, proven against the running API, as recorded.</p></div>
        <span class="pill ok"><span class="dot"></span> API was online · ${R.flows.health.ms} ms</span></div>
      <section class="fade">
        <div class="row between" style="margin-bottom:14px"><div><h2 style="font-size:19px">Security probes</h2><p class="small muted" style="margin:2px 0 0">Real requests recorded from the live run, including a few attacks. Replayed at their recorded speed; click a row for the raw calls.</p></div>
          <div class="row"><span id="psum"></span><button class="btn primary" id="run">${ic("play")} Replay probes</button></div></div>
        <div class="list" id="probes">${R.probes.map((p) => `<div><button class="probe" data-p="${p.id}"><span class="mark-idle" id="m-${p.id}">${ic("idle", 20)}</span><span style="flex:1;min-width:0"><span class="t">${esc(p.title)}</span><span class="small muted">${esc(p.proves)}</span><span class="detail" id="d-${p.id}"></span></span><span class="mono xs faint" id="t-${p.id}"></span></button><div class="calls" id="c-${p.id}" hidden></div></div>`).join("")}</div>
      </section>
      <section class="fade" style="margin-top:40px"><h2 style="font-size:19px;margin-bottom:14px">What was hardened</h2>
        <div class="tablewrap"><table><thead><tr><th>Area</th><th>Before</th><th>Now</th></tr></thead><tbody>
        ${HARDENING.map(([a, b, n]) => `<tr><td style="font-weight:500;white-space:nowrap">${a}</td><td class="before">✕ ${b}</td><td class="now">✓ ${n}</td></tr>`).join("")}</tbody></table></div></section>
      <section class="fade" style="margin-top:40px"><h2 style="font-size:19px">Test suites</h2><p class="small muted" style="margin:2px 0 14px">Run by the showcase launcher against the same build, ${new Date(R.recordedAt).toLocaleString()}.</p>
        <div class="grid g2">${suiteCard("API tests", "node --test · real Express app + SQLite", R.suites.api)}${suiteCard("End-to-end (Selenium)", "Headless Chrome drives sign-up, sign-in, guard and logout", R.suites.e2e)}</div></section>
      <section class="grid g2 fade" style="margin-top:40px">
        <div class="card"><h3 class="row" style="font-size:16px"><span class="accent">${ic("gauge")}</span> Startup timeline</h3>
          <div class="stack" style="margin-top:16px">${Object.entries(ph).map(([k, v]) => `<div class="bar"><span class="muted">${PHASE[k] || k}</span><span class="track"><span class="fill" style="width:${((v.ms || 0) / max) * 100}%"></span></span><span class="mono xs" style="text-align:right">${v.skipped ? "cached" : (v.ms / 1000).toFixed(1) + " s"}</span></div>`).join("")}</div>
          <dl class="small" style="display:grid;grid-template-columns:110px 1fr;gap:8px;margin:20px 0 0">
            <dt class="muted">Node</dt><dd class="mono xs" style="margin:0">${esc(R.runtime.node)}</dd>
            <dt class="muted">Database</dt><dd style="margin:0">${esc(R.runtime.db)}</dd>
            <dt class="muted">Secrets</dt><dd style="margin:0">${esc(R.runtime.secrets)}</dd></dl></div>
        <div class="card"><h3 class="row" style="font-size:16px"><span class="accent">${ic("db")}</span> What the database held</h3><p class="small muted" style="margin:4px 0 0">Read from that run’s throwaway database (demo accounts only).</p>
          <div class="label" style="margin-top:16px">Demo user’s password column</div><code class="hash">${esc(R.storage.demoHash)}</code>
          <p class="xs faint" style="margin:6px 0 0">$2b = bcrypt, $10 = cost factor, then 22 characters of salt and the hash.</p>
          <div class="label" style="margin-top:16px">Legacy account, upgraded on its first sign-in</div>
          <code class="hash old">✕ before: ${esc(R.storage.legacy.before)}</code><code class="hash">✓ after:&nbsp; ${esc(R.storage.legacy.after)}</code></div>
      </section>`;
  }

  let probeRun = 0;
  function mountStatus() {
    const $ = (id) => document.getElementById(id);
    const runAll = async () => {
      const my = ++probeRun;
      $("run").disabled = true;
      $("psum").innerHTML = "";
      R.probes.forEach((p) => { $("m-" + p.id).className = "mark-idle"; $("m-" + p.id).innerHTML = ic("idle", 20); $("d-" + p.id).textContent = ""; $("t-" + p.id).textContent = ""; });
      let total = 0;
      for (const p of R.probes) {
        if (my !== probeRun || !$("m-" + p.id)) return;
        $("m-" + p.id).innerHTML = '<span class="spin"></span>';
        await sleep(p.ms);
        if (my !== probeRun || !$("m-" + p.id)) return;
        total += p.ms;
        $("m-" + p.id).className = p.pass ? "mark-ok" : "mark-bad";
        $("m-" + p.id).innerHTML = ic(p.pass ? "check" : "x", 20);
        $("d-" + p.id).textContent = p.detail;
        $("t-" + p.id).textContent = p.ms + " ms";
      }
      const n = R.probes.filter((p) => p.pass).length;
      $("psum").innerHTML = `<span class="pill ${n === R.probes.length ? "ok" : "bad"}">${n === R.probes.length ? "✓" : "✕"} ${n}/${R.probes.length} passed in ${total} ms</span>`;
      $("run").disabled = false;
      $("run").innerHTML = `${ic("play")} Replay again`;
    };
    $("run").onclick = runAll;
    document.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => {
      const p = R.probes.find((x) => x.id === b.dataset.p), el = $("c-" + p.id);
      el.hidden = !el.hidden;
      el.innerHTML = p.calls.map((c) => `<div class="c"><span class="method">${c.method}</span><span class="path">${esc(c.path)}${c.auth ? ` <span class="faint">· ${esc(c.auth.slice(0, 24))}…</span>` : ""}</span>${codeTag(c.status)}<span class="mono faint" style="text-align:right">${c.ms} ms</span></div>`).join("");
    }));
    runAll();
  }

  function live() {
    return `<div class="fade" style="max-width:820px">
      <h1 style="font-size:30px;font-weight:600">Run it live</h1>
      <p class="muted">Everything on this site was recorded from one command. Run it yourself to get the real app, a fresh database and live results.</p>
      <div class="card stack" style="margin-top:24px">
        <div class="label"><span class="accent">${ic("terminal")}</span> Once: install dependencies</div>
        <pre class="term"><span class="p">$ </span>cd backend &amp;&amp; npm install
<span class="p">$ </span>cd ../frontend &amp;&amp; npm install
<span class="p">$ </span>cd ../selenium-tests &amp;&amp; npm install</pre>
        <div class="label"><span class="accent">${ic("play")}</span> Then, from the project root</div>
        <pre class="term"><span class="p">$ </span>npm run showcase          <span class="faint"># opens http://localhost:3000</span>
<span class="p">$ </span>npm run showcase:check    <span class="faint"># run everything, exit 0/1</span>
<span class="p">$ </span>npm run showcase:headed   <span class="faint"># watch Chrome run the E2E tests</span></pre>
        <p class="small muted" style="margin:0">Needs Node 20+, Chrome for the Selenium tests, and ports 3000 and 5000 free.</p>
      </div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card soft"><div class="label" style="margin-bottom:8px">What the command does</div><ol class="small" style="margin:0;padding-left:18px;color:var(--n-300)">
          <li>New SQLite database in the temp folder, migrated.</li><li>Fresh JWT and encryption keys in memory, never written to disk.</li>
          <li>Builds the front end if the source changed.</li><li>Starts API and web app, seeds the demo and a legacy account.</li>
          <li>Runs API and Selenium tests, streams results to <code>/status</code>.</li><li>Ctrl+C stops everything and deletes the scratch data.</li></ol></div>
        <div class="card soft"><div class="label" style="margin-bottom:8px">Refresh this replay</div><p class="small" style="margin:0;color:var(--n-300)">With the showcase running, a second terminal re-records every response and test result shown here:</p>
          <pre class="term"><span class="p">$ </span>npm run record:replay</pre><p class="xs faint" style="margin:8px 0 0">Writes <code>docs/recording.js</code>. Tokens are masked; all accounts are throwaway.</p></div>
      </div></div>`;
  }

  // ---------- router ----------
  function route() {
    clearInterval(timer);
    probeRun++;
    const h = location.hash || "#/";
    renderNav();
    let html, mount;
    if (h === "#/signup") [html, mount] = [signup(), mountSignup];
    else if (h === "#/signin") [html, mount] = [signin(), mountSignin];
    else if (h === "#/dashboard") {
      html = dashboard();
      if (html === null) { location.replace("#/signin"); return; } // same guard as the real app
      mount = mountDashboard;
    } else if (h === "#/status") [html, mount] = [status(), mountStatus];
    else if (h === "#/live") [html, mount] = [live(), null];
    else [html, mount] = [home(), null];
    $app.innerHTML = html;
    if (mount) mount();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  route();
})();
