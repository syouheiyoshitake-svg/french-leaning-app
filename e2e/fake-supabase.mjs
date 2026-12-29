// A tiny in-memory stand-in for Supabase, for browser tests only.
import { createServer } from "node:http";

const user = { id: "00000000-0000-0000-0000-000000000001", aud: "authenticated", role: "authenticated", email: "test@example.com" };
const tables = { review_log: new Map(), grammar_log: new Map(), event_log: new Map(), word_flags: new Map(), user_settings: new Map() };
const keyOf = { review_log: (r) => r.id, grammar_log: (r) => r.id, event_log: (r) => r.id, word_flags: (r) => r.word_id, user_settings: () => user.id };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  res.setHeader("access-control-allow-origin", req.headers.origin ?? "*");
  res.setHeader("access-control-allow-headers", req.headers["access-control-request-headers"] ?? "*");
  res.setHeader("access-control-allow-methods", "*");
  res.setHeader("content-type", "application/json");
  if (req.method === "OPTIONS") return res.end();
  if (url.pathname === "/auth/v1/user") return res.end(JSON.stringify(user));
  if (url.pathname === "/auth/v1/token") {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const access_token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: user.id, exp, email: user.email })}.c2ln`;
    return res.end(JSON.stringify({ access_token, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user }));
  }
  if (url.pathname.startsWith("/auth/v1/")) return res.end("{}");
  if (url.pathname === "/rest/v1/rpc/speech_totals") return res.end(JSON.stringify({ day: 30, month: 600, dayLimit: 900, monthLimit: 16200 }));
  const name = url.pathname.replace("/rest/v1/", "");
  const table = tables[name];
  if (!table) return res.writeHead(404).end("{}");
  if (req.method === "POST") {
    let body = "";
    for await (const c of req) body += c;
    for (const row of [JSON.parse(body)].flat()) {
      const old = table.get(keyOf[name](row));
      if (name.endsWith("_log") ? !old : !old || old.updated_at <= row.updated_at)
        table.set(keyOf[name](row), { ...row, received_at: new Date().toISOString() });
    }
    return res.writeHead(201).end();
  }
  const since = url.searchParams.get("received_at")?.replace("gte.", "");
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? 1000);
  const rows = [...table.values()].filter((r) => !since || r.received_at >= since);
  res.end(JSON.stringify(rows.slice(offset, offset + limit)));
}).listen(54999, "127.0.0.1");
