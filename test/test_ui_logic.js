// Runs public/app.js against a stand-in page to catch script errors and check the main screens and flows.
// Run: node test/test_ui_logic.js   (This is not a real browser, so also use QA_CHECKLIST.md.)
const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const Local = require("../public/local.js"), Rules = require("../public/rules.js"), { FakeDir, mk, read } = require("./fake_fs");
const code = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8") + "\n;this.__st = st;";
const els = {}, handlers = {}, attrs = { "data-theme": "dark" }, store = {};
const makeEl = () => ({
  innerHTML: "", textContent: "", value: "", hidden: false, disabled: false, className: "", style: {}, dataset: {}, returnValue: "", title: "", _l: {}, checked: false, type: "password",
  focus() {}, scrollIntoView() {}, setAttribute() {}, classList: { toggle() {}, add() {}, remove() {} }, matches: () => false, closest: () => null,
  addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); }, close() {},
  showModal() { setTimeout(() => { this.returnValue = "ok"; (this._l.close || []).forEach((f) => f()); }, 0); },
});
const $ = (s) => els[s] || (els[s] = makeEl());
const reply = (o, ok = true, status = 200) => ({ ok, status, json: async () => o });
const calls = [], bodies = {};
let me = null, loginMode = "ok", historySaved = true, runs = [];
const OPTIONS = { businessTypes: ["Online seller", "Other"], plans: [{ label: "2 TB", gb: 2048 }, { label: "Not sure", gb: null }] };
const user = (step) => ({ username: "ana_c", email: "a@x.com", fullName: "Ana Cruz", businessName: "Cruz Studio", businessType: "Online seller", phone: "", storagePlanGb: 2048, step });
const rules = { folders: [], keywords: [], defaults: ["contract", "tax"] };
const root = new FakeDir("Downloads"), NOW = Date.now();
mk(root, "report.docx", "same content here ".repeat(100), 10, NOW); mk(root, "copies/report (1).docx", "same content here ".repeat(100), 3, NOW);
mk(root, "notes.tmp", "scratch".repeat(200), 5, NOW); mk(root, "setup.exe", "installer".repeat(50), 5, NOW); mk(root, "fresh.txt", "tiny", 1, NOW);
const sandbox = {
  document: { querySelector: $, addEventListener: (t, f) => (handlers[t] = handlers[t] || []).push(f), documentElement: { setAttribute: (k, v) => (attrs[k] = v), getAttribute: (k) => attrs[k] } },
  localStorage: { setItem: (k, v) => (store[k] = v), getItem: (k) => store[k] }, window: { showDirectoryPicker: async () => root }, Local, Rules,
  fetch: async (url, opts = {}) => {
    calls.push(url); const b = opts.body ? JSON.parse(opts.body) : {}; bodies[url] = b;
    if (url === "/auth/status") return reply({ user: me, inviteRequired: true, emailConfirmation: true, options: OPTIONS });
    if (url === "/api/login") {
      if (loginMode === "unconfirmed") return reply({ error: "Please confirm your email first. We can send the link again.", code: "unconfirmed" }, false, 403);
      return b.password === "Passw0rd1" ? reply({ user: user("done") }) : reply({ error: "Wrong username or password." }, false, 401);
    }
    if (url === "/api/signup") return reply({ needsConfirm: true, email: b.email, emailSent: true });
    if (url === "/api/confirm/resend" || url === "/api/password/forgot") return reply({ ok: true });
    if (url === "/api/password/reset") return reply({ ok: true });
    if (url === "/api/logout") return reply({ ok: true });
    if (url === "/scan") return reply({ totalFiles: 5, totalBytes: 5 * 1048576 * 50, truncated: false, aiUnavailable: false, protectedFiles: 2, items: [
      { id: "a1", name: "x", path: "Backups/old (1).zip", sizeBytes: 100 * 1048576, category: "safe", source: "checksum", note: "Exact duplicate.", canTrash: true, modified: "2021-01-01T00:00:00Z" },
      { id: "b2", name: "y", path: "<img src=x onerror=alert(1)>.mov", sizeBytes: 50 * 1048576, category: "probable", source: "ai", note: "Old video.", canTrash: true, modified: "2022-01-01T00:00:00Z" },
      { id: "c3", name: "z", path: "Shared/locked.pdf", sizeBytes: 1048576, category: "review", source: "none", note: "Not judged.", canTrash: false, modified: "2020-01-01T00:00:00Z" },
      { id: "d4", name: "w", path: "Docs/Supplier contract.pdf", sizeBytes: 2 * 1048576, category: "review", source: "rule", flag: "keyword", note: "Contains your flagged word “contract”.", canTrash: true, modified: "2026-01-01T00:00:00Z" } ] });
    if (url === "/trash") { runs = [{ id: "r1", createdAt: "2026-11-25T01:00:00Z", fileCount: 1, totalBytes: 104857600, status: "trashed", items: [{ id: "a1", path: "Backups/old (1).zip", sizeBytes: 104857600, status: "trashed" }] }];
      return reply({ results: b.ids.map((id) => ({ id, ok: true })), historySaved }); }
    if (url === "/restore") { runs[0].status = "restored"; runs[0].items[0].status = "restored"; return reply({ results: b.ids.map((id) => ({ id, ok: true })) }); }
    if (url === "/api/history") return reply({ runs });
    if (url === "/api/rules") return reply(rules);
    if (url === "/api/rules/add") { rules[b.kind === "folder" ? "folders" : "keywords"].push(b.value); return reply(rules); }
    if (url === "/api/rules/remove") { rules.folders = rules.folders.filter((x) => x !== b.value); return reply(rules); }
    if (url === "/api/account/update") return reply({ user: { ...user("done"), fullName: b.fullName } });
    if (url === "/api/password/change") return b.current === "Passw0rd1" ? reply({ ok: true }) : reply({ error: "Your current password is not right." }, false, 401);
    if (url === "/api/account/delete") return b.password === "Passw0rd1" ? reply({ ok: true }) : reply({ error: "Your password is not right." }, false, 401);
    return reply({ error: "no" }, false, 404);
  },
  matchMedia: () => ({ matches: false }), location: { search: "", pathname: "/", hash: "" }, history: { replaceState() {} },
  URLSearchParams, setTimeout, setInterval, clearInterval, console, confirm: () => true,
};
 sandbox.history = { replaceState: (state, title, url) => { sandbox.location.pathname = String(url).split(/[?#]/)[0]; } };
vm.runInNewContext(code, sandbox);
const fire = (type, e) => (handlers[type] || []).forEach((h) => h(e));
const click = (act, extra = {}) => fire("click", { target: { closest: () => ({ dataset: { act, ...extra }, tagName: "BUTTON" }) }, preventDefault() {} });
const submit = (form, method) => {
  let prevented = false;
  fire("submit", { target: { dataset: { form }, method }, preventDefault() { prevented = true; } });
  return prevented;
};
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const html = (s) => $(s).innerHTML;

(async () => {
  await wait();
  assert.strictEqual(submit(null, "dialog"), false); // native dialog forms must be allowed to close
  assert.strictEqual(submit("noop", "post"), true); // application forms still suppress native submission
  assert.strictEqual($("#landing").hidden, false); // the public route is the default homepage
  sandbox.location.pathname = "/login"; sandbox.route();
  // log-in screen and the email and password screens
  assert.strictEqual($("#auth").hidden, false); assert.ok(html("#authCard").includes("Welcome back") && html("#authCard").includes("Forgot your password?"));
  click("authview", { view: "signup" });
  $("#s-user").value = "ana_c"; $("#s-email").value = "a@x.com"; $("#s-pass").value = "Passw0rd1"; $("#s-pass2").value = "Passw0rd1"; $("#s-invite").value = "code";
  submit("signup1"); await wait();
  assert.ok(html("#authCard").includes("Check your email") && html("#authCard").includes("a@x.com") && html("#authCard").includes("Send the email again"));   // no dashboard until the email is confirmed
  click("resendconfirm", { ident: "a@x.com" }); await wait(); assert.ok(calls.includes("/api/confirm/resend"));
  click("authview", { view: "login" }); loginMode = "unconfirmed"; $("#l-ident").value = "ana_c"; $("#l-pass").value = "Passw0rd1"; submit("login"); await wait();
  assert.ok(html("#authErr").includes("confirm your email") && html("#authErr").includes('data-act="resendconfirm"'));                                 // offered a way to resend
  click("authview", { view: "forgot" }); assert.ok(html("#authCard").includes("Reset your password"));
  $("#f-ident").value = "ana_c"; submit("forgot"); await wait(); assert.ok(html("#authMsg").includes("If an account matches"));
  sandbox.location.hash = "#access_token=tok123&type=recovery"; sandbox.handleHash(); assert.ok(html("#authCard").includes("Choose a new password"));
  $("#r-pass").value = "NewPassw0rd2"; $("#r-pass2").value = "different9"; submit("reset"); await wait(); assert.ok(html("#authErr").includes("do not match"));
  $("#r-pass2").value = "NewPassw0rd2"; submit("reset"); await wait(); assert.strictEqual(bodies["/api/password/reset"].accessToken, "tok123");
  assert.ok(html("#authCard").includes("Welcome back") && html("#toasts").includes("Password changed"));
  sandbox.location.hash = "#error=access_denied&error_code=otp_expired"; sandbox.handleHash(); assert.ok(html("#toasts").includes("expired"));

  // log in: sidebar with two dropdown groups
  loginMode = "ok"; $("#l-ident").value = "ana_c"; $("#l-pass").value = "Passw0rd1"; submit("login"); await wait(); me = user("done");
  assert.strictEqual($("#landing").hidden, false); // successful login returns to the marketing page
  sandbox.location.pathname = "/app"; sandbox.route();
  assert.strictEqual($("#shell").hidden, false);
  assert.ok(html("#nav").includes("Cloud cleanup") && html("#nav").includes("Local cleanup") && html("#nav").includes("Account") && html("#nav").includes("Protection") && html("#nav").includes("History &amp; restore"));
  assert.ok(!html("#nav").includes("Quarantine"));                                                                     // the local group starts closed
  click("group", { group: "local" }); assert.ok(html("#nav").includes("Quarantine") && html("#nav").includes("Review files"));
  click("group", { group: "local" }); assert.ok(!html("#nav").includes("Quarantine"));
  click("theme"); assert.strictEqual(attrs["data-theme"], "light"); assert.strictEqual(store["sc-theme"], "light"); click("theme"); assert.strictEqual(attrs["data-theme"], "dark");

  // cloud scan, protected files, history that survives
  $("#link").value = "https://drive.google.com/drive/folders/abc123"; fire("input", { target: { id: "link", value: $("#link").value } }); click("scan"); await wait();
  assert.ok(html("#notice").includes("2 files in your protected folders"));
  assert.ok(html("#chips").includes("protected") && html("#cards").includes("Duplicates"));
  assert.deepStrictEqual([...sandbox.__st.sel], ["a1"]);
  click("selgroup", { g: "review" }); assert.ok(!sandbox.__st.sel.has("c3")); assert.ok(sandbox.__st.items.find((i) => i.id === "d4").safety === "review");   // a flagged word always means review
  click("cleargroup", { g: "review" });
  historySaved = false; click("trash"); await wait(80);
  assert.ok(html("#toasts").includes("could not save this cleanup to your history"));                              // told if the history could not be saved
  historySaved = true;
  click("nav", { page: "history" }); await wait();
  assert.ok(html("#histBody").includes("IN TRASH") && html("#histBody").includes("old (1).zip") && html("#histBody").includes('data-act="restoreids"'));
  click("restoreids", { run: "r1" }); await wait(80); assert.ok(calls.filter((c) => c === "/restore").length >= 1); assert.ok(html("#histBody").includes("RESTORED"));

  // protection
  click("nav", { page: "protect" }); await wait(); assert.ok(html("#protectBody").includes("contract") && html("#protectBody").includes("Protected folders"));
  $("#rule-folder-in").value = "Accounting"; submit("rule-folder"); await wait(); assert.deepStrictEqual(bodies["/api/rules/add"], { kind: "folder", value: "Accounting" });
  assert.ok(html("#protectBody").includes('data-value="Accounting"'));
  click("removerule", { kind: "folder", value: "Accounting" }); await wait(); assert.ok(!html("#protectBody").includes('data-value="Accounting"'));

  // account: edit, password, export link, delete
  click("nav", { page: "account" }); assert.ok(html("#page").includes("Your details") && html("#page").includes('value="Ana Cruz"') && html("#page").includes('href="/api/export"') && html("#page").includes("Delete my account and data"));
  $("#a-name").value = "Ana C. Cruz"; $("#a-biz").value = "Cruz Studio"; $("#a-type").value = "Online seller"; $("#a-plan").value = "2 TB"; submit("account"); await wait();
  assert.strictEqual(sandbox.__st.user.fullName, "Ana C. Cruz"); assert.ok(html("#toasts").includes("Your details were saved"));
  $("#a-cur").value = "wrong"; $("#a-new").value = "NewPassw0rd2"; $("#a-new2").value = "NewPassw0rd2"; submit("pwchange"); await wait(); assert.ok(html("#pwErr").includes("current password is not right"));

  // local cleanup on a (fake) computer folder
  click("nav", { page: "ldash" }); assert.ok(html("#lscanbox").includes("Choose folder and scan") && html("#lscanbox").includes("nothing is uploaded"));
  click("lpick"); await wait(400);
  assert.ok(html("#lhero").includes("can be cleaned")); assert.ok(html("#cards").includes("Duplicates") && html("#cards").includes("Installers") && html("#cards").includes("Temp &amp; junk"));
  const ls = sandbox.__st.local; assert.strictEqual(ls.items.find((i) => i.path === "copies/report (1).docx").safety, "verified");
  assert.deepStrictEqual([...ls.sel].sort(), ["copies/report (1).docx", "notes.tmp"]);                           // verified copies and junk are ticked, installers are not
  click("lmove"); await wait(400);
  assert.strictEqual(read(root, "copies/report (1).docx"), null); assert.strictEqual(read(root, "notes.tmp"), null); assert.ok(read(root, "setup.exe"));   // moved, and only what was ticked
  assert.ok(html("#toasts").includes("to quarantine"));
  click("nav", { page: "lquar" }); await wait(); assert.ok(html("#quarBody").includes("2 files") && html("#quarBody").includes('data-act="lrestore"') && html("#quarBody").includes("Delete permanently"));
  const runName = ls.runs[0].name; click("lrestore", { run: runName }); await wait(400);
  assert.strictEqual(read(root, "copies/report (1).docx"), "same content here ".repeat(100)); assert.ok(html("#quarBody").includes("Nothing in quarantine"));   // restored and cleaned up
  click("lpick"); await wait(400); click("lmove"); await wait(400); await sandbox.refreshQuarantine();
  click("ldelete", { run: sandbox.__st.local.runs[0].name }); await wait(400);
  assert.strictEqual(sandbox.__st.local.runs.length, 0);                                                           // deleted for good, after a typed confirmation
  assert.ok(html("#confirm").includes("Type DELETE to confirm"));

  // delete the account
  click("nav", { page: "account" }); click("deletedialog"); assert.ok(html("#confirm").includes("Delete your account and data?"));
  $("#d-word").value = "nope"; $("#d-pass").value = "Passw0rd1"; click("deleteaccount"); await wait(); assert.ok(html("#dErr").includes("Type DELETE"));
  $("#d-word").value = "DELETE"; $("#d-pass").value = "wrong"; click("deleteaccount"); await wait(); assert.ok(html("#dErr").includes("password is not right"));
  $("#d-pass").value = "Passw0rd1"; click("deleteaccount"); await wait(); me = null;
  assert.strictEqual($("#shell").hidden, true); assert.ok(html("#authCard").includes("Welcome back") && html("#toasts").includes("account and data were deleted"));
  console.log("ui logic: all checks passed"); process.exit(0);
})().catch((e) => { console.error("FAILED:", e.stack.split("\n").filter((l) => l.includes("test_ui_logic") || l.includes("Error")).slice(0, 4).join(" | ")); process.exit(1); });
