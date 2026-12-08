// Local cleanup: scans a folder on THIS computer using the browser's folder access (Chrome or Edge on a computer).
// Nothing is uploaded. Files are only moved into a quarantine folder inside the folder you picked, and only after you approve.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./rules.js")); else root.Local = factory(root.Rules);
})(typeof self !== "undefined" ? self : this, function (Rules) {
  const QDIR = "_StorageCleaner_Quarantine";
  const LIMITS = { maxFiles: 20000, maxDepth: 15, minDup: 1024, full: 128 * 1048576, sample: 1048576, budget: 3 * 1073741824, large: 200 * 1048576, oldMin: 5 * 1048576, oldYears: 2 };
  const INSTALLER = new Set(["exe", "msi", "dmg", "pkg", "apk", "appimage", "deb", "rpm"]);
  const JUNK_EXT = new Set(["tmp", "temp", "log", "dmp", "chk", "crdownload", "part"]);
  const JUNK_NAME = new Set(["thumbs.db", ".ds_store"]);
  const DOC = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx", "pdf", "txt", "csv", "odt", "ods", "psd", "ai", "indd", "dwg", "key", "pages", "numbers", "jpg", "jpeg", "png", "heic", "raw", "cr2", "nef"]);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const extOf = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || "";
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

  // ---- 1. Walk the folder ----
  async function scanDirectory(rootDir, opts = {}, onProgress = () => {}) {
    const L = { ...LIMITS, ...opts }, files = [], refs = new Map(); let truncated = false;
    async function walk(dir, prefix, depth) {
      if (depth > L.maxDepth) return;
      for await (const [name, h] of dir.entries()) {
        if (files.length >= L.maxFiles) { truncated = true; return; }
        if (h.kind === "directory") { if (prefix === "" && name === QDIR) continue; await walk(h, prefix + name + "/", depth + 1); if (truncated) return; }
        else if (h.kind === "file") {
          try { const f = await h.getFile(); files.push({ rel: prefix + name, name, size: f.size, modified: f.lastModified }); refs.set(prefix + name, { dir, name, handle: h }); } catch (e) { /* locked or unreadable: skip it */ }
          if (files.length % 200 === 0) { onProgress({ files: files.length }); await tick(); }
        }
      }
    }
    await walk(rootDir, "", 0); onProgress({ files: files.length });
    return { files, refs, truncated };
  }

  // ---- 2. Find copies. Same size first, then a fingerprint of the content ----
  async function fingerprint(handle, size, L) {
    const f = await handle.getFile(), sub = globalThis.crypto.subtle;
    if (size <= L.full) return { mode: "full", hash: hex(await sub.digest("SHA-256", await f.arrayBuffer())) };
    const head = new Uint8Array(await f.slice(0, L.sample).arrayBuffer()), tail = new Uint8Array(await f.slice(size - L.sample, size).arrayBuffer()), sz = new TextEncoder().encode(":" + size + ":");
    const all = new Uint8Array(head.length + tail.length + sz.length); all.set(head, 0); all.set(tail, head.length); all.set(sz, head.length + tail.length);
    return { mode: "sampled", hash: hex(await sub.digest("SHA-256", all)) };
  }
  // Returns Map(rel -> { keep, mode }). "full" means every byte was compared by fingerprint. "sampled" (very large files) is a strong hint only.
  async function findDuplicates(files, refs, opts = {}, onProgress = () => {}) {
    const L = { ...LIMITS, ...opts }, bySize = new Map(), dups = new Map(); let budget = L.budget, skipped = 0, done = 0;
    for (const f of files) if (f.size >= L.minDup) (bySize.get(f.size) || bySize.set(f.size, []).get(f.size)).push(f);
    for (const [size, list] of bySize) {
      if (list.length < 2) continue;
      const cost = (size <= L.full ? size : 2 * L.sample) * list.length;
      if (cost > budget) { skipped++; continue; }
      budget -= cost;
      const groups = new Map();
      for (const f of list) {
        try { const fp = await fingerprint(refs.get(f.rel).handle, size, L), k = fp.mode + ":" + fp.hash; (groups.get(k) || groups.set(k, []).get(k)).push({ f, mode: fp.mode }); } catch (e) { /* unreadable: skip */ }
        onProgress({ hashed: ++done });
      }
      for (const g of groups.values()) {
        if (g.length < 2) continue;
        g.sort((a, b) => a.f.modified - b.f.modified || (a.f.rel < b.f.rel ? -1 : 1));
        for (const x of g.slice(1)) dups.set(x.f.rel, { keep: g[0].f.rel, mode: x.mode });
      }
      await tick();
    }
    return { dups, skipped };
  }

  // ---- 3. Sort what was found. No AI here: simple rules only ----
  function classify(files, dups, rules = {}, opts = {}, now = Date.now()) {
    const L = { ...LIMITS, ...opts }, cutoff = now - L.oldYears * 365 * 864e5, items = []; let protectedFiles = 0;
    for (const f of files) {
      if (Rules.folderMatch(f.rel, rules.folders)) { protectedFiles++; continue; }
      const lower = f.name.toLowerCase(), ext = extOf(f.name), d = dups.get(f.rel);
      let type = null, safety = "suggested", note = "";
      if (d) { type = "dup"; safety = d.mode === "full" ? "verified" : "suggested"; note = d.mode === "full" ? `Exact copy of “${d.keep}”.` : `Probably a copy of “${d.keep}” (very large file, checked by sampling).`; }
      else if (JUNK_EXT.has(ext) || JUNK_NAME.has(lower) || lower.startsWith("~$")) { type = "junk"; note = "Temporary or log file."; }
      else if (INSTALLER.has(ext)) { type = "installer"; note = "Installer. It can be downloaded again."; }
      else if (f.size >= L.large) { type = "large"; note = "Very large file."; }
      else if (f.modified < cutoff && f.size >= L.oldMin) { type = "old"; note = "Not changed for over two years."; }
      if (!type) continue;
      if ((type === "large" || type === "old") && DOC.has(ext)) { safety = "review"; note += " It looks like a document or photo."; }
      const kw = Rules.keywordMatch(f.rel, rules.keywords);
      if (kw) { safety = "review"; note += ` Contains your flagged word “${kw}”.`; }
      items.push({ id: f.rel, name: f.name, path: f.rel, sizeBytes: f.size, modified: new Date(f.modified).toISOString(), type, safety, note, canTrash: true, flag: kw ? "keyword" : undefined, source: d ? (d.mode === "full" ? "hash" : "sampled") : "rule" });
    }
    return { items, protectedFiles };
  }

  // ---- 4. Quarantine: move files into a folder inside the one you picked, never delete ----
  const stampOf = (now) => new Date(now).toISOString().slice(0, 19).replace(/[:T]/g, "-");
  async function ensureDir(dir, segs) { let d = dir; for (const s of segs) d = await d.getDirectoryHandle(s, { create: true }); return d; }
  async function copyVerified(srcHandle, destDir, name) {
    const f = await srcHandle.getFile(), dest = await destDir.getFileHandle(name, { create: true }), w = await dest.createWritable();
    await f.stream().pipeTo(w); // closes the writable when finished
    if ((await dest.getFile()).size !== f.size) { try { await destDir.removeEntry(name); } catch (e) {} throw new Error("The copy did not match the original, so nothing was removed."); }
  }
  async function writeText(dir, name, text) { const h = await dir.getFileHandle(name, { create: true }), w = await h.createWritable(); await w.write(text); await w.close(); }
  // The original is removed only after the copy is verified. If anything fails, the original stays where it was.
  async function quarantineMove(rootDir, items, refs, onProgress = () => {}, now = Date.now()) {
    const q = await rootDir.getDirectoryHandle(QDIR, { create: true }), name = stampOf(now), run = await q.getDirectoryHandle(name, { create: true });
    const results = [], moved = []; let n = 0;
    for (const it of items) {
      try {
        const ref = refs.get(it.path); if (!ref) throw new Error("File not found. Scan again.");
        const segs = it.path.split("/"), file = segs.pop(), dest = await ensureDir(run, segs);
        await copyVerified(ref.handle, dest, file);
        try { await ref.dir.removeEntry(file); } catch (e) { try { await dest.removeEntry(file); } catch (e2) {} throw new Error("Could not remove the original, so the copy was undone."); }
        moved.push({ rel: it.path, size: it.sizeBytes }); results.push({ id: it.id, ok: true });
      } catch (e) { results.push({ id: it.id, ok: false, error: e.message || "Could not move this file." }); }
      onProgress({ done: ++n, total: items.length }); if (n % 5 === 0) await tick();
    }
    if (moved.length) await writeText(run, "manifest.json", JSON.stringify({ version: 1, created: new Date(now).toISOString(), items: moved }));
    else { try { await q.removeEntry(name, { recursive: true }); } catch (e) {} }
    return { runName: name, results, moved };
  }
  async function readManifest(runDir) {
    try { return JSON.parse(await (await (await runDir.getFileHandle("manifest.json")).getFile()).text()).items || []; } catch (e) { return []; }
  }
  async function listQuarantine(rootDir) {
    let q; try { q = await rootDir.getDirectoryHandle(QDIR); } catch (e) { return []; }
    const runs = [];
    for await (const [name, h] of q.entries()) if (h.kind === "directory") { const items = await readManifest(h); runs.push({ name, items, bytes: items.reduce((a, i) => a + i.size, 0) }); }
    return runs.sort((a, b) => (a.name < b.name ? 1 : -1));
  }
  const exists = async (dir, segs, name) => { try { await (await ensureDirNoCreate(dir, segs)).getFileHandle(name); return true; } catch (e) { return false; } };
  async function ensureDirNoCreate(dir, segs) { let d = dir; for (const s of segs) d = await d.getDirectoryHandle(s); return d; }
  async function restoreRun(rootDir, runName, onProgress = () => {}) {
    const q = await rootDir.getDirectoryHandle(QDIR), run = await q.getDirectoryHandle(runName), items = await readManifest(run), results = [], left = []; let n = 0;
    for (const it of items) {
      const segs = it.rel.split("/"), file = segs.pop();
      try {
        if (await exists(rootDir, segs, file)) throw new Error("A file with that name is already in the original place.");
        const from = await ensureDirNoCreate(run, segs), dest = await ensureDir(rootDir, segs);
        await copyVerified(await from.getFileHandle(file), dest, file);
        await from.removeEntry(file); results.push({ rel: it.rel, ok: true });
      } catch (e) { left.push(it); results.push({ rel: it.rel, ok: false, error: e.message || "Could not restore this file." }); }
      onProgress({ done: ++n, total: items.length });
    }
    if (!left.length) await q.removeEntry(runName, { recursive: true }); else await writeText(run, "manifest.json", JSON.stringify({ version: 1, items: left }));
    return results;
  }
  // Permanent. This is the step that actually frees the space.
  async function deleteRunForever(rootDir, runName) { const q = await rootDir.getDirectoryHandle(QDIR); await q.removeEntry(runName, { recursive: true }); }

  return { QDIR, LIMITS, scanDirectory, findDuplicates, classify, quarantineMove, listQuarantine, restoreRun, deleteRunForever, extOf };
});
