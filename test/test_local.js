// Checks local cleanup against a fake folder: scanning, copies, sorting, quarantine, restore and permanent delete.
// Run: node test/test_local.js
const assert = require("assert"), L = require("../public/local.js"), { FakeDir, mk, read } = require("./fake_fs");
const NOW = Date.UTC(2026, 10, 25);
const Q = L.QDIR;
(async () => {
  const root = new FakeDir("Downloads");
  mk(root, "report.docx", "same content here ".repeat(100), 10, NOW);
  mk(root, "copies/report (1).docx", "same content here ".repeat(100), 3, NOW);          // exact copy, newer
  mk(root, "copies/other.docx", "different content!".repeat(100), 3, NOW);                // same size, different content
  mk(root, "setup.exe", "installer bytes".repeat(50), 5, NOW);
  mk(root, "notes.tmp", "scratch".repeat(200), 5, NOW);
  mk(root, "Contracts/old-deal.pdf", "p".repeat(5000), 900, NOW);                          // old, in a folder that will be protected
  mk(root, "Accounting/tax_2020.xlsx", "x".repeat(5000), 900, NOW);                       // old, has a flagged word
  mk(root, "holiday.mp4", "v".repeat(3000), 900, NOW);                                    // old and big (by the test's limits)
  mk(root, "fresh.txt", "tiny", 1, NOW);                                                  // small and recent: not flagged
  mk(root, `${Q}/2020-01-01-00-00-00/leftover.txt`, "old quarantine", 1, NOW);           // our own folder is never scanned
  const small = { large: 100000, oldMin: 1000, full: 100000, minDup: 10 };

  // scan
  const progress = []; const sc = await L.scanDirectory(root, {}, (p) => progress.push(p));
  assert.strictEqual(sc.files.length, 9); assert.ok(!sc.files.some((f) => f.rel.includes(Q))); assert.strictEqual(sc.truncated, false);
  assert.strictEqual((await L.scanDirectory(root, { maxFiles: 3 })).truncated, true);

  // copies: exact by content, and a sampled hint for very large files
  const { dups } = await L.findDuplicates(sc.files, sc.refs, small);
  assert.deepStrictEqual([...dups.keys()], ["copies/report (1).docx"]); assert.deepStrictEqual(dups.get("copies/report (1).docx"), { keep: "report.docx", mode: "full" });
  const sampled = await L.findDuplicates(sc.files, sc.refs, { ...small, full: 100, sample: 10 });            // pretend these are huge
  assert.strictEqual(sampled.dups.get("copies/report (1).docx").mode, "sampled");
  const skipped = await L.findDuplicates(sc.files, sc.refs, { ...small, budget: 10 }); assert.strictEqual(skipped.dups.size, 0); assert.ok(skipped.skipped >= 1);

  // sorting
  const rules = { folders: ["Contracts"], keywords: ["tax"] };
  const { items, protectedFiles } = L.classify(sc.files, dups, rules, small, NOW);
  const by = Object.fromEntries(items.map((i) => [i.path, i]));
  assert.strictEqual(protectedFiles, 1); assert.ok(!by["Contracts/old-deal.pdf"]);                         // protected folder: set aside
  assert.deepStrictEqual([by["copies/report (1).docx"].type, by["copies/report (1).docx"].safety], ["dup", "verified"]);
  assert.deepStrictEqual([by["setup.exe"].type, by["setup.exe"].safety], ["installer", "suggested"]);
  assert.deepStrictEqual([by["notes.tmp"].type, by["notes.tmp"].safety], ["junk", "suggested"]);
  assert.deepStrictEqual([by["Accounting/tax_2020.xlsx"].safety, by["Accounting/tax_2020.xlsx"].flag], ["review", "keyword"]);   // flagged word and a document
  assert.deepStrictEqual([by["holiday.mp4"].type, by["holiday.mp4"].safety], ["old", "suggested"]);
  assert.ok(!by["fresh.txt"] && !by["report.docx"]);                                                         // the kept original is never flagged
  assert.strictEqual(L.classify(sc.files, new Map(), {}, small, NOW).items.filter((i) => i.type === "dup").length, 0);
  assert.strictEqual(L.classify(sc.files, sampled.dups, {}, small, NOW).items.find((i) => i.type === "dup").safety, "suggested");   // sampled is only a suggestion

  // quarantine: move, never delete
  const pick = items.filter((i) => ["copies/report (1).docx", "notes.tmp", "Accounting/tax_2020.xlsx"].includes(i.path));
  sc.refs.get("Accounting/tax_2020.xlsx").dir.failRemove.add("tax_2020.xlsx");                            // this original cannot be removed
  pick.push({ id: "ghost.txt", path: "ghost.txt", sizeBytes: 1 });                                          // not in the scan
  const mv = await L.quarantineMove(root, pick, sc.refs, () => {}, NOW);
  const ok = (id) => mv.results.find((r) => r.id === id);
  assert.ok(ok("copies/report (1).docx").ok && ok("notes.tmp").ok);
  assert.ok(!ok("Accounting/tax_2020.xlsx").ok && /original/.test(ok("Accounting/tax_2020.xlsx").error));   // failed: the original stays and the copy is undone
  assert.ok(!ok("ghost.txt").ok);
  assert.strictEqual(read(root, "copies/report (1).docx"), null); assert.strictEqual(read(root, "notes.tmp"), null);
  assert.ok(read(root, "Accounting/tax_2020.xlsx")); assert.strictEqual(read(root, `${Q}/${mv.runName}/Accounting/tax_2020.xlsx`), null);
  assert.strictEqual(read(root, `${Q}/${mv.runName}/copies/report (1).docx`), "same content here ".repeat(100));   // moved with its folder path and content intact
  assert.deepStrictEqual(JSON.parse(read(root, `${Q}/${mv.runName}/manifest.json`)).items.map((i) => i.rel).sort(), ["copies/report (1).docx", "notes.tmp"]);

  // list, restore, delete forever
  const runs = await L.listQuarantine(root); assert.strictEqual(runs.length, 2);                              // our run plus the older one without a manifest
  const mine = runs.find((r) => r.name === mv.runName); assert.strictEqual(mine.items.length, 2);
  mk(root, "notes.tmp", "someone made a new file here", 0, NOW);                                               // a name clash
  const rs = await L.restoreRun(root, mv.runName);
  assert.ok(rs.find((r) => r.rel === "copies/report (1).docx").ok); assert.strictEqual(read(root, "copies/report (1).docx"), "same content here ".repeat(100));
  const clash = rs.find((r) => r.rel === "notes.tmp"); assert.ok(!clash.ok && /already/.test(clash.error));
  assert.strictEqual(read(root, "notes.tmp"), "someone made a new file here");                                // never overwritten
  const left = await L.listQuarantine(root); assert.deepStrictEqual(left.find((r) => r.name === mv.runName).items.map((i) => i.rel), ["notes.tmp"]);   // it stays in quarantine
  await L.deleteRunForever(root, mv.runName);
  assert.ok(!(await L.listQuarantine(root)).some((r) => r.name === mv.runName));
  assert.ok(read(root, `${Q}/2020-01-01-00-00-00/leftover.txt`));                                             // other runs are untouched
  const none = await L.quarantineMove(root, [{ id: "x", path: "x", sizeBytes: 1 }], new Map(), () => {}, NOW + 5000);
  assert.ok(!(await L.listQuarantine(root)).some((r) => r.name === none.runName));                            // nothing moved: no empty run folder left behind
  console.log("local cleanup: all checks passed");
})().catch((e) => { console.error("FAILED:", e.stack.split("\n").filter((l) => l.includes("test_local") || l.includes("Error")).slice(0, 4).join(" | ")); process.exit(1); });
