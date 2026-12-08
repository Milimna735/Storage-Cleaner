// Checks the protected-folder and keyword rules. Run: node test/test_rules.js
const assert = require("assert"), R = require("../public/rules.js");
// folders
assert.strictEqual(R.folderMatch("Accounting/2024/ledger.xlsx", ["accounting"]), "accounting");        // a name matches at any depth, any case
assert.strictEqual(R.folderMatch("Clients/Acme/Accounting/a.pdf", ["Accounting"]), "Accounting");
assert.strictEqual(R.folderMatch("Clients/Acme/deal.pdf", ["Clients/Acme"]), "Clients/Acme");          // a path matches that folder and below
assert.strictEqual(R.folderMatch("Clients/Acme Corp/deal.pdf", ["Clients/Acme"]), null);               // but not a similar name
assert.strictEqual(R.folderMatch("Photos/accounting.jpg", ["accounting"]), null);                       // the file name alone is not a folder
assert.strictEqual(R.folderMatch("Backups\\Accounting\\a.zip", ["accounting"]), "accounting");          // Windows-style paths work
assert.strictEqual(R.folderMatch("a/b.txt", []), null);
// keywords
const kw = R.allKeywords(["Payslip", "payroll"]);
assert.ok(kw.includes("contract") && kw.includes("payslip") && kw.filter((k) => k === "payroll").length === 1);
assert.strictEqual(R.keywordMatch("Docs/Supplier_CONTRACT_2024.pdf", kw), "contract");
assert.strictEqual(R.keywordMatch("Docs/2025 Tax Return.pdf", kw), "tax");
assert.strictEqual(R.keywordMatch("Videos/holiday.mp4", kw), null);
// what people may type
assert.strictEqual(R.cleanValue("keyword", "  Payslip "), "payslip");
assert.strictEqual(R.cleanValue("folder", "\\Clients//Acme\\"), "Clients/Acme");
for (const [k, v] of [["folder", "../secret"], ["folder", "a/../b"], ["folder", ""], ["keyword", "x"], ["keyword", "a/b"], ["folder", "bad;name"], ["keyword", "x".repeat(61)], ["folder", "C:\\Users"]])
  assert.strictEqual(R.cleanValue(k, v), null, k + " " + v);
console.log("rules: all checks passed");
