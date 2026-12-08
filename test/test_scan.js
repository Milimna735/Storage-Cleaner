// Checks the logic with simulated Google and Gemini replies. Run: node test/test_scan.js
const assert = require("assert");
const { scan, folderId, setTrashed } = require("../scan");
const MB = 1048576, F = "application/vnd.google-apps.folder";
const tree = {
  ROOT: [
    { id: "f1", name: "Sub", mimeType: F },
    { id: "a", name: "backup_2021.zip", size: String(100 * MB), md5Checksum: "X", modifiedTime: "2021-03-01T00:00:00Z" },
    { id: "b", name: "backup_2021 (1).zip", size: String(100 * MB), md5Checksum: "X", modifiedTime: "2022-01-01T00:00:00Z" },
    { id: "c", name: "Setup.exe", size: String(30 * MB), md5Checksum: "Y", modifiedTime: "2026-05-01T00:00:00Z" },
    { id: "d", name: "Supplier_Contract.pdf", size: String(1 * MB), md5Checksum: "Z", modifiedTime: "2019-01-01T00:00:00Z" },
    { id: "e", name: "notes.txt", size: "1000", md5Checksum: "W", modifiedTime: "2026-10-01T00:00:00Z" },
    { id: "z", name: "Shared_Old.mov", size: String(50 * MB), md5Checksum: "S", modifiedTime: "2020-01-01T00:00:00Z", capabilities: { canTrash: false } },
  ],
  f1: [
    { id: "g", name: "Report.xlsx", size: String(2 * MB), md5Checksum: "R", modifiedTime: "2026-01-01T00:00:00Z" },
    { id: "h", name: "Report (copy).xlsx", size: String(2 * MB), md5Checksum: "R", modifiedTime: "2026-02-01T00:00:00Z" },
  ],
};
const json = (o, ok = true, status = 200) => ({ ok, status, json: async () => o });
const seen = [];
let geminiCalls = 0, geminiFail = 0, geminiStatus = 503;
function mockFetch(url, opts = {}) {
  const u = String(url);
  if (u.includes("googleapis.com/drive")) {
    if (opts.method === "PATCH") {
      const id = u.match(/files\/([\w-]+)/)[1];
      seen.push({ patch: id, body: JSON.parse(opts.body), auth: opts.headers.Authorization });
      return Promise.resolve(id === "d" ? json({}, false, 403) : json({ id }));
    }
    const sp = new URL(u).searchParams;
    seen.push({ list: true, key: sp.get("key"), auth: opts.headers && opts.headers.Authorization });
    const id = sp.get("q").match(/'([^']+)' in parents/)[1];
    return Promise.resolve(tree[id] ? json({ files: tree[id] }) : json({}, false, 404));
  }
  geminiCalls++;
  if (geminiFail > 0) { geminiFail--; return Promise.resolve(json({}, false, geminiStatus)); }
  const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
  const list = JSON.parse(prompt.split("Files:\n")[1]);
  const out = list.map((x) => ({ i: x.i, category: /Contract/.test(x.path) ? "review" : /Setup/.test(x.path) ? "safe" : "probable", note: "test note" }));
  return Promise.resolve(json({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
}
(async () => {
  assert.strictEqual(folderId("https://drive.google.com/drive/folders/ABC_123-x?usp=sharing"), "ABC_123-x");
  const env = { GOOGLE_API_KEY: "k", GEMINI_API_KEY: "k" };
  const r = await scan("https://drive.google.com/drive/folders/ROOT", env, mockFetch);
  const by = Object.fromEntries(r.items.map((i) => [i.id, i]));
  assert.strictEqual(r.totalFiles, 8);
  assert.strictEqual(by.b.category, "safe"); assert.strictEqual(by.b.source, "checksum");
  assert.strictEqual(by.h.category, "safe");
  assert.ok(!by.a || by.a.source === "ai");
  assert.strictEqual(by.c.category, "safe"); assert.strictEqual(by.d.category, "review");
  assert.ok(!by.e && !by.g);
  assert.strictEqual(by.z.canTrash, false); assert.strictEqual(by.c.canTrash, true);
  assert.ok(seen.some((s) => s.list && s.key === "k" && !s.auth)); // key used when not signed in

  seen.length = 0;
  await scan("https://drive.google.com/drive/folders/ROOT", { GEMINI_API_KEY: "k" }, mockFetch, "tok");
  assert.ok(seen.filter((s) => s.list).every((s) => s.auth === "Bearer tok" && s.key === null)); // token used, no key

  seen.length = 0;
  const t = await setTrashed(["b", "d", "../x"], "tok", true, mockFetch);
  assert.deepStrictEqual(t.map((x) => x.ok), [true, false, false]);
  assert.match(t[1].error, /permission/);
  assert.deepStrictEqual(seen[0].body, { trashed: true }); // moves to trash only
  assert.strictEqual(seen.length, 2); // invalid ID never sent to Google
  const back = await setTrashed(["b"], "tok", false, mockFetch);
  assert.deepStrictEqual(seen[seen.length - 1].body, { trashed: false }); assert.ok(back[0].ok);

  await assert.rejects(scan("https://drive.google.com/drive/folders/NOPE", env, mockFetch), /Could not read that folder/);
  await assert.rejects(scan("hello", env, mockFetch), /Paste a Google Drive folder link/);
  await assert.rejects(scan("https://drive.google.com/drive/folders/ROOT", {}, mockFetch), /missing/);

  // Gemini busy (503): retries, then falls back, then still returns the scan
  const fast = { GOOGLE_API_KEY: "k", GEMINI_API_KEY: "k", GEMINI_RETRY_MS: "0" };
  const link = "https://drive.google.com/drive/folders/ROOT";
  geminiCalls = 0; geminiFail = 2;
  let q = await scan(link, fast, mockFetch);
  assert.strictEqual(geminiCalls, 3); assert.strictEqual(q.aiUnavailable, false); // third try works
  assert.strictEqual(q.items.find((i) => i.id === "c").category, "safe");

  geminiCalls = 0; geminiFail = 999;
  q = await scan(link, fast, mockFetch);
  assert.strictEqual(geminiCalls, 3); assert.strictEqual(q.aiUnavailable, true); // stays busy: scan still returned
  assert.ok(q.items.some((i) => i.id === "b" && i.source === "checksum" && i.category === "safe")); // duplicates still found
  assert.ok(q.items.filter((i) => i.source === "none").every((i) => i.category === "review"));

  geminiCalls = 0; geminiFail = 3;
  q = await scan(link, { ...fast, GEMINI_FALLBACK_MODEL: "other-model" }, mockFetch);
  assert.strictEqual(geminiCalls, 4); assert.strictEqual(q.aiUnavailable, false); // fallback model answers

  geminiCalls = 0; geminiFail = 1; geminiStatus = 400;
  await assert.rejects(scan(link, fast, mockFetch), /rejected the request \(400\)/); // bad key is not retried
  assert.strictEqual(geminiCalls, 1); geminiStatus = 503; geminiFail = 0;

  // protected folders and flagged words
  geminiCalls = 0; geminiFail = 0;
  const seenPrompts = [];
  const spy = (u, o) => { if (!String(u).includes("googleapis.com/drive") && o && o.body) seenPrompts.push(o.body); return mockFetch(u, o); };
  let rr = await scan(link, fast, spy, null, { folders: ["Sub"], keywords: ["contract"] });
  assert.strictEqual(rr.protectedFiles, 2);                                                       // the two files in "Sub" are set aside
  assert.ok(!rr.items.some((i) => i.id === "g" || i.id === "h"));                                  // never flagged
  const kwItem = rr.items.find((i) => i.id === "d");
  assert.strictEqual(kwItem.category, "review"); assert.strictEqual(kwItem.flag, "keyword"); assert.strictEqual(kwItem.source, "rule");
  assert.ok(!seenPrompts.join("").includes("Contract") && !seenPrompts.join("").includes("Report"));   // neither name is sent to the AI
  assert.strictEqual(rr.totalFiles, 8);                                                            // protected files still count toward storage used
  console.log("scan.js: all checks passed");
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
