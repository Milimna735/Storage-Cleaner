// Encrypts Google refresh tokens before they are stored in the database (AES-256-GCM).
const crypto = require("crypto");
function keyOf(env) {
  const k = Buffer.from(String(env.TOKEN_ENCRYPTION_KEY || ""), "hex");
  if (k.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must be 64 hex characters");
  return k;
}
function encrypt(text, env) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", keyOf(env), iv);
  const enc = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64");
}
function decrypt(b64, env) {
  const b = Buffer.from(String(b64), "base64"), d = crypto.createDecipheriv("aes-256-gcm", keyOf(env), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
module.exports = { encrypt, decrypt, validKey: (env) => { try { keyOf(env); return true; } catch (e) { return false; } } };
