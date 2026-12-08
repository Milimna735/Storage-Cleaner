// Checks accounts, email confirmation, password reset, history, protection rules, profile editing, deletion and limits.
// Run: node test/test_server.js  (uses simulated Supabase, Google and Gemini replies, so no accounts are needed)
const assert = require("assert"), http = require("http"), path = require("path"), { spawnSync } = require("child_process");
const { install, SB, PUB, SEC } = require("./mock_services");
const EKEY = "ab".repeat(32);
Object.assign(process.env, { PORT: "3077", SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: PUB, SUPABASE_SECRET_KEY: SEC, TOKEN_ENCRYPTION_KEY: EKEY, BASE_URL: "http://localhost:3077",
  GEMINI_API_KEY: "k", GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec", INVITE_CODE: "open-sesame", TRUST_PROXY: "1", GEMINI_RETRY_MS: "0", EMAIL_CONFIRMATION: "on" });
const { db, seen } = install();
const { encrypt, decrypt } = require("../lib/crypto");
require("../server.js");

function client(ip) {
  let jar = "";
  const c = (method, p, body, o = {}) => new Promise((res, rej) => {
    const r = http.request({ port: 3077, path: p, method, headers: { "Content-Type": o.type || "application/json", Cookie: jar, "X-Forwarded-For": ip } }, (x) => {
      let d = ""; x.on("data", (k) => (d += k));
      x.on("end", () => { const sc = x.headers["set-cookie"]; if (sc) jar = sc[0].split(";")[0]; res({ status: x.statusCode, headers: x.headers, body: d, json: () => JSON.parse(d) }); });
    });
    r.on("error", rej); r.end(o.raw !== undefined ? o.raw : body ? JSON.stringify(body) : undefined);
  });
  c.sid = () => jar; return c;
}
const PROFILE = { fullName: "Ana Cruz", businessName: "Cruz Studio", businessType: "Photo or video studio, events", plan: "2 TB", phone: "0917 123 4567", consent: true };
const signup = (c, username, email, extra) => c("POST", "/api/signup", { username, email, password: "Passw0rd1", invite: "open-sesame", ...extra });
const confirm = (email) => { db.users.find((x) => x.email === email).confirmed = true; };               // what clicking the email link does
async function connect(c, code = "good") {
  const loc = new URL((await c("GET", "/auth/google/start")).headers.location);
  return c("GET", "/auth/callback?code=" + code + "&state=" + loc.searchParams.get("state"));
}
async function onboard(c, username, email) {
  assert.strictEqual((await signup(c, username, email)).json().needsConfirm, true); confirm(email);
  assert.strictEqual((await c("POST", "/api/login", { identifier: username, password: "Passw0rd1" })).status, 200);
  assert.strictEqual((await c("POST", "/api/profile", PROFILE)).status, 200);
  assert.strictEqual((await connect(c)).headers.location, "/?drive=ok");
}
const LINK = "https://drive.google.com/drive/folders/ROOT";
const ids = (r) => r.json().items.map((i) => i.id).sort();

(async () => {
  await new Promise((r) => setTimeout(r, 300));
  const A = client("10.0.0.1"), B = client("10.0.0.2");

  // basics
  assert.ok((await A("GET", "/health")).json().ok);
  const page = await A("GET", "/");
  assert.ok(page.headers["content-security-policy"].includes("script-src 'self'")); assert.strictEqual(page.headers["x-frame-options"], "DENY");
  for (const p of ["/login", "/signup", "/app"]) { const route = await A("GET", p); assert.strictEqual(route.status, 200, p); assert.ok(route.body.includes('id="landing"') && route.body.includes('id="shell"'), p + " did not return the app document"); }
  for (const f of ["/app.js", "/style.css", "/theme.js", "/favicon.svg", "/rules.js"]) assert.strictEqual((await A("GET", f)).status, 200, f);
  for (const bad of ["/server.js", "/.env", "/../.env", "/scan.js", "/lib/supabase.js", "/supabase/schema.sql", "/test/test_server.js"]) assert.strictEqual((await A("GET", bad)).status, 404, bad);
  assert.strictEqual((await A("POST", "/scan", null, { type: "text/plain", raw: "x" })).status, 415);
  const st0 = (await A("GET", "/auth/status")).json(); assert.strictEqual(st0.user, null); assert.strictEqual(st0.emailConfirmation, true);
  assert.strictEqual((await A("POST", "/scan", { link: LINK })).json().code, "login");

  // sign-up needs a confirmed email before anything else
  assert.strictEqual((await signup(A, "A!", "ana@example.com")).status, 400);
  assert.strictEqual((await signup(A, "ana_c", "ana@example.com", { invite: "nope" })).status, 403);
  assert.strictEqual((await signup(A, "ana_c", "ana@example.com", { password: "short1" })).status, 400);
  const su = await signup(A, "Ana_C", "ANA@example.com");
  assert.strictEqual(su.status, 200); assert.deepStrictEqual([su.json().needsConfirm, su.json().emailSent], [true, true]);
  assert.strictEqual((await A("GET", "/auth/status")).json().user, null);                                      // no session yet
  assert.deepStrictEqual(seen.emails.at(-1), { type: "confirm", email: "ana@example.com", redirect: "http://localhost:3077/" });
  assert.strictEqual(db.users[0].confirmed, false); assert.ok(!JSON.stringify(db.profiles).includes("Passw0rd1"));
  const un = await A("POST", "/api/login", { identifier: "ana_c", password: "Passw0rd1" });
  assert.strictEqual(un.status, 403); assert.strictEqual(un.json().code, "unconfirmed");                      // cannot log in until confirmed
  assert.strictEqual((await A("POST", "/api/login", { identifier: "ana_c", password: "wrongpass1" })).status, 401); // wrong passwords still look the same
  seen.emails.length = 0;
  assert.strictEqual((await A("POST", "/api/confirm/resend", { identifier: "nobody" })).status, 200); assert.strictEqual(seen.emails.length, 0);   // no hint whether the account exists
  assert.strictEqual((await A("POST", "/api/confirm/resend", { identifier: "ana_c" })).status, 200); assert.strictEqual(seen.emails.length, 1);
  confirm("ana@example.com");
  const lg = await A("POST", "/api/login", { identifier: "ana_c", password: "Passw0rd1" }); assert.strictEqual(lg.json().user.step, "profile");
  assert.strictEqual((await A("POST", "/api/profile", { ...PROFILE, consent: false })).status, 400);
  assert.strictEqual((await A("POST", "/api/profile", PROFILE)).json().user.step, "drive");
  assert.strictEqual((await connect(A, "norefresh")).headers.location, "/?drive=norefresh");
  assert.strictEqual((await connect(A)).headers.location, "/?drive=ok");
  assert.strictEqual(decrypt(db.drive_connections[0].encrypted_refresh_token, process.env), "rt-1");

  // cleanup history is saved, and Restore works from a brand new session
  const sc = await A("POST", "/scan", { link: LINK });
  assert.deepStrictEqual(ids(sc), ["a", "b", "c", "g", "h"].filter((i) => ids(sc).includes(i)));
  assert.ok(ids(sc).includes("b") && ids(sc).includes("h"));
  const tr = (await A("POST", "/trash", { ids: ["b", "zzz"] })).json();
  assert.deepStrictEqual(tr.results, [{ id: "b", ok: true }]); assert.strictEqual(tr.historySaved, true);
  assert.strictEqual(db.cleanup_runs.length, 1); assert.strictEqual(db.cleanup_runs[0].file_count, 1);
  assert.deepStrictEqual(db.cleanup_items.map((i) => [i.drive_file_id, i.path, i.status]), [["b", "old (1).zip", "trashed"]]);
  const L = client("10.0.0.4");                                                                                // a new device, a new session: nothing in memory
  await L("POST", "/api/login", { identifier: "ana_c", password: "Passw0rd1" });
  const hist = (await L("GET", "/api/history")).json().runs;
  assert.strictEqual(hist.length, 1); assert.strictEqual(hist[0].status, "trashed"); assert.deepStrictEqual(hist[0].items.map((i) => i.path), ["old (1).zip"]);
  assert.strictEqual((await L("POST", "/restore", { ids: ["a"] })).status, 400);                              // never moved by this app
  await onboard(B, "ben_r", "ben@example.com");
  assert.strictEqual((await B("POST", "/restore", { ids: ["b"] })).status, 400);                              // another person's history is not yours
  assert.ok((await L("POST", "/restore", { ids: ["b"] })).json().results[0].ok);
  assert.strictEqual(db.cleanup_items[0].status, "restored"); assert.strictEqual((await L("GET", "/api/history")).json().runs[0].status, "restored");
  assert.strictEqual((await L("POST", "/restore", { ids: ["b"] })).status, 400);                              // already restored

  // protected folders and flagged words
  assert.strictEqual((await A("POST", "/api/rules/add", { kind: "folder", value: "../x" })).status, 400);
  assert.strictEqual((await A("POST", "/api/rules/add", { kind: "keyword", value: "Contract" })).status, 409);   // already a built-in word
  const rl = (await A("POST", "/api/rules/add", { kind: "folder", value: "accounting" })).json();
  assert.deepStrictEqual(rl.folders, ["accounting"]); assert.ok(rl.defaults.includes("contract"));
  assert.strictEqual((await A("POST", "/api/rules/add", { kind: "folder", value: "Accounting" })).status, 409);
  const before = seen.patch.length;
  const blocked = (await A("POST", "/trash", { ids: ["h"] })).json();                                         // "h" was flagged by the earlier scan, before the rule
  assert.deepStrictEqual(blocked.results, [{ id: "h", ok: false, error: "This file is in a protected folder." }]); assert.strictEqual(seen.patch.length, before);
  seen.geminiPrompts.length = 0;
  const sc2 = (await A("POST", "/scan", { link: LINK })).json();
  assert.strictEqual(sc2.protectedFiles, 2); assert.ok(!sc2.items.some((i) => i.id === "g" || i.id === "h"));
  const kw = sc2.items.find((i) => i.id === "c"); assert.strictEqual(kw.category, "review"); assert.strictEqual(kw.flag, "keyword");
  assert.ok(!seen.geminiPrompts.join("").includes("Contract") && !seen.geminiPrompts.join("").includes("ledger"));   // neither name reaches the AI
  assert.deepStrictEqual((await A("POST", "/api/rules/remove", { kind: "folder", value: "accounting" })).json().folders, []);
  assert.strictEqual((await A("POST", "/scan", { link: LINK })).json().protectedFiles, 0);

  // editing the profile and changing the password
  assert.strictEqual((await A("POST", "/api/account/update", { ...PROFILE, fullName: "A" })).status, 400);
  const up = (await A("POST", "/api/account/update", { ...PROFILE, fullName: "Ana C. Cruz", plan: "200 GB" })).json().user;
  assert.deepStrictEqual([up.fullName, up.storagePlanGb, up.step], ["Ana C. Cruz", 200, "done"]); assert.strictEqual(db.profiles[0].full_name, "Ana C. Cruz");
  assert.strictEqual((await A("POST", "/api/password/change", { current: "nope", next: "NewPassw0rd" })).status, 401);
  assert.strictEqual((await A("POST", "/api/password/change", { current: "Passw0rd1", next: "weak" })).status, 400);
  assert.strictEqual((await A("POST", "/api/password/change", { current: "Passw0rd1", next: "NewPassw0rd2" })).status, 200);
  assert.strictEqual((await client("10.0.0.5")("POST", "/api/login", { identifier: "ana_c", password: "Passw0rd1" })).status, 401);
  assert.strictEqual((await client("10.0.0.5")("POST", "/api/login", { identifier: "ana_c", password: "NewPassw0rd2" })).status, 200);

  // forgot password and reset
  seen.emails.length = 0; const F = client("10.0.0.6");
  assert.strictEqual((await F("POST", "/api/password/forgot", { identifier: "nobody@example.com" })).status, 200); assert.strictEqual(seen.emails.length, 0);
  assert.strictEqual((await F("POST", "/api/password/forgot", { identifier: "ana_c" })).status, 200);
  assert.deepStrictEqual(seen.emails.at(-1), { type: "recover", email: "ana@example.com", redirect: "http://localhost:3077/" });
  const tok = "reset-" + db.users[0].id; seen.resetTokens.add(tok);
  assert.strictEqual((await F("POST", "/api/password/reset", { accessToken: tok, password: "weak" })).status, 400);
  assert.strictEqual((await F("POST", "/api/password/reset", { accessToken: "bogus", password: "ResetPassw0rd3" })).status, 400);
  assert.strictEqual((await F("POST", "/api/password/reset", { accessToken: tok, password: "ResetPassw0rd3" })).status, 200);
  assert.strictEqual((await F("POST", "/api/password/reset", { accessToken: tok, password: "ResetPassw0rd4" })).status, 400);   // a link works once
  assert.strictEqual((await client("10.0.0.7")("POST", "/api/login", { identifier: "ana@example.com", password: "ResetPassw0rd3" })).status, 200);

  // Google access lost: sent back to reconnect, history kept
  db.drive_connections[0].encrypted_refresh_token = encrypt("revoked-token", process.env);
  const M = client("10.0.0.8"); await M("POST", "/api/login", { identifier: "ana_c", password: "ResetPassw0rd3" });
  const lost = await M("POST", "/scan", { link: LINK }); assert.strictEqual(lost.status, 403); assert.strictEqual(lost.json().code, "drive");
  assert.strictEqual(db.cleanup_runs.length, 1);
  assert.strictEqual((await connect(M)).headers.location, "/?drive=ok");

  // data export and account deletion
  const ex = await M("GET", "/api/export");
  assert.ok(/attachment/.test(ex.headers["content-disposition"])); assert.strictEqual(ex.json().profile.username, "ana_c"); assert.strictEqual(ex.json().cleanupHistory.length, 1);
  assert.ok(!ex.body.includes("encrypted_refresh_token") && !ex.body.includes("ResetPassw0rd3"));               // no secrets in the export
  assert.strictEqual((await M("POST", "/api/account/delete", { password: "ResetPassw0rd3" })).status, 400);       // must type DELETE
  assert.strictEqual((await M("POST", "/api/account/delete", { password: "nope", confirm: "DELETE" })).status, 401);
  const aid = db.users.find((x) => x.email === "ana@example.com").id;
  const gone = await M("POST", "/api/account/delete", { password: "ResetPassw0rd3", confirm: "DELETE" });
  assert.strictEqual(gone.status, 200); assert.ok(seen.revoked >= 1);
  assert.ok(!db.users.some((x) => x.email === "ana@example.com")); assert.ok(!db.profiles.some((p) => p.username === "ana_c"));
  assert.ok(db.drive_connections.every((c) => c.user_id !== aid) && db.cleanup_runs.every((c) => c.user_id !== aid) && db.cleanup_items.every((c) => c.user_id !== aid) && db.protection_rules.every((c) => c.user_id !== aid)); // everything of theirs is gone
  assert.strictEqual((await M("GET", "/auth/status")).json().user, null);
  assert.strictEqual((await client("10.0.0.9")("POST", "/api/login", { identifier: "ana_c", password: "ResetPassw0rd3" })).status, 401);

  // keys: secret key for server work, publishable key for log-in and email, never as a Bearer token
  assert.ok(seen.sbKeys.filter((k) => k.path.startsWith("/rest") || k.path.startsWith("/auth/v1/admin")).every((k) => k.apikey === SEC && !k.auth));
  assert.ok(seen.sbKeys.filter((k) => /token|resend|recover/.test(k.path)).every((k) => k.apikey === PUB && !k.auth));

  // limits
  const R = client("10.0.0.20"); let last = 0;
  for (let i = 0; i < 11; i++) last = (await R("POST", "/api/login", { identifier: "ratelimit", password: "x1234567" })).status;
  assert.strictEqual(last, 429);
  const E = client("10.0.0.21"); for (let i = 0; i < 4; i++) last = (await E("POST", "/api/password/forgot", { identifier: "ben_r" })).status;
  assert.strictEqual(last, 429);                                                                                // 3 emails an hour per account
  const S = client("10.0.0.22"); for (let i = 0; i < 6; i++) last = (await signup(S, "u" + i + "xx", "u" + i + "@example.com")).status;
  assert.strictEqual(last, 429);
  const W = client("10.0.0.23"); for (let i = 0; i < 11; i++) last = (await signup(W, "w" + i + "xx", "w" + i + "@example.com", { invite: "wrong" })).status;
  assert.strictEqual(last, 429);

  // startup checks
  const run = (env) => spawnSync(process.execPath, [path.join(__dirname, "..", "server.js")], { env: { ...process.env, PORT: "3078", INVITE_CODE: "", ALLOW_OPEN_SIGNUP: "", ...env }, encoding: "utf8", timeout: 5000 });
  let r = run({ BASE_URL: "https://example.com", INVITE_CODE: "" }); assert.strictEqual(r.status, 1); assert.ok(r.stderr.includes("INVITE_CODE"));
  r = run({ GEMINI_API_KEY: "", SUPABASE_URL: "" }); assert.strictEqual(r.status, 1); assert.ok(r.stderr.includes("GEMINI_API_KEY") && r.stderr.includes("SUPABASE_URL"));
  r = run({ TOKEN_ENCRYPTION_KEY: "short" }); assert.strictEqual(r.status, 1); assert.ok(r.stderr.includes("64 hex"));
  console.log("server: all checks passed"); process.exit(0);
})().catch((e) => { console.error("FAILED:", e.stack.split("\n").filter((l) => l.includes("test_server") || l.includes("Error")).slice(0, 4).join(" | ")); process.exit(1); });
