// With EMAIL_CONFIRMATION=off (for testing before email is set up), sign-up logs the person straight in and sends no email.
const assert = require("assert"), http = require("http");
const { install, SB, PUB, SEC } = require("./mock_services");
Object.assign(process.env, { PORT: "3079", SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: PUB, SUPABASE_SECRET_KEY: SEC, TOKEN_ENCRYPTION_KEY: "cd".repeat(32), BASE_URL: "http://localhost:3079",
  GEMINI_API_KEY: "k", GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec", INVITE_CODE: "code", EMAIL_CONFIRMATION: "off" });
const { db, seen } = install();
require("../server.js");
let jar = "";
const call = (method, p, body) => new Promise((res, rej) => {
  const r = http.request({ port: 3079, path: p, method, headers: { "Content-Type": "application/json", Cookie: jar } }, (x) => {
    let d = ""; x.on("data", (c) => (d += c)); x.on("end", () => { if (x.headers["set-cookie"]) jar = x.headers["set-cookie"][0].split(";")[0]; res({ status: x.statusCode, json: () => JSON.parse(d) }); });
  }); r.on("error", rej); r.end(body ? JSON.stringify(body) : undefined);
});
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual((await call("GET", "/auth/status")).json().emailConfirmation, false);
  const su = await call("POST", "/api/signup", { username: "quick_q", email: "q@example.com", password: "Passw0rd1", invite: "code" });
  assert.strictEqual(su.status, 200); assert.strictEqual(su.json().user.step, "profile"); assert.strictEqual(su.json().needsConfirm, undefined);
  assert.strictEqual(db.users[0].confirmed, true); assert.strictEqual(seen.emails.length, 0);
  assert.strictEqual((await call("GET", "/auth/status")).json().user.username, "quick_q");
  console.log("server (email confirmation off): all checks passed"); process.exit(0);
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
