// Stand-ins for Supabase, Google and Gemini, so the tests need no accounts or internet.
const crypto = require("crypto");
const MB = 1048576;
const SB = "https://proj.supabase.co", PUB = "sb_publishable_test", SEC = "sb_secret_test";
const json = (o, ok = true, status = 200) => ({ ok, status, json: async () => o });
const eqv = (v) => String(v || "").replace(/^eq\./, "");

const TREE = {
  ROOT: [
    { id: "f1", name: "Accounting", mimeType: "application/vnd.google-apps.folder" },
    { id: "a", name: "old.zip", size: String(100 * MB), md5Checksum: "X", modifiedTime: "2021-01-01T00:00:00Z" },
    { id: "b", name: "old (1).zip", size: String(100 * MB), md5Checksum: "X", modifiedTime: "2022-01-01T00:00:00Z" },
    { id: "c", name: "Contract_Old.pdf", size: String(30 * MB), md5Checksum: "Z", modifiedTime: "2019-01-01T00:00:00Z" },
  ],
  f1: [
    { id: "g", name: "ledger.zip", size: String(60 * MB), md5Checksum: "Y", modifiedTime: "2021-01-01T00:00:00Z" },
    { id: "h", name: "ledger (1).zip", size: String(60 * MB), md5Checksum: "Y", modifiedTime: "2022-01-01T00:00:00Z" },
  ],
};

function install() {
  const db = { users: [], profiles: [], drive_connections: [], cleanup_runs: [], cleanup_items: [], protection_rules: [] };
  const seen = { patch: [], list: [], sbKeys: [], refreshCalls: 0, revoked: 0, emails: [], resetTokens: new Set(), geminiPrompts: [], clock: 0, geminiFail: 0 };
  const stamp = () => new Date(1700000000000 + ++seen.clock * 1000).toISOString();
  const cascade = (uid) => { db.profiles = db.profiles.filter((r) => r.id !== uid); for (const t of ["drive_connections", "cleanup_runs", "cleanup_items", "protection_rules"]) db[t] = db[t].filter((r) => r.user_id !== uid); };
  const filter = (rows, params) => rows.filter((r) => {
    for (const [k, v] of params) {
      if (["select", "order", "limit", "on_conflict"].includes(k)) continue;
      if (v.startsWith("eq.")) { if (String(r[k]) !== v.slice(3)) return false; }
      else if (v.startsWith("in.(")) { if (!v.slice(4, -1).split(",").includes(String(r[k]))) return false; }
    }
    return true;
  });

  global.fetch = async (url, opts = {}) => {
    const u = String(url), m = opts.method || "GET", h = opts.headers || {}, body = opts.body ? String(opts.body) : null;
    if (u.startsWith(SB)) {
      const p = new URL(u);
      seen.sbKeys.push({ path: p.pathname, apikey: h.apikey, auth: h.Authorization });
      if (p.pathname === "/auth/v1/admin/users" && m === "POST") {
        const b = JSON.parse(body);
        if (db.users.find((x) => x.email === b.email)) return json({ msg: "A user with this email address has already been registered" }, false, 422);
        const id = crypto.randomUUID(); db.users.push({ id, email: b.email, password: b.password, confirmed: b.email_confirm === true }); return json({ id, email: b.email });
      }
      if (p.pathname.startsWith("/auth/v1/admin/users/")) {
        const id = p.pathname.split("/").pop(), usr = db.users.find((x) => x.id === id);
        if (m === "DELETE") { db.users = db.users.filter((x) => x.id !== id); cascade(id); return json({}); }
        if (m === "PUT" && usr) { usr.password = JSON.parse(body).password; return json({ id }); }
        return json({}, false, 404);
      }
      if (p.pathname === "/auth/v1/token") {
        const b = JSON.parse(body), usr = db.users.find((x) => x.email === b.email && x.password === b.password);
        if (!usr) return json({ error: "invalid_grant" }, false, 400);
        if (!usr.confirmed) return json({ error_code: "email_not_confirmed", msg: "Email not confirmed" }, false, 400);
        return json({ access_token: "jwt", user: { id: usr.id } });
      }
      if (p.pathname === "/auth/v1/resend") { const em = JSON.parse(body).email; if (db.users.find((x) => x.email === em)) seen.emails.push({ type: "confirm", email: em, redirect: p.searchParams.get("redirect_to") }); return json({}); }
      if (p.pathname === "/auth/v1/recover") { const em = JSON.parse(body).email; if (db.users.find((x) => x.email === em)) seen.emails.push({ type: "recover", email: em, redirect: p.searchParams.get("redirect_to") }); return json({}); }
      if (p.pathname === "/auth/v1/user" && m === "PUT") {
        const tok = (h.Authorization || "").replace("Bearer ", ""), id = tok.replace("reset-", "");
        if (!seen.resetTokens.has(tok)) return json({ msg: "invalid token" }, false, 401);
        seen.resetTokens.delete(tok); const usr = db.users.find((x) => x.id === id); usr.password = JSON.parse(body).password; return json({ id });
      }
      if (p.pathname.startsWith("/rest/v1/")) {
        const t = p.pathname.split("/").pop(); if (!db[t]) return json({}, false, 404);
        const rows = filter(db[t], p.searchParams);
        if (m === "GET") {
          let out = [...rows]; const ord = p.searchParams.get("order");
          if (ord) { const [col, dir] = ord.split("."); out.sort((x, y) => (String(x[col]) < String(y[col]) ? -1 : 1) * (dir === "desc" ? -1 : 1)); }
          const lim = Number(p.searchParams.get("limit")); return json(lim ? out.slice(0, lim) : out);
        }
        if (m === "POST") {
          const list = [].concat(JSON.parse(body)), added = [];
          for (const b of list) {
            if (t === "profiles" && db.profiles.find((r) => r.username === b.username)) return json({}, false, 409);
            if (t === "protection_rules" && db.protection_rules.find((r) => r.user_id === b.user_id && r.kind === b.kind && r.value === b.value)) return json({}, false, 409);
            if (t === "drive_connections") db.drive_connections = db.drive_connections.filter((r) => r.user_id !== b.user_id);
            const row = { id: crypto.randomUUID(), created_at: stamp(), ...(t === "profiles" ? { full_name: null, business_name: null, business_type: null, phone: null, storage_plan_gb: null, accepted_terms_at: null } : {}), ...b };
            db[t].push(row); added.push(row);
          }
          return json((opts.headers.Prefer || "").includes("representation") ? added : {});
        }
        if (m === "PATCH") { rows.forEach((r) => Object.assign(r, JSON.parse(body))); return json({}); }
        if (m === "DELETE") { db[t] = db[t].filter((r) => !rows.includes(r)); return json({}); }
      }
      return json({}, false, 404);
    }
    if (u.includes("oauth2.googleapis.com/revoke")) { seen.revoked++; return json({}); }
    if (u.includes("oauth2.googleapis.com/token")) {
      const b = new URLSearchParams(body);
      if (b.get("grant_type") === "authorization_code") {
        if (b.get("code") === "good") return json({ access_token: "gat1", refresh_token: "rt-1", expires_in: 3600 });
        if (b.get("code") === "norefresh") return json({ access_token: "gat0", expires_in: 3600 });
        return json({ error: "invalid_grant" }, false, 400);
      }
      seen.refreshCalls++;
      return b.get("refresh_token") === "rt-1" ? json({ access_token: "gat2", expires_in: 3600 }) : json({ error: "invalid_grant" }, false, 400);
    }
    if (u.includes("googleapis.com/drive")) {
      if (m === "PATCH") { seen.patch.push(h.Authorization + "|" + u.match(/files\/([\w-]+)/)[1] + ":" + JSON.parse(body).trashed); return json({}); }
      seen.list.push(h.Authorization);
      const folder = new URL(u).searchParams.get("q").match(/'([^']+)' in parents/)[1];
      return json({ files: TREE[folder] || [] });
    }
    seen.geminiPrompts.push(body);
    if (seen.geminiFail > 0) { seen.geminiFail--; return json({}, false, 503); }
    const list = JSON.parse(JSON.parse(body).contents[0].parts[0].text.split("Files:\n")[1]);
    return json({ candidates: [{ content: { parts: [{ text: JSON.stringify(list.map((x) => ({ i: x.i, category: "probable", note: "old backup" }))) }] } }] });
  };
  return { db, seen };
}
module.exports = { install, SB, PUB, SEC, MB, json };
