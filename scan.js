// Core logic: list a Google Drive folder, find exact duplicates, ask Gemini Flash to judge the rest,
// and move files to (or back from) the Drive trash.
const Rules = require("./public/rules.js");
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
const MAX_FILES = 1500;
const fail = (message, status) => Object.assign(new Error(message), { status });

function folderId(link) {
  const s = String(link || "");
  const m = s.match(/\/folders\/([\w-]+)/) || s.match(/[?&]id=([\w-]+)/);
  return m ? m[1] : null;
}

async function listFolder(id, prefix, ctx, out) {
  let pageToken;
  do {
    const u = new URL(DRIVE);
    u.searchParams.set("q", `'${id}' in parents and trashed=false`);
    u.searchParams.set("fields", "nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime,capabilities/canTrash)");
    u.searchParams.set("pageSize", "1000");
    u.searchParams.set("supportsAllDrives", "true");
    u.searchParams.set("includeItemsFromAllDrives", "true");
    if (pageToken) u.searchParams.set("pageToken", pageToken);
    const opts = {};
    if (ctx.token) opts.headers = { Authorization: "Bearer " + ctx.token };
    else u.searchParams.set("key", ctx.driveKey);
    const r = await ctx.fetch(u, opts);
    if (!r.ok) {
      if (r.status === 401) throw fail("Your Google sign-in expired. Sign in again.", 401);
      if (r.status === 403 || r.status === 404)
        throw fail("Could not read that folder. Sign in with Google, or share it as “Anyone with the link”, and check the Drive API is enabled.", 400);
      throw fail("Google Drive request failed (" + r.status + ").", 502);
    }
    const j = await r.json();
    for (const f of j.files || []) {
      if (out.length >= MAX_FILES) return;
      if (f.mimeType === FOLDER) await listFolder(f.id, prefix + f.name + "/", ctx, out);
      else out.push({ id: f.id, name: f.name, path: prefix + f.name, size: Number(f.size || 0), md5: f.md5Checksum || null,
        modified: f.modifiedTime || "", canTrash: !(f.capabilities && f.capabilities.canTrash === false) });
    }
    pageToken = j.nextPageToken;
  } while (pageToken && out.length < MAX_FILES);
}

// Exact duplicates share a checksum. No AI needed. The oldest copy is kept.
function findDuplicates(files) {
  const groups = new Map();
  for (const f of files) {
    if (!f.md5 || f.size <= 0) continue;
    if (!groups.has(f.md5)) groups.set(f.md5, []);
    groups.get(f.md5).push(f);
  }
  const dups = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.modified.localeCompare(b.modified));
    const [keep, ...rest] = g;
    for (const f of rest) dups.push({ ...f, category: "safe", source: "checksum", note: `Exact duplicate of “${keep.path}”.` });
  }
  return dups;
}

// Only large or old files go to the AI, to keep cost and sharing low.
function pickCandidates(files, dupIds) {
  const cutoff = Date.now() - 2 * 365 * 864e5;
  return files
    .filter((f) => !dupIds.has(f.id) && (f.size >= 20 * 1048576 || (f.modified && new Date(f.modified).getTime() < cutoff)))
    .sort((a, b) => b.size - a.size)
    .slice(0, 150);
}

const RETRY_CODES = new Set([429, 500, 502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Calls Gemini and retries when Google says it is busy. Returns null if it stays busy.
async function callGemini(prompt, ctx) {
  const body = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json" } });
  for (const model of [ctx.model, ctx.fallbackModel].filter(Boolean)) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await ctx.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": ctx.geminiKey }, body,
      });
      if (r.ok) return r.json();
      if (!RETRY_CODES.has(r.status)) throw fail("Gemini rejected the request (" + r.status + "). Check GEMINI_API_KEY and GEMINI_MODEL.", 502);
      if (attempt < 2) await sleep(ctx.retryMs * (attempt === 0 ? 1 : 2.5));
    }
  }
  return null;
}

async function classify(cands, ctx) {
  if (!cands.length) return { judged: [], aiUnavailable: false };
  const list = cands.map((f, i) => ({ i, path: f.path, mb: Math.round(f.size / 1048576), modified: f.modified.slice(0, 10) }));
  const prompt =
    "You help a small business free up cloud storage. Judge each file using ONLY its path, size and last-modified date. " +
    'Categories: "safe" = clearly disposable (installers, temp or cache files); ' +
    '"probable" = likely unneeded (old backups, old raw videos, abandoned old projects); ' +
    '"review" = could be important (contracts, tax, accounting, HR, legal, client work, master copies) or you are unsure. ' +
    "Never call a file a copy because of its name, such as (1) or copy. Exact copies are detected separately. " +
    "When unsure choose review. Reply with a JSON array only: " +
    '[{"i":number,"category":"safe|probable|review","note":"one short sentence"}]\n\nFiles:\n' + JSON.stringify(list);
  const j = await callGemini(prompt, ctx);
  if (!j) {
    // Gemini stayed busy: still return the scan, with these files left for the owner to review.
    return { aiUnavailable: true, judged: cands.map((f) => ({ ...f, category: "review", source: "none", note: "Gemini was busy, so this file was not judged. Owner should review." })) };
  }
  let arr = [];
  try { arr = JSON.parse(j.candidates[0].content.parts[0].text); } catch (e) {}
  const byI = new Map((Array.isArray(arr) ? arr : []).map((x) => [x.i, x]));
  return { aiUnavailable: false, judged: cands.map((f, i) => {
    const x = byI.get(i);
    const ok = x && ["safe", "probable", "review"].includes(x.category);
    return { ...f, category: ok ? x.category : "review", source: "ai", note: ok && x.note ? String(x.note).slice(0, 160) : "No AI judgment returned. Owner should review." };
  }) };
}

// token is optional: with a Google sign-in token the app can read private folders.
// rules = { folders: [protected folder names or paths], keywords: [flagged words] } (see public/rules.js)
async function scan(link, env, fetchImpl = fetch, token = null, rules = {}) {
  if (String(link || "").length > 500) throw fail("That link is too long.", 400);
  const id = folderId(link);
  if (!id) throw fail("Paste a Google Drive folder link.", 400);
  const ctx = { fetch: fetchImpl, token, driveKey: env.GOOGLE_API_KEY, geminiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || "gemini-flash-latest", fallbackModel: env.GEMINI_FALLBACK_MODEL || null, retryMs: Number(env.GEMINI_RETRY_MS ?? 2000) };
  if (!ctx.geminiKey || (!ctx.driveKey && !ctx.token)) throw fail("Server is missing GOOGLE_API_KEY or GEMINI_API_KEY (see README).", 500);
  const all = [];
  await listFolder(id, "", ctx, all);
  // Files in protected folders are set aside first: never flagged, never sent to the AI.
  const files = all.filter((f) => !Rules.folderMatch(f.path, rules.folders));
  const protectedFiles = all.length - files.length;
  const word = (f) => Rules.keywordMatch(f.path, rules.keywords);
  const dups = findDuplicates(files).map((d) => { const k = word(d); return k ? { ...d, category: "review", flag: "keyword", keyword: k, note: d.note + ` Contains your flagged word “${k}”.` } : d; });
  const dupIds = new Set(dups.map((f) => f.id));
  // Large or old files that contain a flagged word are marked for review and are not sent to the AI.
  const aiCands = [], ruled = [];
  for (const f of pickCandidates(files, dupIds)) {
    const k = word(f);
    if (k) ruled.push({ ...f, category: "review", source: "rule", flag: "keyword", keyword: k, note: `Contains your flagged word “${k}”. Not sent to the AI.` }); else aiCands.push(f);
  }
  const { judged, aiUnavailable } = await classify(aiCands, ctx);
  const items = [...dups, ...judged, ...ruled].map((f) => ({ id: f.id, name: f.name, path: f.path, sizeBytes: f.size, category: f.category, source: f.source, note: f.note, canTrash: f.canTrash, modified: f.modified, flag: f.flag, keyword: f.keyword }));
  return { totalFiles: all.length, totalBytes: all.reduce((s, f) => s + f.size, 0), truncated: all.length >= MAX_FILES, aiUnavailable, protectedFiles, items };
}

// Moves files to the Drive trash (trashed = true) or back out of it (false). Never deletes permanently.
async function setTrashed(ids, token, trashed, fetchImpl = fetch) {
  const results = [];
  for (const id of ids) {
    if (!/^[\w-]+$/.test(String(id))) { results.push({ id, ok: false, error: "Invalid file ID" }); continue; }
    try {
      const r = await fetchImpl(`${DRIVE}/${id}?supportsAllDrives=true&fields=id`, {
        method: "PATCH",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ trashed }),
      });
      if (r.ok) results.push({ id, ok: true });
      else results.push({ id, ok: false, error: r.status === 401 ? "Sign-in expired. Sign in again." : r.status === 403 ? "You don’t have permission to trash this file." : r.status === 404 ? "File not found." : "Drive error " + r.status });
    } catch (e) { results.push({ id, ok: false, error: "Network error." }); }
  }
  return results;
}

module.exports = { scan, folderId, findDuplicates, setTrashed };
