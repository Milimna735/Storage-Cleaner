// Protected folders and flagged keywords. One file, used by both the server and the browser.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(); else root.Rules = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // Always on. People can add their own on the Protection page.
  const DEFAULT_KEYWORDS = ["contract", "agreement", "payroll", "tax", "invoice", "receipt", "passport", "confidential", "audit", "legal"];
  const norm = (s) => String(s || "").trim().toLowerCase().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
  // Does this file sit inside a protected folder? A plain name ("Accounting") matches any folder with that name.
  // A path ("Clients/Acme") matches that folder and everything below it.
  function folderMatch(path, folders) {
    const p = String(path || "").toLowerCase().replace(/\\/g, "/"), segs = p.split("/").slice(0, -1);
    for (const f of folders || []) {
      const r = norm(f); if (!r) continue;
      if (r.includes("/")) { if (p.startsWith(r + "/")) return f; } else if (segs.includes(r)) return f;
    }
    return null;
  }
  // Does the file or folder name contain a flagged word?
  function keywordMatch(path, keywords) {
    const p = String(path || "").toLowerCase();
    for (const k of keywords || []) { const w = String(k).trim().toLowerCase(); if (w && p.includes(w)) return k; }
    return null;
  }
  // Checks and tidies a value typed by the user. Returns null if it is not acceptable.
  function cleanValue(kind, v) {
    let s = String(v || "").trim().replace(/\s+/g, " ");
    if (kind === "folder") s = s.replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
    if (!s || s.length > 60 || s.split("/").includes("..") || s.split("/").includes(".")) return null;
    if (!/^[A-Za-z0-9 _\-./&]+$/.test(s)) return null;
    if (kind === "keyword") { s = s.toLowerCase(); if (s.length < 2 || s.includes("/")) return null; }
    return s;
  }
  const allKeywords = (custom) => [...new Set([...DEFAULT_KEYWORDS, ...(custom || []).map((k) => String(k).toLowerCase())])];
  return { DEFAULT_KEYWORDS, norm, folderMatch, keywordMatch, cleanValue, allKeywords };
});
