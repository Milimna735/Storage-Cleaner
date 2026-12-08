// A small in-memory stand-in for the browser's folder access, so local cleanup can be tested without a browser.
class FakeFile {
  constructor(name, buf, mtime) { this.kind = "file"; this.name = name; this.buf = buf; this.mtime = mtime; this.failRead = false; }
  async getFile() { if (this.failRead) throw new Error("locked"); return new File([this.buf], this.name, { lastModified: this.mtime }); }
  async createWritable() {
    const chunks = [], commit = () => { this.buf = Buffer.concat(chunks); this.mtime = Date.now(); };
    const ws = new WritableStream({ write(c) { chunks.push(Buffer.from(c)); }, close: commit });
    ws.write = async (d) => { chunks.push(Buffer.from(d)); }; ws.close = async () => commit();   // the browser's writable also has write() and close()
    return ws;
  }
}
class FakeDir {
  constructor(name) { this.kind = "directory"; this.name = name; this.children = new Map(); this.failRemove = new Set(); }
  async *entries() { for (const e of [...this.children]) yield e; }
  async getFileHandle(n, { create } = {}) {
    const c = this.children.get(n); if (c && c.kind === "file") return c; if (c) throw new TypeError("is a folder");
    if (!create) throw Object.assign(new Error("not found"), { name: "NotFoundError" });
    const f = new FakeFile(n, Buffer.alloc(0), Date.now()); this.children.set(n, f); return f;
  }
  async getDirectoryHandle(n, { create } = {}) {
    const c = this.children.get(n); if (c && c.kind === "directory") return c; if (c) throw new TypeError("is a file");
    if (!create) throw Object.assign(new Error("not found"), { name: "NotFoundError" });
    const d = new FakeDir(n); this.children.set(n, d); return d;
  }
  async removeEntry(n, { recursive } = {}) {
    const c = this.children.get(n); if (!c) throw Object.assign(new Error("not found"), { name: "NotFoundError" });
    if (this.failRemove.has(n)) throw new Error("in use");
    if (c.kind === "directory" && c.children.size && !recursive) throw new Error("folder not empty");
    this.children.delete(n);
  }
}
// mk(root, "a/b/file.txt", "text or Buffer", daysOld)
function mk(root, rel, content, daysOld = 0, now = Date.now()) {
  const segs = rel.split("/"), name = segs.pop(); let d = root;
  for (const s of segs) { if (!d.children.has(s)) d.children.set(s, new FakeDir(s)); d = d.children.get(s); }
  const f = new FakeFile(name, Buffer.isBuffer(content) ? content : Buffer.from(content), now - daysOld * 864e5); d.children.set(name, f); return f;
}
const read = (root, rel) => { let d = root; const segs = rel.split("/"), name = segs.pop(); for (const s of segs) { d = d.children.get(s); if (!d) return null; } const f = d && d.children.get(name); return f ? f.buf.toString() : null; };
module.exports = { FakeDir, FakeFile, mk, read };
