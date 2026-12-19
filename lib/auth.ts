// Backend address, login-token helpers and a timed fetch shared by the pages.
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

const TOKEN_KEY = "restvault_token";

export const saveToken = (token: string) => localStorage.setItem(TOKEN_KEY, token);
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export type User = { id: number; name: string; email: string };

// One API call as the request inspector shows it.
export type ApiCall = {
  method: string;
  path: string;
  status: number;
  ms: number;
  body: unknown;
};

// Calls the backend and measures the round trip. Never throws for HTTP errors;
// status 0 means the backend could not be reached.
export async function api(
  path: string,
  opts: { method?: string; body?: unknown; raw?: string; token?: string } = {},
): Promise<ApiCall> {
  const method = opts.method ?? (opts.body !== undefined || opts.raw !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = {};
  if (opts.body !== undefined || opts.raw !== undefined) headers["Content-Type"] = "application/json";
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const start = performance.now();
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* plain text */
    }
    return { method, path, status: res.status, ms: Math.round(performance.now() - start), body };
  } catch {
    return { method, path, status: 0, ms: Math.round(performance.now() - start), body: "Backend unreachable" };
  }
}

// Returns the signed-in user and the /me call, or null user when there is no valid token.
export async function fetchCurrentUser(): Promise<{ user: User | null; call: ApiCall | null }> {
  const token = getToken();
  if (!token) return { user: null, call: null };
  const call = await api("/api/auth/me", { token });
  if (call.status !== 200) {
    clearToken();
    return { user: null, call };
  }
  return { user: (call.body as { user: User }).user, call };
}

// Reads the (unverified) claims of a JWT, only to show its expiry in the UI.
export function tokenClaims(token: string | null): { userId?: number; iat?: number; exp?: number } | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part));
  } catch {
    return null;
  }
}

// Hides most of a token so screenshots never show a usable one.
export const maskToken = (t: string) => (t.length > 24 ? `${t.slice(0, 12)}…${t.slice(-6)}` : t);

// Masks any "token" field before a response body is shown on screen.
export function redact(body: unknown): unknown {
  if (body && typeof body === "object" && "token" in body) {
    const b = body as Record<string, unknown>;
    return { ...b, token: typeof b.token === "string" ? maskToken(b.token) : b.token };
  }
  return body;
}
