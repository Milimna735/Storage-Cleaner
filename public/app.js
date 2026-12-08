"use strict";
/* Storage Cleaner page script. No inline code, so the strict security policy holds. */
const $ = (s) => document.querySelector(s);
const put = (s, h) => { const e = $(s); if (e) e.innerHTML = h; };
const GB = 1073741824;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (b) => (b >= GB / 10 ? (b / GB).toFixed(2) + " GB" : b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.round(b / 1024) + " KB");
const peso = (n) => "₱" + Math.round(n).toLocaleString("en-US");
const sumBytes = (l) => l.reduce((a, i) => a + i.sizeBytes, 0);
const val = (id) => (($(id) || {}).value || "").trim();

const ICONS = {
  dash: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 14h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  package: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  restore: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  drive: '<path d="M8 3h8l6 10-4 7H6L2 13z"/><path d="M8 3l6 10h8M2 13h12l4 7"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9a4.5 4.5 0 0 1 .5 9H7z"/>',
  pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
};
const ico = (n, c) => `<svg class="ico ${c || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`;

const TYPES = { dup: { name: "Duplicates", icon: "copy" }, video: { name: "Videos", icon: "film" }, backup: { name: "Backups & archives", icon: "archive" },
  installer: { name: "Installers", icon: "package" }, old: { name: "Old files", icon: "clock" }, other: { name: "Other large files", icon: "file" } };
const LOCAL_TYPES = { dup: { name: "Duplicates", icon: "copy" }, installer: { name: "Installers", icon: "package" }, junk: { name: "Temp & junk", icon: "trash" },
  large: { name: "Large files", icon: "film" }, old: { name: "Old files", icon: "clock" } };
const SAFETY = { verified: { label: "Verified duplicate", cls: "ok" }, suggested: { label: "Suggested", cls: "vio" }, review: { label: "Needs your review", cls: "warn" } };
function typeOf(i) {
  if (i.source === "checksum") return "dup";
  const p = i.path.toLowerCase(), ext = (p.match(/\.([a-z0-9]+)$/) || [])[1] || "";
  if (["mp4", "mov", "avi", "mkv", "wmv", "m4v", "webm"].includes(ext)) return "video";
  if (["zip", "rar", "7z", "tar", "gz", "bak", "iso"].includes(ext) || /backup/.test(p)) return "backup";
  if (["exe", "msi", "dmg", "pkg", "apk"].includes(ext)) return "installer";
  if (i.modified && Date.now() - new Date(i.modified).getTime() > 2 * 365 * 864e5) return "old";
  return "other";
}
const safetyOf = (i) => (i.flag === "keyword" ? "review" : i.source === "checksum" ? "verified" : i.source === "ai" && (i.category === "safe" || i.category === "probable") ? "suggested" : "review");

const st = {
  user: null, inviteRequired: false, emailConfirmation: true, options: { businessTypes: [], plans: [] }, authView: "login", pending: null, recovery: null, ready: false,
  page: "dash", open: { cloud: true, local: false },
  items: [], sel: new Set(), scanning: false, scanned: false, link: "", total: { files: 0, bytes: 0 }, protectedFiles: 0, aiBusy: false,
  plan: { used: 0, size: 200, lim: 100, pnow: 380, plow: 190 }, filter: "", chip: "all", typeFilter: null, closed: new Set(),
  focusType: null, hoverType: null, theme: "dark", navOpen: false, toasts: [], scanT0: 0, timer: null,
  rules: null, history: null,
  local: { supported: typeof window !== "undefined" && !!window.showDirectoryPicker, root: null, rootName: "", scanning: false, scanned: false, progress: "", items: [], sel: new Set(), refs: null,
    protectedFiles: 0, skipped: 0, truncated: false, runs: null, filter: "", chip: "all", typeFilter: null, total: { files: 0, bytes: 0 } },
};

/* ---------- requests, messages, theme ---------- */
async function request(path, body) {
  const r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok) {
    if (j.code === "login" && st.user) { st.user = null; st.authView = "login"; route(); }
    else if ((j.code === "drive" || j.code === "profile") && st.user) { st.user.step = j.code; route(); }
    const e = new Error(j.error || "Something went wrong (" + r.status + ")."); e.code = j.code; throw e;
  }
  return j;
}
const api = (path, body) => request(path, body || {});
const getJson = (path) => request(path);
let toastId = 0;
function toast(html, type, ms) {
  const id = ++toastId; st.toasts.push({ id, html, type: type || "ok" }); renderToasts();
  if (ms !== 0) setTimeout(() => { st.toasts = st.toasts.filter((t) => t.id !== id); renderToasts(); }, ms || (type === "bad" ? 12000 : 8000));
}
function renderToasts() {
  put("#toasts", st.toasts.map((t) => `<div class="toast ${t.type}" role="${t.type === "bad" ? "alert" : "status"}"><div>${t.html}</div><button class="x" data-act="dismiss" data-id="${t.id}" aria-label="Dismiss">${ico("x")}</button></div>`).join(""));
}
function applyTheme(t) {
  st.theme = t; document.documentElement.setAttribute("data-theme", t);
  try { localStorage.setItem("sc-theme", t); } catch (e) {}
  const dark = t === "dark", label = dark ? "Switch to light mode" : "Switch to dark mode";
  for (const id of ["#themeTop", "#themeAuth"]) { const b = $(id); if (b) { b.innerHTML = ico(dark ? "sun" : "moon"); b.setAttribute("aria-label", label); b.title = label; } }
  const m = $("#menuBtn"); if (m) m.innerHTML = ico("menu");
  renderSide();
}

/* ---------- which screen to show ---------- */
async function loadStatus() {
  try {
    const j = await getJson("/auth/status");
    st.user = j.user; st.inviteRequired = !!j.inviteRequired; st.emailConfirmation = j.emailConfirmation !== false; st.options = j.options || st.options;
    if (st.user && st.user.storagePlanGb) st.plan.size = st.user.storagePlanGb;
  } catch (e) { toast("Cannot reach the server. Refresh the page.", "bad"); }
  st.ready = true; route();
}
function route() {
  if (!st.ready) return;
  if (location.pathname === "/app" && !st.user) history.replaceState(null, "", "/login");
  const path = location.pathname, needsOnboarding = st.user && st.user.step !== "done";
  const inApp = path === "/app" && st.user && st.user.step === "done";
  const inAuth = !inApp && (needsOnboarding || path === "/login" || path === "/signup" || path === "/app");
  $("#landing").hidden = !!inApp || !!inAuth; $("#auth").hidden = !inAuth; $("#shell").hidden = !inApp;
  if (inApp) renderPage();
  else if (inAuth) {
    if (!needsOnboarding && (st.authView === "login" || st.authView === "signup")) st.authView = path === "/signup" ? "signup" : "login";
    renderAuth();
  }
  applyTheme(st.theme);
}

/* ---------- sign-in, sign-up, email and password screens ---------- */
const brand = '<div class="authbrand"><img src="/favicon.svg" alt="" width="40" height="40"><b>Storage Cleaner</b></div>';
const field = (id, label, type, extra) => `<label class="field" for="${id}">${label}<input id="${id}" type="${type}" ${extra || ""}></label>`;
const pwField = (id, label, auto) => `<label class="field" for="${id}">${label}<span class="pwrow"><input id="${id}" type="password" autocomplete="${auto}"><button type="button" class="linkbtn" data-act="togglepw" data-target="${id}">Show</button></span></label>`;
const submitBtn = (label) => `<p class="err" id="authErr" role="alert"></p><button class="btn primary full" type="submit" id="authBtn">${label}</button>`;
function stepper(n) {
  return `<ol class="stepper" aria-label="Sign-up progress">${["1. Account", "2. Your details", "3. Connect Drive"].map((t, i) => `<li class="${i + 1 === n ? "on" : i + 1 < n ? "done" : ""}"${i + 1 === n ? ' aria-current="step"' : ""}>${i + 1 < n ? "✓ " : ""}${t}</li>`).join("")}</ol>`;
}
function renderAuth() {
  const u = st.user;
  if (u && u.step === "profile") return putAuth(authProfile());
  if (u && u.step === "drive") return putAuth(authDrive());
  putAuth({ signup: authSignup, forgot: authForgot, check: authCheck, reset: authReset }[st.authView] ? { signup: authSignup, forgot: authForgot, check: authCheck, reset: authReset }[st.authView]() : authLogin());
}
function putAuth(html) { put("#authCard", html); const f = $("#authCard input, #authCard select"); if (f && f.focus) f.focus(); }
function authLogin() {
  return `${brand}<h1>Welcome back</h1><p class="lead">Log in to scan your Google Drive and see how much you can save.</p>
    <form data-form="login" novalidate>${field("l-ident", "Username or email", "text", 'autocomplete="username" autocapitalize="none"')}${pwField("l-pass", "Password", "current-password")}
    <p class="small"><button type="button" class="linkbtn" data-act="authview" data-view="forgot">Forgot your password?</button></p>${submitBtn("Log in")}</form>
    <p class="switch">New here? <button class="linkbtn" data-act="authview" data-view="signup">Create an account</button></p>`;
}
function authSignup() {
  return `${brand}${stepper(1)}<h1>Create your account</h1><p class="lead">Choose a username and password. Next you’ll tell us about your business.</p>
    <form data-form="signup1" novalidate>${field("s-user", "Username", "text", 'autocomplete="username" autocapitalize="none" maxlength="20" placeholder="3 to 20 letters, numbers or _"')}
    ${field("s-email", "Email", "email", 'autocomplete="email" maxlength="254"')}${pwField("s-pass", "Password", "new-password")}${pwField("s-pass2", "Confirm password", "new-password")}
    <p class="small muted">At least 8 characters, with a letter and a number.</p>${st.inviteRequired ? field("s-invite", "Invite code", "text", 'autocomplete="off"') : ""}${submitBtn("Next")}</form>
    <p class="switch">Already have an account? <button class="linkbtn" data-act="authview" data-view="login">Log in</button></p>`;
}
function authCheck() {
  const p = st.pending || {};
  return `${brand}<h1>Check your email</h1><p class="lead">${p.emailSent === false ? "We could not send the email just now. Use the button below to try again." : `We sent a confirmation link to <b>${esc(p.email || "your email")}</b>. Click it, then log in to continue.`}</p>
    <p class="small muted">It can take a minute. Look in your spam folder too.</p><p class="err" id="authErr" role="alert"></p>
    <button class="btn full" data-act="resendconfirm" data-ident="${esc(p.email || "")}">Send the email again</button><p class="switch"><button class="linkbtn" data-act="authview" data-view="login">Back to log in</button></p>`;
}
function authForgot() {
  return `${brand}<h1>Reset your password</h1><p class="lead">Enter your username or email. If an account matches, we’ll email you a link.</p>
    <form data-form="forgot" novalidate>${field("f-ident", "Username or email", "text", 'autocomplete="username" autocapitalize="none"')}<p class="ok-msg" id="authMsg" role="status"></p>${submitBtn("Send reset link")}</form>
    <p class="switch"><button class="linkbtn" data-act="authview" data-view="login">Back to log in</button></p>`;
}
function authReset() {
  return `${brand}<h1>Choose a new password</h1><p class="lead">Enter a new password for your account.</p>
    <form data-form="reset" novalidate>${pwField("r-pass", "New password", "new-password")}${pwField("r-pass2", "Confirm new password", "new-password")}
    <p class="small muted">At least 8 characters, with a letter and a number.</p>${submitBtn("Save new password")}</form>`;
}
function authProfile() {
  const types = st.options.businessTypes.map((t) => `<option>${esc(t)}</option>`).join(""), plans = st.options.plans.map((p) => `<option>${esc(p.label)}</option>`).join("");
  return `${brand}${stepper(2)}<h1>Tell us about your business</h1><p class="lead">This helps us show savings that fit you.</p>
    <form data-form="signup2" novalidate>${field("p-name", "Your full name", "text", 'autocomplete="name" maxlength="80"')}${field("p-biz", "Business name", "text", 'autocomplete="organization" maxlength="80"')}
    <label class="field" for="p-type">Type of business<select id="p-type"><option value="">Choose…</option>${types}</select></label>
    <label class="field" for="p-plan">Your current Google storage plan<select id="p-plan"><option value="">Choose…</option>${plans}</select></label>
    ${field("p-phone", "Phone number (optional)", "tel", 'autocomplete="tel" maxlength="20"')}
    <label class="check"><input type="checkbox" id="p-consent"><span>I understand the app reads my Drive file names, sizes and dates, and moves files to the Drive trash only after I approve.</span></label>${submitBtn("Next")}</form>
    <p class="switch"><button class="linkbtn" data-act="signout">Log out</button></p>`;
}
function authDrive() {
  return `${brand}${stepper(3)}<h1>Connect your Google Drive</h1><p class="lead">The last step. You’ll go to Google, approve access, and come straight back.</p>
    <ul class="perm"><li>${ico("check")}<span>The app can see your file names, sizes and dates, so it can find duplicates and large files.</span></li>
    <li>${ico("check")}<span>Only names, sizes and dates go to the AI, never what is inside your files.</span></li>
    <li>${ico("shield")}<span>Files move to your Drive trash only after you approve them. Nothing is permanently deleted, and you can restore them.</span></li>
    <li>${ico("check")}<span>You can disconnect at any time from your Account page.</span></li></ul>
    <a class="btn primary full" href="/auth/google/start">${ico("drive")} Connect Google Drive</a><p class="small muted mt">You need to connect your Drive to open the dashboard.</p>
    <p class="switch"><button class="linkbtn" data-act="signout">Log out</button></p>`;
}
const setErr = (m) => put("#authErr", esc(m || ""));
function setBusy(on, label) { const b = $("#authBtn"); if (b) { b.disabled = on; b.innerHTML = on ? '<span class="spin" aria-hidden="true"></span> Please wait…' : label; } }
const strongPw = (p) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

async function submitLogin() {
  setErr("");
  const identifier = val("#l-ident"), password = ($("#l-pass") || {}).value || "";
  if (!identifier || !password) return setErr("Enter your username or email and your password.");
  setBusy(true);
  try {
    const j = await api("/api/login", { identifier, password }); st.user = j.user;
    if (j.user.storagePlanGb) st.plan.size = j.user.storagePlanGb;
    resetWork();
    if (j.user.step === "done") history.replaceState(null, "", "/");
    route();
  }
  catch (e) {
    setBusy(false, "Log in");
    if (e.code === "unconfirmed") put("#authErr", `${esc(e.message)} <button type="button" class="linkbtn" data-act="resendconfirm" data-ident="${esc(identifier)}">Send the email again</button>`); else setErr(e.message);
  }
}
async function submitSignup1() {
  setErr("");
  const username = val("#s-user").toLowerCase(), email = val("#s-email"), password = ($("#s-pass") || {}).value || "", again = ($("#s-pass2") || {}).value || "", invite = val("#s-invite");
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return setErr("Username must be 3 to 20 characters: letters, numbers or underscores.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr("Enter a valid email address.");
  if (!strongPw(password)) return setErr("Password must be at least 8 characters with a letter and a number.");
  if (password !== again) return setErr("The two passwords do not match.");
  if (st.inviteRequired && !invite) return setErr("Enter your invite code.");
  setBusy(true);
  try {
    const j = await api("/api/signup", { username, email, password, invite });
    if (j.needsConfirm) { st.pending = { email: j.email, emailSent: j.emailSent }; st.authView = "check"; } else st.user = j.user;
    route();
  } catch (e) { setBusy(false, "Next"); setErr(e.message); }
}
async function submitProfile() {
  setErr("");
  const fullName = val("#p-name"), businessName = val("#p-biz"), businessType = val("#p-type"), plan = val("#p-plan"), phone = val("#p-phone"), consent = !!($("#p-consent") || {}).checked;
  if (fullName.length < 2) return setErr("Enter your full name.");
  if (businessName.length < 2) return setErr("Enter your business name.");
  if (!businessType) return setErr("Choose your type of business.");
  if (!plan) return setErr("Choose your current storage plan.");
  if (phone && !/^[0-9+()\- ]{7,20}$/.test(phone)) return setErr("Enter a valid phone number, or leave it blank.");
  if (!consent) return setErr("Please tick the box to continue.");
  setBusy(true);
  try { const j = await api("/api/profile", { fullName, businessName, businessType, plan, phone, consent }); st.user = j.user; if (j.user.storagePlanGb) st.plan.size = j.user.storagePlanGb; route(); }
  catch (e) { setBusy(false, "Next"); setErr(e.message); }
}
async function submitForgot() {
  setErr(""); put("#authMsg", "");
  const identifier = val("#f-ident"); if (!identifier) return setErr("Enter your username or email.");
  setBusy(true);
  try { await api("/api/password/forgot", { identifier }); put("#authMsg", "If an account matches, we sent a link. Check your email."); }
  catch (e) { setErr(e.message); }
  setBusy(false, "Send reset link");
}
async function submitReset() {
  setErr("");
  const password = ($("#r-pass") || {}).value || "", again = ($("#r-pass2") || {}).value || "";
  if (!strongPw(password)) return setErr("Password must be at least 8 characters with a letter and a number.");
  if (password !== again) return setErr("The two passwords do not match.");
  setBusy(true);
  try { await api("/api/password/reset", { accessToken: st.recovery, password }); st.recovery = null; st.authView = "login"; route(); toast("Password changed. Log in with your new password.", "ok"); }
  catch (e) { setBusy(false, "Save new password"); setErr(e.message); }
}
async function resendConfirm(ident) {
  try { await api("/api/confirm/resend", { identifier: ident }); toast("If that account needs confirming, we sent a new link.", "ok"); }
  catch (e) { toast(esc(e.message), "bad"); }
}
function resetWork() {
  Object.assign(st, { items: [], sel: new Set(), scanned: false, page: "dash", navOpen: false, rules: null, history: null, protectedFiles: 0 });
  Object.assign(st.local, { root: null, rootName: "", scanned: false, items: [], sel: new Set(), refs: null, runs: null });
}
async function signOut() {
  try { await api("/api/logout"); } catch (e) {}
  st.user = null; st.authView = "login"; resetWork(); route();
}
async function disconnectDrive() {
  if (!confirm("Disconnect your Google Drive? You will need to reconnect it to use the cloud cleanup.")) return;
  try { const j = await api("/api/drive/disconnect"); st.user = j.user; resetWork(); route(); toast("Google Drive disconnected.", "ok"); }
  catch (e) { toast(esc(e.message), "bad"); }
}

/* ---------- shared: which list is on screen (cloud or local) ---------- */
const ctxCloud = () => ({ mode: "cloud", items: st.items, sel: st.sel, types: TYPES, scanned: st.scanned, S: st });
const ctxLocal = () => ({ mode: "local", items: st.local.items, sel: st.local.sel, types: LOCAL_TYPES, scanned: st.local.scanned, S: st.local });
const isLocalPage = () => ["ldash", "lreview", "lquar"].includes(st.page);
const cur = () => (isLocalPage() ? ctxLocal() : ctxCloud());
function calc() {
  const live = st.items.filter((i) => !i.trashed), gone = st.items.filter((i) => i.trashed), chosen = live.filter((i) => st.sel.has(i.id));
  const selB = sumBytes(chosen), goneB = sumBytes(gone), p = st.plan, after = Math.max(p.used - (selB + goneB) / GB, 0);
  return { live, gone, chosen, selB, goneB, after, ok: after <= p.lim, gap: after - p.lim, save: Math.max(p.pnow - p.plow, 0) };
}
function typeStats(c = ctxCloud()) {
  const live = c.items.filter((i) => !i.trashed), tot = sumBytes(live) || 1;
  return Object.keys(c.types).map((t) => {
    const l = live.filter((i) => i.type === t), elig = l.filter((i) => i.safety !== "review" && i.canTrash !== false);
    return { t, l, b: sumBytes(l), pct: sumBytes(l) / tot * 100, verified: sumBytes(l.filter((i) => i.safety === "verified")), suggested: sumBytes(l.filter((i) => i.safety === "suggested")),
      review: sumBytes(l.filter((i) => i.safety === "review")), elig, all: elig.length > 0 && elig.every((i) => c.sel.has(i.id)), selB: sumBytes(l.filter((i) => c.sel.has(i.id))) };
  }).filter((x) => x.l.length);
}
function keepFocus(fn) {
  const a = document.activeElement, d = a && a.dataset ? a.dataset : null, key = d && d.act ? `[data-act="${d.act}"]${d.type ? `[data-type="${d.type}"]` : ""}` : null;
  fn(); if (key) { const n = $(key); if (n && n.focus) n.focus(); }
}
function mixOf(chosen) { const m = { verified: 0, suggested: 0, review: 0 }; chosen.forEach((i) => m[i.safety]++); return m; }
function mixText(chosen) {
  const m = mixOf(chosen), p = [`${m.verified} verified duplicate${m.verified === 1 ? "" : "s"}`];
  if (m.suggested) p.push(`${m.suggested} suggested`); if (m.review) p.push(`${m.review} you chose to review`);
  return p.join(", ");
}
function selectWhere(pred, on, c = cur()) { c.items.filter((i) => !i.trashed && i.canTrash !== false && pred(i)).forEach((i) => (on ? c.sel.add(i.id) : c.sel.delete(i.id))); }
const visible = (i, c = cur()) => !i.trashed && (c.S.chip === "all" || i.safety === c.S.chip) && (!c.S.typeFilter || i.type === c.S.typeFilter) && (!c.S.filter || i.path.toLowerCase().includes(c.S.filter));

/* ---------- shared: donut, cards, chips, file lists ---------- */
function renderDonut(c = cur()) {
  const S = typeStats(c), tot = sumBytes(c.items.filter((i) => !i.trashed)), R = 80, C = 2 * Math.PI * R; let off = 0;
  if (!tot) { put("#donut", '<p class="empty">Nothing flagged.</p>'); return; }
  const segs = S.map((x) => {
    const frac = x.b / tot, len = Math.max(frac * C - 2, 0.5);
    const e = `<circle class="seg seg-${x.t}" data-seg="${x.t}" data-act="focustype" data-type="${x.t}" cx="100" cy="100" r="${R}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" tabindex="0" role="button" aria-label="${esc(c.types[x.t].name)}, ${fmt(x.b)}"/>`;
    off += frac * C; return e;
  }).join("");
  put("#donut", `<div class="donut"><svg viewBox="0 0 200 200" role="group" aria-label="Flagged storage by type"><g transform="rotate(-90 100 100)"><circle class="ring" cx="100" cy="100" r="${R}"/>${segs}</g></svg>
    <div class="dc"><span id="dcT">Flagged</span><b id="dcV">${fmt(tot)}</b></div></div>
    <ul class="legend">${S.map((x) => `<li data-type="${x.t}"><span class="dot c-${x.t}"></span>${esc(c.types[x.t].name)}<span class="pc">${fmt(x.b)} · ${x.pct.toFixed(0)}%</span></li>`).join("")}</ul>`);
}
function cardHtml(x, c) {
  const T = c.types[x.t], pill = x.review > 0 ? ["CHECK", "warn"] : x.suggested === 0 ? ["VERIFIED", "ok"] : ["SUGGESTED", "vio"];
  const parts = []; if (x.verified) parts.push(`Verified ${fmt(x.verified)}`); if (x.suggested) parts.push(`Suggested ${fmt(x.suggested)}`); if (x.review) parts.push(`Needs review ${fmt(x.review)}`);
  return `<article class="cat" data-type="${x.t}"><div class="cat-top"><span class="cat-ic c-${x.t}">${ico(T.icon)}</span><span class="pill ${pill[1]}">${pill[0]}</span></div>
    <h3>${esc(T.name)}</h3><div class="cat-size">${fmt(x.b)}</div><p class="small muted">${parts.join(" · ")}</p>
    <svg class="bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="6" rx="3"/><rect class="fill-${x.t}" width="${Math.max(x.pct, 1).toFixed(1)}" height="6" rx="3"/></svg>
    <p class="small muted">${x.pct.toFixed(0)}% of flagged · selected ${fmt(x.selB)}</p>
    <div class="row"><button class="btn mini ${x.all ? "on" : ""}" data-act="toggletype" data-type="${x.t}" aria-pressed="${x.all}" ${x.elig.length ? "" : "disabled"} title="Selects verified and suggested files in this group. Files that need review stay unticked.">${x.all ? "Included ✓" : "Include"}</button>
    <button class="btn mini ghost" data-act="opentype" data-type="${x.t}">Details</button></div></article>`;
}
function renderCards(c = cur()) { if (!c.scanned) return; keepFocus(() => put("#cards", typeStats(c).map((x) => cardHtml(x, c)).join(""))); applyFocus(); }
function chipsHtml(c, extra) {
  const live = c.items.filter((i) => !i.trashed), by = (k) => live.filter((i) => i.safety === k);
  const one = (k, label) => { const l = by(k); return `<span class="chip ${SAFETY[k].cls}"><i></i>${l.length} ${label} <b>(${fmt(sumBytes(l))})</b></span>`; };
  return one("verified", "verified duplicates") + one("suggested", "suggested") + one("review", "need your review") + (extra || "") + '<button class="btn mini" data-act="selverified">Select verified only</button>';
}
function applyFocus() {
  const c = cur(), t = st.focusType || st.hoverType, S = typeStats(c), x = t && S.find((s) => s.t === t), T = $("#dcT"), V = $("#dcV");
  if (T && V) { T.textContent = x ? c.types[t].name : "Flagged"; V.textContent = fmt(x ? x.b : sumBytes(c.items.filter((i) => !i.trashed))); }
  if (!document.querySelectorAll) return;
  document.querySelectorAll("[data-seg], .cat[data-type]").forEach((el) => { const k = el.dataset.seg || el.dataset.type; el.classList.toggle("hot", !!t && k === t); el.classList.toggle("dim", !!t && k !== t); });
}
function fileRow(i, c) {
  const off = i.canTrash === false, sf = SAFETY[i.safety], when = i.modified ? ` · modified ${esc(String(i.modified).slice(0, 10))}` : "";
  return `<label class="file"><input type="checkbox" data-id="${esc(i.id)}" ${c.sel.has(i.id) ? "checked" : ""} ${off || i.trashed ? "disabled" : ""}>
    <div class="info"><b>${esc(i.path)}</b> <span class="pill ${sf.cls}">${sf.label}</span><div class="note">${esc(i.note)}${off ? " You don’t have permission to trash this file." : ""}</div>
    <div class="note">${esc(c.types[i.type].name)}${when}</div></div><div class="size">${fmt(i.sizeBytes)}</div></label>`;
}
function reviewShell(c) {
  put("#page", `<div class="row between"><h1 class="h1">Review files</h1><div><label class="sr" for="filter">Search flagged files</label><input type="search" id="filter" placeholder="Search files" value="${esc(c.S.filter)}"></div></div>
    <p class="muted">${c.mode === "cloud" ? "Tick the files you want moved to the Drive trash." : "Tick the files you want moved to quarantine."} Nothing moves until you confirm.</p><div class="chips" id="rvChips"></div><div id="rvList"></div><div class="actionbar" id="rvBar"></div>`);
  renderRvChips(c); renderRvList(c);
}
function renderRvChips(c = cur()) {
  const live = c.items.filter((i) => !i.trashed), n = (k) => live.filter((i) => k === "all" || i.safety === k).length;
  const b = (k, label) => `<button class="chip ${c.S.chip === k ? "on" : ""}" data-act="chip" data-chip="${k}" aria-pressed="${c.S.chip === k}">${label} · ${n(k)}</button>`;
  put("#rvChips", b("all", "All") + b("verified", "Verified duplicates") + b("suggested", "Suggested") + b("review", "Needs your review")
    + (c.S.typeFilter ? `<button class="chip vio" data-act="cleartype">Type: ${esc(c.types[c.S.typeFilter].name)} ${ico("x")}</button>` : ""));
}
function renderRvList(c = cur()) {
  const html = ["verified", "suggested", "review"].map((k) => {
    const all = c.items.filter((i) => !i.trashed && i.safety === k), l = all.filter((i) => visible(i, c));
    if (c.S.chip !== "all" && c.S.chip !== k) return "";
    return `<details data-g="${k}" class="card" ${st.closed.has(k) ? "" : "open"}><summary><span class="pill ${SAFETY[k].cls}">${SAFETY[k].label.toUpperCase()}</span><span class="grow">${all.length} · ${fmt(sumBytes(all))}</span>
      <button class="btn mini" data-act="selgroup" data-g="${k}">Select all</button><button class="btn mini" data-act="cleargroup" data-g="${k}">Clear</button></summary>
      ${l.length ? l.map((i) => fileRow(i, c)).join("") : `<p class="empty">${all.length ? "No files match your search." : "Nothing here."}</p>`}</details>`;
  }).join("");
  put("#rvList", html || '<p class="empty">No files match.</p>');
}

/* ---------- sidebar and page switching ---------- */
const NAV = [
  { id: "cloud", label: "Cloud cleanup", icon: "cloud", pages: [["dash", "dash", "Dashboard"], ["review", "list", "Review files"], ["protect", "shield", "Protection"], ["history", "restore", "History & restore"], ["plan", "wallet", "Storage plan"]] },
  { id: "local", label: "Local cleanup", icon: "pc", pages: [["ldash", "dash", "Dashboard"], ["lreview", "list", "Review files"], ["lquar", "archive", "Quarantine"]] },
];
function renderSide() {
  if (!st.user) return;
  const badge = { review: st.items.filter((i) => !i.trashed).length, lreview: st.local.items.filter((i) => !i.trashed).length, lquar: st.local.runs ? st.local.runs.length : 0 };
  const btn = (k, ic, n) => `<button class="navbtn sub ${st.page === k ? "on" : ""}" data-act="nav" data-page="${k}" ${st.page === k ? 'aria-current="page"' : ""}>${ico(ic)}<span>${esc(n)}</span>${badge[k] ? `<em>${badge[k]}</em>` : ""}</button>`;
  const groups = NAV.map((g) => {
    const open = st.open[g.id] || g.pages.some((p) => p[0] === st.page);
    return `<div class="group"><button class="navbtn head" data-act="group" data-group="${g.id}" aria-expanded="${open}">${ico(g.icon)}<span>${g.label}</span><span class="chev ${open ? "up" : ""}">${ico("chevron")}</span></button>${open ? g.pages.map((p) => btn(p[0], p[1], p[2])).join("") : ""}</div>`;
  }).join("");
  put("#nav", groups + `<button class="navbtn head ${st.page === "account" ? "on" : ""}" data-act="nav" data-page="account" ${st.page === "account" ? 'aria-current="page"' : ""}>${ico("user")}<span>Account</span></button>`);
  const p = st.plan, pct = p.size ? Math.min(p.used / p.size * 100, 100) : 0, dark = st.theme === "dark";
  put("#sidefoot", `<div class="mini-card"><b>${esc(st.user.username)}</b><div class="small muted">${esc(st.user.businessName || st.user.email)}</div>
    <div class="row mt"><span class="pill ok">${ico("check")} Drive connected</span></div><div class="row mt"><button class="btn mini" data-act="signout">Log out</button></div></div>
    <div class="mini-card"><div class="row between"><b>Drive storage used</b><span>${p.used.toFixed(1)} / ${p.size} GB</span></div>
    <svg class="bar mt" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="6" rx="3"/><rect class="fill-acc" width="${pct.toFixed(1)}" height="6" rx="3"/></svg></div>
    <button class="btn" data-act="theme">${ico(dark ? "sun" : "moon")} ${dark ? "Light mode" : "Dark mode"}</button>`);
}
function renderPage() {
  renderSide();
  ({ dash: pageDash, review: pageReview, protect: pageProtect, history: pageHistory, plan: pagePlan, account: pageAccount, ldash: pageLDash, lreview: pageLReview, lquar: pageLQuar }[st.page] || pageDash)();
  updateDynamic();
}
function updateDynamic() { if (isLocalPage()) updateLocal(); else updateCloud(); renderSide(); }
function updateCloud() { renderHero(); renderNotice(); renderChips(); renderCards(ctxCloud()); renderCta(); renderRvBar(); renderPlanResult(); }
function goPage(page) {
  st.page = page; st.typeFilter = null; st.local.typeFilter = null;
  for (const g of NAV) if (g.pages.some((p) => p[0] === page)) st.open[g.id] = true;
  setNav(false); renderPage(); const p = $("#page"); if (p && p.focus) p.focus();
  if (page === "history") loadHistory(); else if (page === "protect") loadRules(); else if (page === "lquar") refreshQuarantine();
}

/* ---------- cloud: dashboard ---------- */
function pageDash() {
  put("#page", `<div id="hero" class="hero"></div><div id="notice"></div><section class="card scanbox" id="scanbox"></section>
    <div id="results" ${st.scanned ? "" : "hidden"}><div id="chips" class="chips"></div><div class="viz"><div id="donut"></div><div id="cards" class="cards"></div></div><div id="cta" class="cta"></div></div>`);
  renderScanbox(); if (st.scanned) renderDonut(ctxCloud());
}
function renderHero() {
  let t = "Find out how much you can save", sub = "Scan a Google Drive folder for free. Nothing is changed until you approve it.";
  if (st.scanned) {
    const a = calc();
    if (a.ok) { t = `Save ${peso(a.save)} a month`; sub = `Moving ${fmt(a.selB + a.goneB)} to the trash would bring you to ${a.after.toFixed(1)} GB, under the ${st.plan.lim} GB plan, once the Drive trash is emptied.`; }
    else { t = `${a.gap.toFixed(1)} GB to go`; sub = `Select more files to get under the ${st.plan.lim} GB plan and save ${peso(a.save)} a month. ${fmt(sumBytes(a.live))} is flagged in total.`; }
  }
  put("#hero", `<div class="hero-ic">${ico("sparkle")}</div><h1>${esc(t)}</h1><p>${esc(sub)}</p>`);
}
function renderNotice() {
  put("#notice", (st.aiBusy ? '<div class="notice" role="status">Gemini was busy, so some files were not judged and are marked for your review. Scan again to retry the AI step.</div>' : "")
    + (st.scanned && st.protectedFiles ? `<div class="notice info" role="status">${ico("shield")} ${st.protectedFiles} file${st.protectedFiles === 1 ? "" : "s"} in your protected folders were skipped. They are never flagged or sent to the AI.</div>` : ""));
}
function renderScanbox() {
  if (st.scanning) {
    put("#scanbox", `<h2>Scanning your folder…</h2><svg class="bar indet" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="6" rx="3"/><rect class="fill-ind" width="35" height="6" rx="3"/></svg>
      <p id="scanPhase" class="mt">Reading your folders</p><p class="muted small">The scan only reads. Nothing is changed. Big folders can take up to a minute. <span id="scanTime"></span></p>`);
    return;
  }
  put("#scanbox", `<h2>Scan a Google Drive folder</h2><label class="small muted" for="link">Folder link</label>
    <input type="text" id="link" placeholder="https://drive.google.com/drive/folders/…" autocomplete="off" value="${esc(st.link)}" aria-describedby="linkErr"><p class="err" id="linkErr" role="alert"></p>
    <button class="btn primary" data-act="scan">${ico("sparkle")} Scan for free</button>`);
}
function startTimer() {
  st.scanT0 = Date.now();
  st.timer = setInterval(() => {
    const s = Math.round((Date.now() - st.scanT0) / 1000);
    put("#scanPhase", s < 4 ? "Reading your folders" : s < 10 ? "Comparing file fingerprints to find duplicates" : "Asking the AI to judge the remaining files"); put("#scanTime", `${s}s`);
  }, 1000);
}
async function doScan() {
  const l = $("#link"); if (l) st.link = l.value.trim();
  const er = $("#linkErr"); if (er) er.textContent = "";
  if (!/drive\.google\.com\/.*(folders\/[\w-]+|[?&]id=[\w-]+)/.test(st.link)) {
    if (er) er.textContent = "Paste a Google Drive folder link, like https://drive.google.com/drive/folders/…"; if (l && l.focus) l.focus(); return;
  }
  st.scanning = true; st.scanned = false; st.aiBusy = false; if (st.page === "dash") pageDash(); startTimer(); renderHero();
  try {
    const j = await api("/scan", { link: st.link });
    st.items = j.items.map((i) => ({ ...i, trashed: false, type: typeOf(i), safety: safetyOf(i) }));
    st.sel = new Set(st.items.filter((i) => i.safety !== "review" && i.category === "safe" && i.canTrash !== false).map((i) => i.id));
    st.total = { files: j.totalFiles, bytes: j.totalBytes }; st.scanned = true; st.aiBusy = !!j.aiUnavailable; st.protectedFiles = j.protectedFiles || 0; st.plan.used = +(j.totalBytes / GB).toFixed(2);
    toast(esc(`Checked ${j.totalFiles} file${j.totalFiles === 1 ? "" : "s"} (${fmt(j.totalBytes)}).${j.truncated ? " Stopped at the file limit." : ""}`), j.aiUnavailable ? "warn" : "ok");
  } catch (e) { toast(esc(e.message), "bad"); }
  finally { clearInterval(st.timer); st.scanning = false; if (st.page === "dash") pageDash(); updateDynamic(); }
}
function renderChips() {
  if (!st.scanned) return;
  put("#chips", chipsHtml(ctxCloud(), st.protectedFiles ? `<span class="chip"><i></i>${st.protectedFiles} protected (skipped)</span>` : ""));
}
function renderCta() {
  if (!st.scanned) return;
  const a = calc(), n = a.chosen.length;
  put("#cta", `<button class="btn primary cta" data-act="trash" ${n ? "" : "disabled"}>${ico("sparkle")} ${n ? `Clean ${fmt(a.selB)}` : "Nothing selected"}</button>
    <p class="cta-sum">${n ? `This will move <b>${n} file${n === 1 ? "" : "s"}</b> (${fmt(a.selB)}) to your Drive trash: ${mixText(a.chosen)}.` : "Tick files in the cards or on the Review page to choose what to clean."}</p>
    <p class="small muted">Files move to your Google Drive trash. You can restore them from History &amp; restore until the trash is emptied.</p>`);
}

/* ---------- cloud: review, plan ---------- */
function pageReview() {
  if (!st.scanned) { put("#page", `<h1 class="h1">Review files</h1><div class="card empty"><p>Scan a folder first, and the files it flags will appear here.</p><button class="btn primary" data-act="nav" data-page="dash">Go to the dashboard</button></div>`); return; }
  reviewShell(ctxCloud());
}
function renderRvBar() {
  const c = cur(); if (!c.scanned || !$("#rvBar")) return;
  if (c.mode === "local") { put("#rvBar", localBarHtml()); return; }
  const a = calc();
  put("#rvBar", `<div class="meter" aria-hidden="true"><div class="fill"></div><div class="mark"></div></div>
    <div>Selected <b>${fmt(a.selB)}</b> (${a.chosen.length}) · would use <b>${a.after.toFixed(2)} GB</b> once the trash is emptied. <span class="${a.ok ? "good" : "need"}">${a.ok ? `Reaches the lower plan. Saves ${peso(a.save)} a month.` : `${a.gap.toFixed(2)} GB more needed.`}</span></div>
    <div class="row mt"><button class="btn primary" data-act="trash" ${a.chosen.length ? "" : "disabled"}>Move ${a.chosen.length || ""} selected to Drive trash</button></div>`);
  const top = Math.max(st.plan.used, st.plan.lim, 1) * 1.05, f = $("#rvBar .fill"), m = $("#rvBar .mark");
  if (f && f.style) { f.style.width = Math.min(a.after / top * 100, 100) + "%"; m.style.left = Math.min(st.plan.lim / top * 100, 100) + "%"; }
}
function pagePlan() {
  const f = (k, label, step) => `<label class="field" for="pl-${k}">${label}<input type="number" id="pl-${k}" value="${st.plan[k]}" step="${step}" min="0"></label>`;
  put("#page", `<h1 class="h1">Storage plan</h1><p class="muted">Tell the app what the business pays now and what the cheaper plan costs. Prices shown are examples until you enter the real ones.</p>
    <div class="card"><div class="grid">${f("used", "Storage used now (GB)", 0.01)}${f("size", "Current plan size (GB)", 1)}${f("lim", "Cheaper plan limit (GB)", 1)}${f("pnow", "Price now (₱ per month)", 1)}${f("plow", "Cheaper plan price (₱ per month)", 1)}</div></div><div class="card" id="planResult"></div>`);
}
function renderPlanResult() {
  if (!$("#planResult")) return;
  const a = calc(), p = st.plan;
  put("#planResult", `<h2>What this means</h2><p>With your current selection you would use <b>${a.after.toFixed(2)} GB</b>. The cheaper plan holds ${p.lim} GB, so you ${a.ok ? "<b class='good'>would qualify</b>" : "<b class='need'>would not yet qualify</b>"}.</p>
    <p>${a.ok ? `That saves <b>${peso(a.save)}</b> a month, or ${peso(a.save * 12)} a year.` : `You need to free ${a.gap.toFixed(2)} GB more. The saving would be ${peso(a.save)} a month.`}</p>`);
}

/* ---------- cloud: protection rules ---------- */
async function loadRules() {
  try { st.rules = await getJson("/api/rules"); } catch (e) { toast(esc(e.message), "bad"); }
  if (st.page === "protect") renderProtect();
}
function pageProtect() {
  put("#page", `<h1 class="h1">Protection</h1><p class="muted">Tell the app what to leave alone. These rules apply to both cloud and local cleanup.</p><div id="protectBody"></div>`);
  renderProtect();
}
function renderProtect() {
  const r = st.rules; if (!r) { put("#protectBody", '<p class="empty">Loading…</p>'); return; }
  const list = (kind, arr) => arr.length ? `<ul class="rules">${arr.map((v) => `<li><span>${esc(v)}</span><button class="btn mini" data-act="removerule" data-kind="${kind}" data-value="${esc(v)}" aria-label="Remove ${esc(v)}">Remove</button></li>`).join("")}</ul>` : '<p class="muted small">None yet.</p>';
  put("#protectBody", `<div class="card"><h2>${ico("shield")} Protected folders</h2><p class="muted small">Files in these folders are never flagged, never sent to the AI, and cannot be moved. Type a folder name (it matches any folder with that name) or a path such as Clients/Acme.</p>
    ${list("folder", r.folders)}<form data-form="rule-folder" class="row mt" novalidate><label class="sr" for="rule-folder-in">Folder name or path</label><input type="text" id="rule-folder-in" placeholder="Accounting" maxlength="60" autocomplete="off"><button class="btn primary" type="submit">Add folder</button></form></div>
    <div class="card"><h2>Flagged words</h2><p class="muted small">A file or folder whose name contains one of these words is always marked “Needs your review”, and its name is not sent to the AI.</p>
    <p class="chiprow">${r.defaults.map((w) => `<span class="chip">${esc(w)}</span>`).join("")}</p><p class="muted small">Built-in words are always on. Add your own:</p>
    ${list("keyword", r.keywords)}<form data-form="rule-keyword" class="row mt" novalidate><label class="sr" for="rule-keyword-in">Word to flag</label><input type="text" id="rule-keyword-in" placeholder="payslip" maxlength="60" autocomplete="off"><button class="btn primary" type="submit">Add word</button></form></div>`);
}
async function addRule(kind) {
  const v = val(`#rule-${kind}-in`); if (!v) return;
  try { st.rules = await api("/api/rules/add", { kind, value: v }); toast(`Added “${esc(v)}”.`, "ok"); renderProtect(); } catch (e) { toast(esc(e.message), "bad"); }
}
async function removeRule(kind, value) {
  try { st.rules = await api("/api/rules/remove", { kind, value }); renderProtect(); } catch (e) { toast(esc(e.message), "bad"); }
}

/* ---------- cloud: history and restore ---------- */
async function loadHistory() {
  try { st.history = (await getJson("/api/history")).runs; } catch (e) { toast(esc(e.message), "bad"); if (!st.history) st.history = []; }
  if (st.page === "history") renderHist();
}
function pageHistory() {
  put("#page", `<h1 class="h1">History &amp; restore</h1><p class="muted">Every cleanup is saved here, even after you log out or the server restarts. Restore puts files back in Google Drive. Drive empties its trash after 30 days, so restore anything you need before then.</p>
    <div class="row mb"><a class="btn" href="https://drive.google.com/drive/trash" target="_blank" rel="noopener">Open Drive trash</a></div><div id="histBody"></div>`);
  renderHist();
}
function renderHist() {
  const runs = st.history; if (!runs) { put("#histBody", '<p class="empty">Loading…</p>'); return; }
  if (!runs.length) { put("#histBody", '<div class="card empty"><p>No cleanups yet.</p></div>'); return; }
  put("#histBody", runs.map((run) => {
    const trashed = run.items.filter((i) => i.status === "trashed"), pill = { trashed: ["IN TRASH", "vio"], restored: ["RESTORED", "ok"], partial: ["PARTLY RESTORED", "warn"] }[run.status];
    return `<details class="card" data-run="${esc(run.id)}"><summary><span class="pill ${pill[1]}">${pill[0]}</span><span class="grow">${esc(new Date(run.createdAt).toLocaleString())} · ${run.fileCount} file${run.fileCount === 1 ? "" : "s"} · ${fmt(run.totalBytes)}</span>
      ${trashed.length ? `<button class="btn mini" data-act="restoreids" data-run="${esc(run.id)}">Restore ${trashed.length}</button>` : ""}</summary>
      ${run.items.map((i) => `<div class="file"><div class="info"><b>${esc(i.path)}</b><div class="note">${i.status === "trashed" ? "In your Drive trash" : "Restored"}</div></div><div class="size">${fmt(i.sizeBytes)}</div>
        ${i.status === "trashed" ? `<button class="btn mini" data-act="restoreids" data-id="${esc(i.id)}">Restore</button>` : ""}</div>`).join("")}</details>`;
  }).join(""));
}
async function restoreIds(ids) {
  if (!ids.length) return;
  const all = []; let failed = null;
  try { for (let i = 0; i < ids.length; i += 20) all.push(...(await api("/restore", { ids: ids.slice(i, i + 20) })).results); } catch (e) { failed = e; }
  report(all, "Restored", failed); loadHistory();
}

/* ---------- confirm and progress boxes ---------- */
function askConfirm(chosen, o = {}) {
  const d = $("#confirm"), m = mixOf(chosen), title = o.title || "Move to the Drive trash?", intro = o.intro || "will go to your Google Drive trash. Nothing is permanently deleted.", ok = o.ok || "Move to trash";
  if (!d.showModal) return Promise.resolve(confirm(`${title} ${chosen.length} file(s) (${fmt(sumBytes(chosen))}).`));
  put("#confirm", `<form method="dialog"><h2 id="cTitle">${esc(title)}</h2><p><b>${chosen.length} file${chosen.length === 1 ? "" : "s"} (${fmt(sumBytes(chosen))})</b> ${esc(intro)}</p>
    <ul class="mix"><li>${m.verified} verified duplicate${m.verified === 1 ? "" : "s"}</li>${m.suggested ? `<li>${m.suggested} suggested</li>` : ""}${m.review ? `<li><b>${m.review} marked “Needs your review”</b></li>` : ""}</ul>
    <ul class="small">${chosen.slice(0, 5).map((i) => `<li>${esc(i.path)}</li>`).join("")}${chosen.length > 5 ? `<li>and ${chosen.length - 5} more</li>` : ""}</ul>
    ${m.review ? `<label class="ack"><input type="checkbox" id="cAck"><span>I checked the ${m.review} file${m.review === 1 ? "" : "s"} marked “Needs your review”.</span></label>` : ""}
    <div class="row end"><button class="btn" value="cancel">Cancel</button><button class="btn primary" value="ok" id="cOk" ${m.review ? "disabled" : ""}>${esc(ok)}</button></div></form>`);
  return new Promise((res) => { d.returnValue = ""; d.addEventListener("close", () => res(d.returnValue === "ok"), { once: true }); d.showModal(); });
}
// A confirmation that needs the person to type a word first (for permanent actions).
function askTyped(title, body, word, ok) {
  const d = $("#confirm"); if (!d.showModal) return Promise.resolve(prompt(`${title} Type ${word} to confirm.`) === word);
  put("#confirm", `<form method="dialog"><h2 id="cTitle">${esc(title)}</h2><p>${esc(body)}</p><label class="field" for="tWord">Type ${esc(word)} to confirm<input type="text" id="tWord" autocomplete="off"></label>
    <div class="row end"><button class="btn" value="cancel">Cancel</button><button class="btn danger" value="ok" id="cOk" disabled>${esc(ok)}</button></div></form>`);
  return new Promise((res) => { d.returnValue = ""; d.dataset.word = word; d.addEventListener("close", () => res(d.returnValue === "ok"), { once: true }); d.showModal(); });
}
function openProgress(title, total) {
  put("#progress", `<h2 id="pTitle">${esc(title)}</h2><svg class="bar mt" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="6" rx="3"/><rect id="pbar" class="fill-acc" width="0" height="6" rx="3"/></svg><p class="small muted mt" id="pTxt">0 of ${total}</p>`);
  const d = $("#progress"); if (d.showModal) d.showModal();
}
function setProgress(done, total) { const b = $("#pbar"); if (b && b.setAttribute) b.setAttribute("width", (total ? done / total * 100 : 0).toFixed(1)); put("#pTxt", `${done} of ${total}`); }
function closeProgress() { const d = $("#progress"); if (d.close) d.close(); }

/* ---------- cloud: clean and restore ---------- */
async function doTrash() {
  const chosen = calc().chosen; if (!chosen.length) return;
  if (!(await askConfirm(chosen))) return;
  openProgress("Moving files…", chosen.length);
  const all = []; let failed = null, saved = true;
  try { for (let i = 0; i < chosen.length; i += 20) { const j = await api("/trash", { ids: chosen.slice(i, i + 20).map((x) => x.id) }); all.push(...j.results); if (j.historySaved === false) saved = false; setProgress(all.length, chosen.length); } }
  catch (e) { failed = e; }
  closeProgress(); report(all, "Moved", failed, saved);
}
function report(results, verb, failed, historySaved) {
  let ok = 0, bytes = 0; const bad = [];
  for (const x of results) {
    const it = st.items.find((i) => i.id === x.id);
    if (x.ok) { ok++; if (it) { bytes += it.sizeBytes; it.trashed = verb === "Moved"; verb === "Moved" ? st.sel.delete(x.id) : st.sel.add(x.id); } }
    else bad.push(`${esc(it ? it.path : x.id)}: ${esc(x.error)}`);
  }
  if (ok) {
    let msg = `<b>${verb} ${ok} file${ok === 1 ? "" : "s"}${bytes ? ` (${fmt(bytes)})` : ""}.</b>`;
    if (verb === "Moved") msg += ' They still count toward your storage until the Drive trash is emptied. <button class="linkbtn" data-act="nav" data-page="history">View history</button>.';
    toast(msg, "ok");
  }
  if (historySaved === false) toast("The files moved, but we could not save this cleanup to your history. You can still restore them from the Drive trash.", "warn", 15000);
  if (bad.length) toast(`Could not change ${bad.length} file${bad.length === 1 ? "" : "s"}:<br>${bad.join("<br>")}`, "warn", 15000);
  if (failed) toast(esc(failed.message), "bad");
  renderPage();
}

/* ---------- account: profile, password, data ---------- */
function pageAccount() {
  const u = st.user, opts = (list, sel) => list.map((o) => { const label = o.label || o; return `<option ${label === sel ? "selected" : ""}>${esc(label)}</option>`; }).join("");
  const planLabel = (st.options.plans.find((p) => p.gb === u.storagePlanGb) || {}).label || "";
  put("#page", `<h1 class="h1">Account</h1><p class="muted">Signed in as <b>${esc(u.username)}</b> (${esc(u.email)}). Your username and email can’t be changed here yet.</p>
    <div class="card"><h2>Your details</h2><form data-form="account" novalidate><div class="grid">
      ${field("a-name", "Full name", "text", `maxlength="80" value="${esc(u.fullName)}"`)}${field("a-biz", "Business name", "text", `maxlength="80" value="${esc(u.businessName)}"`)}
      <label class="field" for="a-type">Type of business<select id="a-type">${opts(st.options.businessTypes, u.businessType)}</select></label>
      <label class="field" for="a-plan">Current Google storage plan<select id="a-plan">${opts(st.options.plans, planLabel)}</select></label>
      ${field("a-phone", "Phone number (optional)", "tel", `maxlength="20" value="${esc(u.phone)}"`)}</div>
      <p class="err" id="acctErr" role="alert"></p><button class="btn primary" type="submit">Save changes</button></form></div>
    <div class="card"><h2>Change password</h2><form data-form="pwchange" novalidate><div class="grid">${pwField("a-cur", "Current password", "current-password")}${pwField("a-new", "New password", "new-password")}${pwField("a-new2", "Confirm new password", "new-password")}</div>
      <p class="small muted">At least 8 characters, with a letter and a number.</p><p class="err" id="pwErr" role="alert"></p><button class="btn primary" type="submit">Change password</button></form></div>
    <div class="card"><h2>Your data</h2><p class="muted small">We keep your details, your Google Drive connection (scrambled), your cleanup history and your protection rules. Local cleanup results never leave your computer.</p>
      <div class="row"><a class="btn" href="/api/export" download>${ico("download")} Download my data</a><button class="btn" data-act="disconnect">Disconnect Google Drive</button></div></div>
    <div class="card danger-zone"><h2>Delete my account and data</h2><p class="muted small">This permanently deletes your profile, your Drive connection, your cleanup history and your protection rules. Files in Google Drive are not touched, and anything already in your Drive trash stays there until it is emptied.</p>
      <button class="btn danger" data-act="deletedialog">Delete my account and data…</button></div>`);
}
async function submitAccount() {
  put("#acctErr", "");
  const b = { fullName: val("#a-name"), businessName: val("#a-biz"), businessType: val("#a-type"), plan: val("#a-plan"), phone: val("#a-phone") };
  if (b.fullName.length < 2 || b.businessName.length < 2) return put("#acctErr", "Enter your name and your business name.");
  if (!b.businessType || !b.plan) return put("#acctErr", "Choose your business type and storage plan.");
  try { const j = await api("/api/account/update", b); st.user = j.user; if (j.user.storagePlanGb) st.plan.size = j.user.storagePlanGb; renderSide(); toast("Your details were saved.", "ok"); }
  catch (e) { put("#acctErr", esc(e.message)); }
}
async function submitPwChange() {
  put("#pwErr", "");
  const cur0 = ($("#a-cur") || {}).value || "", n1 = ($("#a-new") || {}).value || "", n2 = ($("#a-new2") || {}).value || "";
  if (!cur0) return put("#pwErr", "Enter your current password.");
  if (!strongPw(n1)) return put("#pwErr", "Password must be at least 8 characters with a letter and a number.");
  if (n1 !== n2) return put("#pwErr", "The two new passwords do not match.");
  try { await api("/api/password/change", { current: cur0, next: n1 }); toast("Your password was changed.", "ok"); pageAccount(); }
  catch (e) { put("#pwErr", esc(e.message)); }
}
function openDeleteDialog() {
  const d = $("#confirm");
  put("#confirm", `<form method="dialog"><h2 id="cTitle">Delete your account and data?</h2><p>This cannot be undone. Your profile, Drive connection, cleanup history and protection rules will be deleted.</p>
    ${pwField("d-pass", "Your password", "current-password")}<label class="field" for="d-word">Type DELETE to confirm<input type="text" id="d-word" autocomplete="off"></label><p class="err" id="dErr" role="alert"></p>
    <div class="row end"><button class="btn" value="cancel">Cancel</button><button type="button" class="btn danger" data-act="deleteaccount">Delete everything</button></div></form>`);
  if (d.showModal) d.showModal();
}
async function deleteAccount() {
  put("#dErr", "");
  if (val("#d-word") !== "DELETE") return put("#dErr", "Type DELETE to confirm.");
  try { await api("/api/account/delete", { password: ($("#d-pass") || {}).value || "", confirm: "DELETE" }); const d = $("#confirm"); if (d.close) d.close(); st.user = null; st.authView = "login"; resetWork(); route(); toast("Your account and data were deleted.", "ok"); }
  catch (e) { put("#dErr", esc(e.message)); }
}

/* ---------- local cleanup (this computer) ---------- */
const hasLocal = () => st.local.supported && typeof Local !== "undefined" && typeof Rules !== "undefined";
function localCalc() {
  const L = st.local, live = L.items.filter((i) => !i.trashed), chosen = live.filter((i) => L.sel.has(i.id));
  return { live, chosen, selB: sumBytes(chosen), gone: L.items.filter((i) => i.trashed) };
}
function pageLDash() {
  put("#page", `<div id="lhero" class="hero"></div><div id="lnotice"></div><section class="card scanbox" id="lscanbox"></section>
    <div id="lresults" ${st.local.scanned ? "" : "hidden"}><div id="lchips" class="chips"></div><div class="viz"><div id="donut"></div><div id="cards" class="cards"></div></div><div id="lcta" class="cta"></div></div>`);
  renderLScanbox(); if (st.local.scanned) renderDonut(ctxLocal());
}
function renderLHero() {
  const L = st.local; let t = "Free up space on this computer", sub = "Choose a folder, and the app finds copies, installers and junk. Everything stays on your computer.";
  if (!hasLocal()) { t = "Local cleanup needs Chrome or Edge"; sub = "Your browser can’t open folders on your computer. Open this page in Google Chrome or Microsoft Edge on a computer."; }
  else if (L.scanned) { const a = localCalc(); t = `${fmt(sumBytes(a.live))} can be cleaned`; sub = `${fmt(a.selB)} is selected. Files move to a quarantine folder, and the space is freed when you delete it.`; }
  put("#lhero", `<div class="hero-ic">${ico("pc")}</div><h1>${esc(t)}</h1><p>${esc(sub)}</p>`);
}
function renderLNotice() {
  const L = st.local;
  put("#lnotice", (L.scanned && L.protectedFiles ? `<div class="notice info" role="status">${ico("shield")} ${L.protectedFiles} file${L.protectedFiles === 1 ? "" : "s"} in your protected folders were skipped.</div>` : "")
    + (L.scanned && L.truncated ? '<div class="notice" role="status">This folder has a lot of files, so the scan stopped at 20,000. Choose a smaller folder for a full check.</div>' : "")
    + (L.scanned && L.skipped ? `<div class="notice" role="status">${L.skipped} group${L.skipped === 1 ? "" : "s"} of same-sized large files were not compared, to keep the scan quick.</div>` : ""));
}
function renderLScanbox() {
  const L = st.local;
  if (!hasLocal()) { put("#lscanbox", "<h2>Browser not supported</h2><p class='muted'>Folder access works in Google Chrome and Microsoft Edge on Windows, Mac and Linux. Firefox, Safari and phones can’t do it.</p>"); return; }
  if (L.scanning) { put("#lscanbox", `<h2>Scanning this computer…</h2><svg class="bar indet" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="bg" width="100" height="6" rx="3"/><rect class="fill-ind" width="35" height="6" rx="3"/></svg><p class="mt" id="lprogress">${esc(L.progress)}</p><p class="muted small">Reading only. Nothing is changed or uploaded.</p>`); return; }
  put("#lscanbox", `<h2>Choose a folder to scan</h2><p class="muted small">Try Downloads, Desktop or Documents. Your browser will ask permission. Everything stays on your computer: nothing is uploaded and no AI is used. System folders and browser caches are off limits to websites.</p>
    ${L.rootName ? `<p>${ico("folder")} Current folder: <b>${esc(L.rootName)}</b></p>` : ""}<button class="btn primary" data-act="lpick">${ico("folder")} ${L.rootName ? "Choose another folder and scan" : "Choose folder and scan"}</button>`);
}
function renderLChips() { if (st.local.scanned) put("#lchips", chipsHtml(ctxLocal(), st.local.protectedFiles ? `<span class="chip"><i></i>${st.local.protectedFiles} protected (skipped)</span>` : "")); }
function renderLCta() {
  if (!st.local.scanned) return;
  const a = localCalc(), n = a.chosen.length;
  put("#lcta", `<button class="btn primary cta" data-act="lmove" ${n ? "" : "disabled"}>${ico("sparkle")} ${n ? `Move ${fmt(a.selB)} to quarantine` : "Nothing selected"}</button>
    <p class="cta-sum">${n ? `This will move <b>${n} file${n === 1 ? "" : "s"}</b> (${fmt(a.selB)}) into a quarantine folder: ${mixText(a.chosen)}.` : "Tick files in the cards or on the Review page to choose what to clean."}</p>
    <p class="small muted">Nothing is deleted. You can restore files from Quarantine, and the space is freed only when you delete the quarantine there.</p>`);
}
function localBarHtml() {
  const a = localCalc();
  return `<div>Selected <b>${fmt(a.selB)}</b> (${a.chosen.length} file${a.chosen.length === 1 ? "" : "s"}). Files go to quarantine first.</div><div class="row mt"><button class="btn primary" data-act="lmove" ${a.chosen.length ? "" : "disabled"}>Move ${a.chosen.length || ""} selected to quarantine</button></div>`;
}
function updateLocal() { renderLHero(); renderLNotice(); renderLChips(); renderCards(ctxLocal()); renderLCta(); renderRvBar(); }
function pageLReview() {
  if (!st.local.scanned) { put("#page", `<h1 class="h1">Review files</h1><div class="card empty"><p>Scan a folder first, and the files it flags will appear here.</p><button class="btn primary" data-act="nav" data-page="ldash">Go to local cleanup</button></div>`); return; }
  reviewShell(ctxLocal());
}
async function pickFolder(thenScan) {
  if (!hasLocal()) return;
  try { const h = await window.showDirectoryPicker({ mode: "readwrite", id: "sc-local" }); st.local.root = h; st.local.rootName = h.name; }
  catch (e) { if (!e || e.name !== "AbortError") toast(esc((e && e.message) || "Could not open that folder."), "bad"); return; }
  if (thenScan) await localScan(); else await refreshQuarantine();
}
async function localScan() {
  const L = st.local; L.scanning = true; L.scanned = false; L.progress = "Starting…"; if (st.page === "ldash") pageLDash(); renderLHero();
  try {
    let rules = { folders: [], keywords: Rules.allKeywords([]) };
    try { const r = await getJson("/api/rules"); st.rules = r; rules = { folders: r.folders, keywords: Rules.allKeywords(r.keywords) }; } catch (e) { /* use the built-in words */ }
    const sc = await Local.scanDirectory(L.root, {}, (p) => put("#lprogress", `Looking through your files… ${p.files.toLocaleString("en-US")} found`));
    const dup = await Local.findDuplicates(sc.files, sc.refs, {}, (p) => put("#lprogress", `Comparing files to find copies… ${p.hashed} checked`));
    const cl = Local.classify(sc.files, dup.dups, rules);
    L.items = cl.items.map((i) => ({ ...i, trashed: false })); L.refs = sc.refs; L.protectedFiles = cl.protectedFiles; L.skipped = dup.skipped; L.truncated = sc.truncated;
    L.total = { files: sc.files.length, bytes: sc.files.reduce((a, f) => a + f.size, 0) };
    L.sel = new Set(L.items.filter((i) => i.safety === "verified" || (i.type === "junk" && i.safety !== "review")).map((i) => i.id));
    L.scanned = true; L.filter = ""; L.chip = "all"; L.typeFilter = null;
    toast(esc(`Checked ${L.total.files.toLocaleString("en-US")} file${L.total.files === 1 ? "" : "s"} (${fmt(L.total.bytes)}) in “${L.rootName}”.`), "ok");
    await refreshQuarantine();
  } catch (e) { toast(esc((e && e.message) || "The scan stopped."), "bad"); }
  finally { L.scanning = false; if (st.page === "ldash") pageLDash(); updateDynamic(); }
}
async function doLocalMove() {
  const L = st.local, chosen = L.items.filter((i) => !i.trashed && L.sel.has(i.id)); if (!chosen.length) return;
  if (!(await askConfirm(chosen, { title: "Move to quarantine?", intro: `will be moved into a folder named ${Local.QDIR} inside “${L.rootName}”. Nothing is deleted. Space is freed only when you delete the quarantine.`, ok: "Move to quarantine" }))) return;
  openProgress("Moving files…", chosen.length);
  let out; try { out = await Local.quarantineMove(L.root, chosen, L.refs, (p) => setProgress(p.done, p.total)); } catch (e) { closeProgress(); toast(esc((e && e.message) || "Could not move the files."), "bad"); return; }
  closeProgress();
  let ok = 0, bytes = 0; const bad = [];
  for (const r of out.results) {
    const it = L.items.find((i) => i.id === r.id);
    if (r.ok) { ok++; if (it) { it.trashed = true; bytes += it.sizeBytes; L.sel.delete(it.id); } } else bad.push(`${esc(it ? it.path : r.id)}: ${esc(r.error)}`);
  }
  if (ok) toast(`<b>Moved ${ok} file${ok === 1 ? "" : "s"} (${fmt(bytes)}) to quarantine.</b> Delete the quarantine to free the space. <button class="linkbtn" data-act="nav" data-page="lquar">Open Quarantine</button>`, "ok");
  if (bad.length) toast(`Could not move ${bad.length} file${bad.length === 1 ? "" : "s"}. They were left where they were:<br>${bad.join("<br>")}`, "warn", 15000);
  await refreshQuarantine(); renderPage();
}
async function refreshQuarantine() {
  const L = st.local;
  if (hasLocal() && L.root) { try { L.runs = await Local.listQuarantine(L.root); } catch (e) { toast(esc((e && e.message) || "Could not read the quarantine."), "bad"); } }
  if (st.page === "lquar") renderQuar(); renderSide();
}
function pageLQuar() {
  put("#page", `<h1 class="h1">Quarantine</h1><p class="muted">Files you cleaned are kept here, inside the folder you chose, until you delete them. <b>Space is freed only when you delete a quarantine.</b> Deleting here is permanent and does not use the Recycle Bin.</p><div id="quarBody"></div>`);
  renderQuar();
}
function renderQuar() {
  const L = st.local;
  if (!hasLocal()) { put("#quarBody", '<div class="card empty"><p>Local cleanup needs Google Chrome or Microsoft Edge on a computer.</p></div>'); return; }
  if (!L.root) { put("#quarBody", `<div class="card empty"><p>Choose the folder you cleaned, and its quarantine will appear here.</p><button class="btn primary" data-act="lopen">${ico("folder")} Choose folder</button></div>`); return; }
  const head = `<p>${ico("folder")} Folder: <b>${esc(L.rootName)}</b> <button class="linkbtn" data-act="lopen">Choose another</button></p>`;
  if (!L.runs || !L.runs.length) { put("#quarBody", head + '<div class="card empty"><p>Nothing in quarantine.</p></div>'); return; }
  put("#quarBody", head + L.runs.map((r) => `<div class="card"><div class="row between"><div><b>${esc(r.name)}</b><div class="muted small">${r.items.length} file${r.items.length === 1 ? "" : "s"} · ${fmt(r.bytes)}</div></div>
    <div class="row"><button class="btn" data-act="lrestore" data-run="${esc(r.name)}">${ico("restore")} Restore</button><button class="btn danger" data-act="ldelete" data-run="${esc(r.name)}">Delete permanently</button></div></div>
    <details><summary class="small">Show files</summary>${r.items.map((i) => `<div class="file"><div class="info"><b>${esc(i.rel)}</b></div><div class="size">${fmt(i.size)}</div></div>`).join("") || '<p class="empty">No file list was saved for this one.</p>'}</details></div>`).join(""));
}
async function restoreRunUi(name) {
  const L = st.local, run = (L.runs || []).find((r) => r.name === name); if (!run || !L.root) return;
  openProgress("Restoring files…", run.items.length);
  let res; try { res = await Local.restoreRun(L.root, name, (p) => setProgress(p.done, p.total)); } catch (e) { closeProgress(); toast(esc((e && e.message) || "Could not restore."), "bad"); return; }
  closeProgress();
  const ok = res.filter((r) => r.ok).length, bad = res.filter((r) => !r.ok);
  if (ok) toast(`<b>Restored ${ok} file${ok === 1 ? "" : "s"}.</b> Scan again to see them in your list.`, "ok");
  if (bad.length) toast(`Could not restore ${bad.length}, so they stay in quarantine:<br>${bad.map((b) => `${esc(b.rel)}: ${esc(b.error)}`).join("<br>")}`, "warn", 15000);
  await refreshQuarantine();
}
async function deleteRunUi(name) {
  const L = st.local, run = (L.runs || []).find((r) => r.name === name); if (!run || !L.root) return;
  if (!(await askTyped("Delete permanently?", `This permanently deletes ${run.items.length} file${run.items.length === 1 ? "" : "s"} (${fmt(run.bytes)}) from your computer. It cannot be undone, and the files do not go to the Recycle Bin.`, "DELETE", "Delete permanently"))) return;
  try { await Local.deleteRunForever(L.root, name); toast(`<b>Deleted ${fmt(run.bytes)} for good.</b> That space is now free.`, "ok"); } catch (e) { toast(esc((e && e.message) || "Could not delete."), "bad"); }
  await refreshQuarantine();
}

/* ---------- events (no inline handlers, so the strict security policy holds) ---------- */
function setNav(open) { st.navOpen = open; const s = $("#side"), c = $("#scrim"); if (s && s.classList) s.classList.toggle("open", open); if (c) c.hidden = !open; }
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act, c = cur(); if (b.tagName !== "A") e.preventDefault();
  const handlers = {
    scan: doScan, trash: doTrash, theme: () => applyTheme(st.theme === "dark" ? "light" : "dark"), signout: signOut, disconnect: disconnectDrive,
    authview: () => {
      st.authView = b.dataset.view;
      if (st.authView === "login" || st.authView === "signup") history.replaceState(null, "", "/" + st.authView);
      renderAuth();
    },
    togglepw: () => { const i = $("#" + b.dataset.target); if (i) { const show = i.type === "password"; i.type = show ? "text" : "password"; b.textContent = show ? "Hide" : "Show"; } },
    resendconfirm: () => resendConfirm(b.dataset.ident), nav: () => goPage(b.dataset.page),
    group: () => { st.open[b.dataset.group] = !st.open[b.dataset.group]; renderSide(); },
    opennav: () => setNav(true), closenav: () => setNav(false),
    dismiss: () => { st.toasts = st.toasts.filter((t) => String(t.id) !== b.dataset.id); renderToasts(); },
    selverified: () => { c.sel.clear(); selectWhere((i) => i.safety === "verified", true, c); updateDynamic(); },
    toggletype: () => { const x = typeStats(c).find((s) => s.t === b.dataset.type); if (x) { x.elig.forEach((i) => (x.all ? c.sel.delete(i.id) : c.sel.add(i.id))); updateDynamic(); } },
    opentype: () => { const k = c.mode; goPage(k === "local" ? "lreview" : "review"); const n = k === "local" ? ctxLocal() : ctxCloud(); n.S.typeFilter = b.dataset.type; n.S.chip = "all"; renderPage(); },
    cleartype: () => { c.S.typeFilter = null; renderRvChips(c); renderRvList(c); },
    chip: () => { c.S.chip = b.dataset.chip; renderRvChips(c); renderRvList(c); },
    selgroup: () => { selectWhere((i) => i.safety === b.dataset.g && visible(i, c), true, c); renderRvList(c); updateDynamic(); },
    cleargroup: () => { selectWhere((i) => i.safety === b.dataset.g && visible(i, c), false, c); renderRvList(c); updateDynamic(); },
    focustype: () => { st.focusType = st.focusType === b.dataset.type ? null : b.dataset.type; applyFocus(); },
    removerule: () => removeRule(b.dataset.kind, b.dataset.value),
    restoreids: () => { const run = b.dataset.run && (st.history || []).find((r) => r.id === b.dataset.run); restoreIds(run ? run.items.filter((i) => i.status === "trashed").map((i) => i.id) : [b.dataset.id]); },
    deletedialog: openDeleteDialog, deleteaccount: deleteAccount,
    lpick: () => pickFolder(true), lopen: () => pickFolder(false), lmove: doLocalMove, lrestore: () => restoreRunUi(b.dataset.run), ldelete: () => deleteRunUi(b.dataset.run),
  };
  if (handlers[a]) handlers[a]();
});
document.addEventListener("submit", (e) => {
  if (e.target.method === "dialog") return;
  e.preventDefault(); const f = e.target.dataset && e.target.dataset.form;
  ({ login: submitLogin, signup1: submitSignup1, signup2: submitProfile, forgot: submitForgot, reset: submitReset, account: submitAccount, pwchange: submitPwChange,
    "rule-folder": () => addRule("folder"), "rule-keyword": () => addRule("keyword") }[f] || (() => {}))();
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.matches && t.matches("input[type=checkbox][data-id]")) { const c = cur(); t.checked ? c.sel.add(t.dataset.id) : c.sel.delete(t.dataset.id); updateDynamic(); }
  else if (t.id === "cAck") { const ok = $("#cOk"); if (ok) ok.disabled = !t.checked; }
});
document.addEventListener("input", (e) => {
  const id = e.target.id || "";
  if (id.startsWith("pl-")) { st.plan[id.slice(3)] = +e.target.value || 0; updateDynamic(); }
  else if (id === "filter") { const c = cur(); c.S.filter = e.target.value.trim().toLowerCase(); renderRvList(c); }
  else if (id === "link") st.link = e.target.value;
  else if (id === "tWord") { const ok = $("#cOk"); if (ok) ok.disabled = e.target.value !== $("#confirm").dataset.word; }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && st.navOpen) setNav(false);
  if ((e.key === "Enter" || e.key === " ") && e.target.dataset && e.target.dataset.seg) { e.preventDefault(); st.focusType = st.focusType === e.target.dataset.type ? null : e.target.dataset.type; applyFocus(); }
  else if (e.key === "Enter" && e.target.id === "link") doScan();
});
function hover(e) { const el = e.target.closest && e.target.closest("[data-seg], .cat[data-type]"), k = el ? el.dataset.seg || el.dataset.type : null; if (k !== st.hoverType) { st.hoverType = k; applyFocus(); } }
document.addEventListener("mouseover", hover); document.addEventListener("focusin", hover);
document.addEventListener("toggle", (e) => { const d = e.target; if (d.tagName === "DETAILS" && d.dataset.g) d.open ? st.closed.delete(d.dataset.g) : st.closed.add(d.dataset.g); }, true);

/* ---------- start ---------- */
function handleHash() {
  const h = new URLSearchParams(String(location.hash || "").replace(/^#/, "")), type = h.get("type"), token = h.get("access_token"), error = h.get("error_code") || h.get("error");
  if (!type && !token && !error) return;
  if (error) toast("That email link has expired or was already used. Request a new one.", "warn");
  else if (type === "recovery" && token) { st.recovery = token; st.authView = "reset"; route(); }
  else toast("Email confirmed. You can log in now.", "ok");
  history.replaceState(null, "", location.pathname);
}
st.theme = document.documentElement.getAttribute("data-theme") || "dark";
$("#progress").addEventListener("cancel", (e) => e.preventDefault());
loadStatus().then(() => {
  handleHash();
  const q = new URLSearchParams(location.search).get("drive"), msg = {
    ok: ["Google Drive connected. Welcome!", "ok"], cancelled: ["Google Drive was not connected. You can try again.", "warn"], failed: ["Google did not accept the connection. Try again.", "bad"],
    norefresh: ["Google did not give lasting access. Try again and approve every option.", "bad"], expired: ["Your session ended. Log in and connect again.", "warn"], profile: ["Finish your details first.", "warn"] }[q];
  if (msg) toast(msg[0], msg[1]);
  if (q) history.replaceState(null, "", location.pathname);
});
