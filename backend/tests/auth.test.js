// API tests against the real Express app and a real (throwaway) SQLite database.
// Run: set DATABASE_URL to a migrated test DB, JWT_SECRET and ENCRYPTION_SECRET, then `npm test`.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import app from "../app.js";
import { encrypt } from "../utils/encryption.js";

const prisma = new PrismaClient();
let server;
let base;
const email = `api${Date.now()}@example.com`;
const password = "Test@1234";

const call = async (path, { method = "POST", body, token, raw } = {}) => {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, {
    method,
    headers,
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text };
};

before(async () => {
  for (const k of ["DATABASE_URL", "JWT_SECRET", "ENCRYPTION_SECRET"]) {
    assert.ok(process.env[k], `${k} must be set for tests`);
  }
  assert.ok(!/dev\.db/.test(process.env.DATABASE_URL), "use a throwaway DB, not dev.db");
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: "@example.com", startsWith: "api" } } });
  await prisma.$disconnect();
  server.close();
});

test("signup creates a user, stores a bcrypt hash and returns a token", async () => {
  const r = await call("/api/auth/signup", { body: { name: "Api User", email, password } });
  assert.equal(r.status, 201);
  assert.ok(r.json.token);
  assert.equal(r.json.user.email, email);
  const row = await prisma.user.findUnique({ where: { email } });
  assert.match(row.password, /^\$2[aby]\$10\$/);
  assert.ok(!row.password.includes(password));
});

test("duplicate email is rejected", async () => {
  const r = await call("/api/auth/signup", { body: { name: "Again", email, password } });
  assert.equal(r.status, 400);
  assert.equal(r.json.message, "Email already in use");
});

test("signup validates input instead of crashing", async () => {
  for (const body of [{}, { name: "N", email: "bad", password }, { name: "N", email: "n@example.com" },
    { name: "", email: "n@example.com", password }, { name: "N", email: "n@example.com", password: "123" }]) {
    const r = await call("/api/auth/signup", { body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.ok(r.json?.message);
  }
});

test("signin succeeds with the right password", async () => {
  const r = await call("/api/auth/signin", { body: { email, password } });
  assert.equal(r.status, 200);
  assert.ok(r.json.token);
});

test("wrong password and unknown email give the same answer", async () => {
  const wrong = await call("/api/auth/signin", { body: { email, password: "Nope@1234" } });
  const unknown = await call("/api/auth/signin", { body: { email: "ghost@example.com", password } });
  assert.equal(wrong.status, 400);
  assert.deepEqual(wrong.json, unknown.json);
  assert.equal(wrong.json.message, "Invalid credentials");
});

test("bad requests get JSON errors, never stack traces", async () => {
  const noBody = await call("/api/auth/signin");
  assert.equal(noBody.status, 400);
  assert.ok(noBody.json);
  const badJson = await call("/api/auth/signin", { raw: "{oops", body: null });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.json.message, "Invalid JSON body");
  const missing = await call("/api/nope", { method: "GET" });
  assert.equal(missing.status, 404);
  for (const r of [noBody, badJson, missing]) assert.ok(!/at .*\.js:\d+/.test(r.text));
});

test("/me needs a valid token", async () => {
  assert.equal((await call("/api/auth/me", { method: "GET" })).status, 401);
  assert.equal((await call("/api/auth/me", { method: "GET", token: "garbage" })).status, 401);
  const { json } = await call("/api/auth/signin", { body: { email, password } });
  const r = await call("/api/auth/me", { method: "GET", token: json.token });
  assert.equal(r.status, 200);
  assert.equal(r.json.user.email, email);
  assert.equal(r.json.user.password, undefined);
});

test("old AES-stored accounts still sign in and get upgraded to bcrypt", async () => {
  const legacyEmail = `api-legacy${Date.now()}@example.com`;
  await prisma.user.create({ data: { name: "Legacy", email: legacyEmail, password: encrypt(password) } });
  const bad = await call("/api/auth/signin", { body: { email: legacyEmail, password: "Wrong@1234" } });
  assert.equal(bad.status, 400);
  const ok = await call("/api/auth/signin", { body: { email: legacyEmail, password } });
  assert.equal(ok.status, 200);
  const row = await prisma.user.findUnique({ where: { email: legacyEmail } });
  assert.match(row.password, /^\$2/);
  const again = await call("/api/auth/signin", { body: { email: legacyEmail, password } });
  assert.equal(again.status, 200);
});
