// Storage Cleaner server. No packages to install. Run: node server.js  (or: npm start)
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
try { // read settings from a .env file next to this script (hosts can set real environment variables instead)
  for (const l of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !Object.prototype.hasOwnProperty.call(process.env, m[1])) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch (e) {}
const { scan, setTrashed } = require("./scan");
const { makeSupabase } = require("./lib/supabase");
const { encrypt, decrypt, validKey } = require("./lib/crypto");
const Rules = require("./public/rules.js");

const VERSION = "4.0.0";
const PORT = process.env.PORT || 3000;
const BASE = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const SECURE = BASE.startsWith("https://");
const REDIRECT = BASE + "/auth/callback";
const INVITE = process.env.INVITE_CODE || "";
// "on" (default): new accounts must confirm their email. "off": accounts are confirmed right away (for testing before email is set up).
const CONFIRM = String(process.env.EMAIL_CONFIRMATION || "on").toLowerCase() !== "off";
const E = process.env;

// ---- Startup checks: stop with a clear message instead of failing later ----
const missing = ["SUPABASE_URL", "GEMINI_API_KEY", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "TOKEN_ENCRYPTION_KEY"].filter((k) => !E[k]);
if (!(E.SUPABASE_PUBLISHABLE_KEY || E.SUPABASE_ANON_KEY)) missing.push("SUPABASE_PUBLISHABLE_KEY");
if (!(E.SUPABASE_SECRET_KEY || E.SUPABASE_SERVICE_ROLE_KEY)) missing.push("SUPABASE_SECRET_KEY");
if (missing.length) { console.error("Missing settings: " + missing.join(", ") + ". See README.md."); process.exit(1); }
if (!validKey(E)) { console.error("TOKEN_ENCRYPTION_KEY must be 64 hex characters. See README.md."); process.exit(1); }
if (SECURE && !INVITE && !E.ALLOW_OPEN_SIGNUP) { console.error("Set INVITE_CODE (or ALLOW_OPEN_SIGNUP=1) before deploying publicly. Refusing to start."); process.exit(1); }

const tfetch = (u, o = {}) => fetch(u, { ...o, signal: AbortSignal.timeout(25000) });
const sb = makeSupabase(E, tfetch);

const BUSINESS_TYPES = ["Photo or video studio, events", "Online seller", "Marketing or design agency", "Architecture, engineering or construction",
  "Real estate", "Training center or school", "Accounting or bookkeeping", "Other"];
const PLANS = [{ label: "Free (15 GB)", gb: 15 }, { label: "100 GB", gb: 100 }, { label: "200 GB", gb: 200 }, { label: "2 TB", gb: 2048 },
  { label: "5 TB or more", gb: 5120 }, { label: "Not sure", gb: null }];

// ---- Sessions: each visitor gets their own. Nothing is shared between visitors. ----
const SESSION_MS = 2 * 60 * 60 * 1000, MAX_SESSIONS = 2000;
const sessions = new Map(), buckets = new Map();
const blank = () => ({ id: crypto.randomBytes(32).toString("hex"), seen: Date.now(), user: null, drive: { token: null, expiry: 0 }, state: null, scanIds: new Set(), scanMap: new Map() });
const cookie = (id, age) => `sid=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${SECURE ? "; Secure" : ""}`;
function getSession(req, res) {
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)sid=([a-f0-9]{64})/);
  let s = m && sessions.get(m[1]);
  if (!s || Date.now() - s.seen > SESSION_MS) {
    if (sessions.size >= MAX_SESSIONS) throw err("The server is busy. Try again later.", 503);
    s = blank(); sessions.set(s.id, s); res.setHeader("Set-Cookie", cookie(s.id, 7200));
  }
  s.seen = Date.now();
  return s;
}
// New session id at login, so an id seen before login can never be reused afterwards.
function startSession(s, res, user) {
  sessions.delete(s.id);
  const n = blank(); n.user = user; sessions.set(n.id, n); res.setHeader("Set-Cookie", cookie(n.id, 7200));
  return n;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, s] of sessions) if (now - s.seen > SESSION_MS) sessions.delete(k);
  for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k);
}, 10 * 60 * 1000).unref();

// ---- Helpers ----
function limited(key, max, ms) {
  const now = Date.now(); let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + ms }; buckets.set(key, b); }
  return ++b.n > max;
}
const clientIp = (req) => (E.TRUST_PROXY ? String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() : "") || req.socket.remoteAddress || "?";
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function err(message, status, extra) { return Object.assign(new Error(message), { status }, extra); }
const log = (s, event, data) => console.log(JSON.stringify({ t: new Date().toISOString(), s: s ? s.id.slice(0, 8) : "-", u: s && s.user ? s.user.id.slice(0, 8) : "-", event, ...data })); // counts only, never file names or emails
const HEADERS = {
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
if (SECURE) HEADERS["Strict-Transport-Security"] = "max-age=15552000";
async function readJson(req, limit = 100 * 1024) {
  let b = "", n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw err("Request too large.", 413); b += c; }
  try { const j = JSON.parse(b || "{}"); return j && typeof j === "object" ? j : {}; } catch (e) { throw err("Invalid request.", 400); }
}
const send = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
const redirect = (res, url) => { res.writeHead(302, { Location: url, "Cache-Control": "no-store" }); res.end(); };
const STATIC = { "/": "index.html", "/index.html": "index.html", "/login": "index.html", "/signup": "index.html", "/app": "index.html",
  "/app.js": "app.js", "/style.css": "style.css", "/favicon.svg": "favicon.svg", "/theme.js": "theme.js", "/rules.js": "rules.js", "/local.js": "local.js" };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };

const toUser = (p) => ({ id: p.id, username: p.username, email: p.email, fullName: p.full_name || "", businessName: p.business_name || "",
  businessType: p.business_type || "", phone: p.phone || "", storagePlanGb: p.storage_plan_gb == null ? null : Number(p.storage_plan_gb), step: p.onboarding_step });
const publicUser = (u) => u && { username: u.username, email: u.email, fullName: u.fullName, businessName: u.businessName, businessType: u.businessType, phone: u.phone, storagePlanGb: u.storagePlanGb, step: u.step };
const needLogin = (s) => { if (!s.user) throw err("Please log in.", 401, { code: "login" }); };
const needReady = (s) => {
  needLogin(s);
  if (s.user.step === "profile") throw err("Finish your sign-up details first.", 403, { code: "profile" });
  if (s.user.step === "drive") throw err("Connect your Google Drive to continue.", 403, { code: "drive" });
};
const setStep = async (s, step, extra = {}) => {
  const r = await sb.rest("PATCH", `profiles?id=eq.${encodeURIComponent(s.user.id)}`, { onboarding_step: step, updated_at: new Date().toISOString(), ...extra }, "return=minimal");
  if (!r.ok) throw err("Could not save your progress. Try again.", 502);
  s.user.step = step;
};


const PWPOLICY = "Password must be 8 to 72 characters with at least one letter and one number.";
const badPassword = (p) => p.length < 8 || p.length > 72 || !/[A-Za-z]/.test(p) || !/\d/.test(p);
const clean = (v) => String(v || "").trim().replace(/\s+/g, " ");
// Checks the details people type about themselves. Used at sign-up and when they edit their profile.
function parseProfile(b, needConsent) {
  const fullName = clean(b.fullName), businessName = clean(b.businessName), phone = clean(b.phone);
  if (fullName.length < 2 || fullName.length > 80) throw err("Enter your full name.", 400);
  if (businessName.length < 2 || businessName.length > 80) throw err("Enter your business name.", 400);
  if (!BUSINESS_TYPES.includes(b.businessType)) throw err("Choose a business type.", 400);
  if (phone && !/^[0-9+()\- ]{7,20}$/.test(phone)) throw err("Enter a valid phone number, or leave it blank.", 400);
  const plan = PLANS.find((p) => p.label === b.plan);
  if (!plan) throw err("Choose your current storage plan.", 400);
  if (needConsent && b.consent !== true) throw err("Please confirm that you understand how the app uses your Drive.", 400);
  return { fullName, businessName, phone, businessType: b.businessType, plan };
}
const uidq = (s) => encodeURIComponent(s.user.id);
async function emailFor(ident) {
  if (ident.includes("@")) return ident;
  const r = await sb.rest("GET", `profiles?username=eq.${encodeURIComponent(ident)}&select=email&limit=1`);
  return r.ok && r.data.length ? r.data[0].email : null;
}
async function loadRules(s) {
  const r = await sb.rest("GET", `protection_rules?user_id=eq.${uidq(s)}&select=kind,value&order=created_at.asc&limit=300`);
  if (!r.ok) throw err("Could not load your protection rules.", 502);
  const folders = r.data.filter((x) => x.kind === "folder").map((x) => x.value), custom = r.data.filter((x) => x.kind === "keyword").map((x) => x.value);
  return { folders, custom, keywords: Rules.allKeywords(custom) };
}
const rulesView = (r) => ({ folders: r.folders, keywords: r.custom, defaults: Rules.DEFAULT_KEYWORDS });
async function loadHistory(s) {
  const r = await sb.rest("GET", `cleanup_runs?user_id=eq.${uidq(s)}&order=created_at.desc&limit=30&select=id,file_count,total_bytes,created_at`);
  if (!r.ok) throw err("Could not load your history.", 502);
  let items = [];
  if (r.data.length) {
    const it = await sb.rest("GET", `cleanup_items?user_id=eq.${uidq(s)}&run_id=in.(${r.data.map((x) => x.id).join(",")})&select=run_id,drive_file_id,path,size_bytes,status&limit=3000`);
    if (!it.ok) throw err("Could not load your history.", 502);
    items = it.data;
  }
  return r.data.map((run) => {
    const its = items.filter((i) => i.run_id === run.id), tr = its.filter((i) => i.status === "trashed").length;
    return { id: run.id, createdAt: run.created_at, fileCount: run.file_count, totalBytes: Number(run.total_bytes), status: tr === its.length ? "trashed" : tr === 0 ? "restored" : "partial",
      items: its.map((i) => ({ id: i.drive_file_id, path: i.path, sizeBytes: Number(i.size_bytes), status: i.status })) };
  });
}
// Saves one cleanup (the files that really moved) so Restore still works later. Returns false if it could not be saved.
async function recordCleanup(s, items) {
  const run = await sb.rest("POST", "cleanup_runs", { user_id: s.user.id, file_count: items.length, total_bytes: items.reduce((a, i) => a + i.size, 0) }, "return=representation");
  const id = run.ok && Array.isArray(run.data) && run.data[0] && run.data[0].id;
  if (!id) return false;
  const ins = await sb.rest("POST", "cleanup_items", items.map((i) => ({ run_id: id, user_id: s.user.id, drive_file_id: i.id, path: i.path, size_bytes: i.size, status: "trashed" })), "return=minimal");
  return ins.ok;
}
async function revokeGoogle(s) {
  try {
    const r = await sb.rest("GET", `drive_connections?user_id=eq.${uidq(s)}&select=encrypted_refresh_token&limit=1`);
    await tfetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: decrypt(r.data[0].encrypted_refresh_token, E) }) });
  } catch (e) {}
}

// Returns a working Google access token for this user, using their stored (encrypted) refresh token.
async function driveToken(s) {
  if (s.drive.token && Date.now() < s.drive.expiry - 60000) return s.drive.token;
  const r = await sb.rest("GET", `drive_connections?user_id=eq.${encodeURIComponent(s.user.id)}&select=encrypted_refresh_token&limit=1`);
  const row = r.ok && Array.isArray(r.data) ? r.data[0] : null;
  const lost = async () => { await sb.rest("DELETE", `drive_connections?user_id=eq.${encodeURIComponent(s.user.id)}`); await setStep(s, "drive"); s.drive = { token: null, expiry: 0 }; throw err("Google access has expired. Reconnect your Drive.", 403, { code: "drive" }); };
  if (!row) return lost();
  let refresh; try { refresh = decrypt(row.encrypted_refresh_token, E); } catch (e) { return lost(); }
  const g = await tfetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: E.GOOGLE_CLIENT_ID, client_secret: E.GOOGLE_CLIENT_SECRET, refresh_token: refresh, grant_type: "refresh_token" }) });
  const j = await g.json().catch(() => ({}));
  if (!g.ok || !j.access_token) { if (j.error === "invalid_grant") return lost(); throw err("Could not reach Google. Try again.", 502); }
  s.drive = { token: j.access_token, expiry: Date.now() + (j.expires_in || 3000) * 1000 };
  return s.drive.token;
}

http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
  const url = new URL(req.url, "http://localhost");
  let s = null;
  try {
    if (url.pathname === "/health") return send(res, 200, { ok: true, version: VERSION });
    s = getSession(req, res);
    if (req.method === "POST" && !String(req.headers["content-type"] || "").includes("application/json")) throw err("Unsupported request.", 415);

    if (req.method === "GET" && url.pathname === "/auth/status")
      return send(res, 200, { user: publicUser(s.user), inviteRequired: !!INVITE, emailConfirmation: CONFIRM, options: { businessTypes: BUSINESS_TYPES, plans: PLANS } });

    // ---- Sign up (step 1): create the account ----
    if (req.method === "POST" && url.pathname === "/api/signup") {
      if (limited("signup-try:" + clientIp(req), 40, 60 * 60 * 1000)) throw err("Too many attempts from this connection. Try again later.", 429);
      const b = await readJson(req);
      const username = String(b.username || "").trim().toLowerCase(), email = String(b.email || "").trim().toLowerCase(), password = String(b.password || "");
      if (INVITE && !same(b.invite || "", INVITE)) {
        if (limited("invite:" + clientIp(req), 10, 10 * 60 * 1000)) throw err("Too many wrong invite codes. Wait a few minutes.", 429);
        throw err("That invite code is not valid.", 403);
      }
      if (!/^[a-z0-9_]{3,20}$/.test(username)) throw err("Username must be 3 to 20 characters: letters, numbers or underscores.", 400);
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw err("Enter a valid email address.", 400);
      if (badPassword(password)) throw err(PWPOLICY, 400);
      const taken = await sb.rest("GET", `profiles?username=eq.${encodeURIComponent(username)}&select=id&limit=1`);
      if (!taken.ok) throw err("Could not check that username. Try again.", 502);
      if (taken.data.length) throw err("That username is taken.", 409);
      if (limited("signup:" + clientIp(req), 5, 60 * 60 * 1000)) throw err("Too many new accounts from this connection. Try again later.", 429);
      const c = await sb.createUser(email, password, !CONFIRM);
      if (!c.ok) {
        const exists = c.status === 422 || /already|exists|registered/i.test(JSON.stringify(c.data || ""));
        throw err(exists ? "An account with that email already exists." : "Could not create the account. Try again.", exists ? 409 : 502);
      }
      const id = c.data && c.data.id;
      const p = await sb.rest("POST", "profiles", { id, username, email, onboarding_step: "profile" }, "return=minimal");
      if (!p.ok) { await sb.deleteUser(id); throw err(p.status === 409 ? "That username is taken." : "Could not create the account. Try again.", p.status === 409 ? 409 : 502); }
      if (CONFIRM) { // no session until the email is confirmed
        const m = await sb.resendConfirmation(email, BASE + "/");
        log(s, "signup_pending", { emailSent: m.ok });
        return send(res, 200, { needsConfirm: true, email, emailSent: m.ok });
      }
      const n = startSession(s, res, { id, username, email, fullName: "", businessName: "", businessType: "", phone: "", storagePlanGb: null, step: "profile" });
      log(n, "signup", {});
      return send(res, 200, { user: publicUser(n.user) });
    }

    // ---- Log in ----
    if (req.method === "POST" && url.pathname === "/api/login") {
      const b = await readJson(req), ident = String(b.identifier || "").trim().toLowerCase(), password = String(b.password || "");
      if (limited("login:" + clientIp(req), 20, 10 * 60 * 1000) || limited("loginid:" + ident, 10, 10 * 60 * 1000)) throw err("Too many attempts. Wait a few minutes.", 429);
      const bad = () => err("Wrong username or password.", 401);
      if (!ident || !password || ident.length > 254 || password.length > 72) throw bad();
      let email = ident;
      if (!ident.includes("@")) {
        const r = await sb.rest("GET", `profiles?username=eq.${encodeURIComponent(ident)}&select=email&limit=1`);
        if (!r.ok) throw err("Could not log in right now. Try again.", 502);
        if (!r.data.length) throw bad();
        email = r.data[0].email;
      }
      const a = await sb.passwordLogin(email, password);
      if (!a.ok || !a.data || !a.data.user) {
        if (/email_not_confirmed|not confirmed/i.test(JSON.stringify(a.data || {}))) throw err("Please confirm your email first. We can send the link again.", 403, { code: "unconfirmed" });
        throw a.status >= 500 ? err("Could not log in right now. Try again.", 502) : bad();
      }
      const pr = await sb.rest("GET", `profiles?id=eq.${encodeURIComponent(a.data.user.id)}&select=*&limit=1`);
      if (!pr.ok || !pr.data.length) throw err("Your account setup is incomplete. Contact support.", 403);
      const n = startSession(s, res, toUser(pr.data[0]));
      log(n, "login", {});
      return send(res, 200, { user: publicUser(n.user) });
    }
    if (req.method === "POST" && url.pathname === "/api/logout") {
      sessions.delete(s.id); res.setHeader("Set-Cookie", cookie("", 0)); log(s, "logout", {});
      return send(res, 200, { ok: true });
    }

    // ---- Sign up (step 2): details ----
    if (req.method === "POST" && url.pathname === "/api/profile") {
      needLogin(s);
      if (s.user.step === "done") throw err("Your details are already saved.", 409);
      const b = await readJson(req), p = parseProfile(b, true);
      await setStep(s, s.user.step === "profile" ? "drive" : s.user.step, { full_name: p.fullName, business_name: p.businessName, business_type: p.businessType, phone: p.phone || null,
        storage_plan_gb: p.plan.gb, accepted_terms_at: new Date().toISOString() });
      Object.assign(s.user, { fullName: p.fullName, businessName: p.businessName, businessType: p.businessType, phone: p.phone, storagePlanGb: p.plan.gb });
      log(s, "profile_saved", {});
      return send(res, 200, { user: publicUser(s.user) });
    }

    // ---- Sign up (step 3): connect Google Drive ----
    if (req.method === "GET" && url.pathname === "/auth/google/start") {
      if (!s.user) return redirect(res, "/");
      if (s.user.step === "profile") return redirect(res, "/?drive=profile");
      s.state = crypto.randomBytes(16).toString("hex");
      const q = new URLSearchParams({ client_id: E.GOOGLE_CLIENT_ID, redirect_uri: REDIRECT, response_type: "code", scope: "https://www.googleapis.com/auth/drive",
        state: s.state, access_type: "offline", prompt: "consent" });
      return redirect(res, "https://accounts.google.com/o/oauth2/v2/auth?" + q);
    }
    if (req.method === "GET" && url.pathname === "/auth/callback") {
      const state = s.state; s.state = null;
      if (!s.user) return redirect(res, "/?drive=expired");
      if (!state || url.searchParams.get("state") !== state || !url.searchParams.get("code")) return redirect(res, "/?drive=cancelled");
      const r = await tfetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: E.GOOGLE_CLIENT_ID, client_secret: E.GOOGLE_CLIENT_SECRET, redirect_uri: REDIRECT, grant_type: "authorization_code" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.access_token) return redirect(res, "/?drive=failed");
      if (!j.refresh_token) return redirect(res, "/?drive=norefresh");
      const up = await sb.rest("POST", "drive_connections?on_conflict=user_id,provider", { user_id: s.user.id, provider: "google_drive",
        encrypted_refresh_token: encrypt(j.refresh_token, E), updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
      if (!up.ok) return redirect(res, "/?drive=failed");
      await setStep(s, "done");
      s.drive = { token: j.access_token, expiry: Date.now() + (j.expires_in || 3000) * 1000 };
      log(s, "drive_connected", {});
      return redirect(res, "/?drive=ok");
    }
    if (req.method === "POST" && url.pathname === "/api/drive/disconnect") {
      needReady(s);
      const r = await sb.rest("GET", `drive_connections?user_id=eq.${encodeURIComponent(s.user.id)}&select=encrypted_refresh_token&limit=1`);
      try { const t = decrypt(r.data[0].encrypted_refresh_token, E); await tfetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: t }) }); } catch (e) {}
      await sb.rest("DELETE", `drive_connections?user_id=eq.${encodeURIComponent(s.user.id)}`);
      await setStep(s, "drive"); s.drive = { token: null, expiry: 0 }; s.scanIds = new Set(); s.scanMap = new Map();
      log(s, "drive_disconnected", {});
      return send(res, 200, { user: publicUser(s.user) });
    }


    // ---- Email links and password reset ----
    if (req.method === "POST" && (url.pathname === "/api/confirm/resend" || url.pathname === "/api/password/forgot")) {
      const ident = String((await readJson(req)).identifier || "").trim().toLowerCase();
      if (!ident || ident.length > 254) throw err("Enter your username or email.", 400);
      if (limited("mail:" + clientIp(req), 10, 3600000) || limited("mailid:" + ident, 3, 3600000)) throw err("Too many emails requested. Try again in an hour.", 429);
      const email = await emailFor(ident);
      if (email) { const m = url.pathname.endsWith("resend") ? await sb.resendConfirmation(email, BASE + "/") : await sb.sendRecovery(email, BASE + "/"); log(s, "email_requested", { kind: url.pathname.split("/").pop(), sent: m.ok }); }
      return send(res, 200, { ok: true }); // the same answer whether or not the account exists
    }
    if (req.method === "POST" && url.pathname === "/api/password/reset") {
      if (limited("reset:" + clientIp(req), 10, 3600000)) throw err("Too many attempts. Try again later.", 429);
      const b = await readJson(req), password = String(b.password || ""), token = String(b.accessToken || "");
      if (badPassword(password)) throw err(PWPOLICY, 400);
      if (!token || token.length > 4096) throw err("This reset link is not valid. Request a new one.", 400);
      const r = await sb.resetPassword(token, password);
      if (!r.ok) throw err("This reset link has expired or was already used. Request a new one.", 400);
      log(s, "password_reset", {});
      return send(res, 200, { ok: true });
    }

    // ---- Everything below needs a finished account ----
    if (url.pathname === "/api/export" && req.method === "GET") {
      needLogin(s);
      const p = await sb.rest("GET", `profiles?id=eq.${uidq(s)}&select=*&limit=1`), rl = await loadRules(s), history = await loadHistory(s);
      res.writeHead(200, { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="storage-cleaner-data.json"', "Cache-Control": "no-store" });
      return res.end(JSON.stringify({ exportedAt: new Date().toISOString(), profile: p.data && p.data[0], protection: rulesView(rl), cleanupHistory: history }, null, 2));
    }
    if (req.method === "POST" && url.pathname === "/api/account/update") {
      needReady(s);
      const p = parseProfile(await readJson(req), false);
      await setStep(s, s.user.step, { full_name: p.fullName, business_name: p.businessName, business_type: p.businessType, phone: p.phone || null, storage_plan_gb: p.plan.gb });
      Object.assign(s.user, { fullName: p.fullName, businessName: p.businessName, businessType: p.businessType, phone: p.phone, storagePlanGb: p.plan.gb });
      log(s, "account_updated", {});
      return send(res, 200, { user: publicUser(s.user) });
    }
    if (req.method === "POST" && url.pathname === "/api/password/change") {
      needReady(s);
      if (limited("pwchange:" + s.user.id, 5, 10 * 60 * 1000)) throw err("Too many attempts. Wait a few minutes.", 429);
      const b = await readJson(req), next = String(b.next || "");
      if (badPassword(next)) throw err(PWPOLICY, 400);
      const ok = await sb.passwordLogin(s.user.email, String(b.current || "").slice(0, 72));
      if (!ok.ok) throw err("Your current password is not right.", 401);
      const r = await sb.setPassword(s.user.id, next);
      if (!r.ok) throw err("Could not change the password. Try again.", 502);
      log(s, "password_changed", {});
      return send(res, 200, { ok: true });
    }
    if (req.method === "POST" && url.pathname === "/api/account/delete") {
      needLogin(s);
      if (limited("delete:" + s.user.id, 5, 10 * 60 * 1000)) throw err("Too many attempts. Wait a few minutes.", 429);
      const b = await readJson(req);
      if (b.confirm !== "DELETE") throw err("Type DELETE to confirm.", 400);
      const ok = await sb.passwordLogin(s.user.email, String(b.password || "").slice(0, 72));
      if (!ok.ok) throw err("Your password is not right.", 401);
      await revokeGoogle(s);
      const d = await sb.deleteUser(s.user.id); // also removes the profile, Drive connection, history and rules
      if (!d.ok) throw err("Could not delete the account. Try again.", 502);
      log(s, "account_deleted", {});
      sessions.delete(s.id); res.setHeader("Set-Cookie", cookie("", 0));
      return send(res, 200, { ok: true });
    }
    if (req.method === "GET" && url.pathname === "/api/rules") { needReady(s); return send(res, 200, rulesView(await loadRules(s))); }
    if (req.method === "POST" && (url.pathname === "/api/rules/add" || url.pathname === "/api/rules/remove")) {
      needReady(s);
      const b = await readJson(req), kind = b.kind;
      if (kind !== "folder" && kind !== "keyword") throw err("Choose folder or keyword.", 400);
      const value = Rules.cleanValue(kind, b.value);
      if (!value) throw err(kind === "folder" ? "Enter a folder name or path using letters, numbers, spaces, - _ . & or /." : "Enter a word of 2 or more letters or numbers.", 400);
      const cur = await loadRules(s);
      if (url.pathname.endsWith("add")) {
        const list = kind === "folder" ? cur.folders : cur.custom;
        if (list.some((x) => x.toLowerCase() === value.toLowerCase()) || (kind === "keyword" && Rules.DEFAULT_KEYWORDS.includes(value))) throw err("That one is already on the list.", 409);
        if (cur.folders.length + cur.custom.length >= 100) throw err("You can keep up to 100 rules.", 400);
        const r = await sb.rest("POST", "protection_rules", { user_id: s.user.id, kind, value }, "return=minimal");
        if (!r.ok) throw err("Could not save the rule. Try again.", 502);
      } else {
        await sb.rest("DELETE", `protection_rules?user_id=eq.${uidq(s)}&kind=eq.${kind}&value=eq.${encodeURIComponent(value)}`);
      }
      return send(res, 200, rulesView(await loadRules(s)));
    }
    if (req.method === "GET" && url.pathname === "/api/history") { needReady(s); return send(res, 200, { runs: await loadHistory(s) }); }

    // ---- The app: scan, trash, restore ----
    if (req.method === "POST" && url.pathname === "/scan") {
      needReady(s);
      if (limited("scan:" + s.id, 8, 60 * 1000)) throw err("Too many scans. Wait a minute and try again.", 429);
      const rl = await loadRules(s), out = await scan((await readJson(req)).link, E, tfetch, await driveToken(s), { folders: rl.folders, keywords: rl.keywords });
      s.scanIds = new Set(out.items.map((i) => i.id)); s.scanMap = new Map(out.items.map((i) => [i.id, { path: i.path, size: i.sizeBytes }]));
      log(s, "scan", { files: out.totalFiles, flagged: out.items.length, protectedFiles: out.protectedFiles, aiUnavailable: out.aiUnavailable });
      return send(res, 200, out);
    }
    if (req.method === "POST" && (url.pathname === "/trash" || url.pathname === "/restore")) {
      needReady(s);
      if (limited("trash:" + s.id, 30, 60 * 1000)) throw err("Too many requests. Wait a minute.", 429);
      const body = await readJson(req);
      if (!Array.isArray(body.ids) || body.ids.length > 200) throw err("Choose between 1 and 200 files.", 400);
      const restoring = url.pathname === "/restore", uid = uidq(s);
      const valid = body.ids.filter((id) => typeof id === "string" && /^[\w-]{1,100}$/.test(id));
      if (restoring) {
        // Only files this account moved, and that are still in the trash, can be restored. This works after a restart or log-out.
        const have = await sb.rest("GET", `cleanup_items?user_id=eq.${uid}&status=eq.trashed&drive_file_id=in.(${valid.join(",")})&select=drive_file_id`);
        if (!have.ok) throw err("Could not check your history. Try again.", 502);
        const mine = new Set(have.data.map((r) => r.drive_file_id)), allowed = valid.filter((id) => mine.has(id));
        if (!allowed.length) throw err("No valid files selected.", 400);
        const results = await setTrashed(allowed, await driveToken(s), false, tfetch);
        const done = results.filter((r) => r.ok).map((r) => r.id);
        if (done.length) await sb.rest("PATCH", `cleanup_items?user_id=eq.${uid}&status=eq.trashed&drive_file_id=in.(${done.join(",")})`, { status: "restored", updated_at: new Date().toISOString() }, "return=minimal");
        log(s, "restore", { requested: allowed.length, ok: done.length });
        return send(res, 200, { results });
      }
      // Only files from this user's latest scan can be trashed, and never ones inside a protected folder.
      const allowed = valid.filter((id) => s.scanIds.has(id));
      if (!allowed.length) throw err("No valid files selected.", 400);
      const rl = await loadRules(s), blocked = [], go = [];
      for (const id of allowed) (Rules.folderMatch((s.scanMap.get(id) || {}).path, rl.folders) ? blocked : go).push(id);
      const results = go.length ? await setTrashed(go, await driveToken(s), true, tfetch) : [];
      const moved = results.filter((r) => r.ok).map((r) => ({ id: r.id, ...s.scanMap.get(r.id) }));
      const historySaved = moved.length ? await recordCleanup(s, moved) : true;
      log(s, "trash", { requested: allowed.length, ok: moved.length, blocked: blocked.length, historySaved });
      return send(res, 200, { results: [...results, ...blocked.map((id) => ({ id, ok: false, error: "This file is in a protected folder." }))], historySaved });
    }

    if (req.method === "GET" && STATIC[url.pathname]) {
      const file = STATIC[url.pathname];
      return fs.readFile(path.join(__dirname, "public", file), (e, d) => {
        if (e) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
        res.writeHead(200, { "Content-Type": TYPES[path.extname(file)], "Cache-Control": "no-cache" }); res.end(d);
      });
    }
    return req.url.startsWith("/auth") || req.url.startsWith("/api") || req.method !== "GET" ? send(res, 404, { error: "Not found." }) : (res.writeHead(404, { "Content-Type": "text/plain" }), res.end("Not found"));
  } catch (e) {
    const timeout = e.name === "TimeoutError" || e.name === "AbortError";
    if (!e.status) log(s, "error", { name: e.name, message: String(e.message).slice(0, 120) });
    return send(res, timeout ? 504 : e.status || 500, { error: timeout ? "Google, Supabase or Gemini took too long. Try again." : e.status ? e.message : "Something went wrong on the server.", code: ["login", "profile", "drive", "unconfirmed"].includes(e.code) ? e.code : undefined });
  }
}).listen(PORT, () => console.log(`Storage Cleaner ${VERSION} on ${BASE} (port ${PORT})`));
