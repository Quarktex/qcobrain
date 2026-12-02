// Small shared helpers. No dependencies.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
export const sha12 = (buf) => sha256(buf).slice(0, 12);
export const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
export const uuid = () => crypto.randomUUID();
export const token = (bytes = 24) => crypto.randomBytes(bytes).toString("base64url");

/** Read text the way Python's Path.read_text() does: UTF-8 with universal newlines. */
export function readText(p) {
  return fs.readFileSync(p, "utf8").replace(/\r\n?/g, "\n");
}

export function exists(p) {
  try { fs.accessSync(p); return true; } catch { return false; }
}

export function readJson(p, fallback = null) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; }
}

/** Atomic JSON write (temp file + rename). mode 0o600 for secrets. */
export function writeJson(p, obj, mode) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", mode ? { mode } : undefined);
  fs.renameSync(tmp, p);
  if (mode) { try { fs.chmodSync(p, mode); } catch { /* windows */ } }
}

// Python's str.split() whitespace set, so whitespace folding matches the Python engine exactly.
const PY_WS = /[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;
export const normWs = (s) => s.split(PY_WS).filter(Boolean).join(" ");

/** Python str.find() offset (code points, not UTF-16 units). */
export function pyFind(text, needle) {
  const i = text.indexOf(needle);
  if (i < 0) return -1;
  // eslint-disable-next-line no-control-regex
  return /[\ud800-\udfff]/.test(text.slice(0, i)) ? [...text.slice(0, i)].length : i;
}

const u4 = (n) => "\\u" + n.toString(16).padStart(4, "0");
function pyStr(s) {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (c < 0x20 || c > 0x7e) {
      if (c > 0xffff) { const v = c - 0x10000; out += u4(0xd800 + (v >> 10)) + u4(0xdc00 + (v & 0x3ff)); }
      else out += u4(c);
    } else out += ch;
  }
  return out + '"';
}

/** json.dumps(obj, sort_keys=...) byte-for-byte, so ledger hashes match the Python engine. */
export function pyJson(v, sortKeys = false) {
  if (v === null || v === undefined) return "null";
  if (v === true) return "true";
  if (v === false) return "false";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === "string") return pyStr(v);
  if (Array.isArray(v)) return "[" + v.map((x) => pyJson(x, sortKeys)).join(", ") + "]";
  const keys = Object.keys(v);
  if (sortKeys) keys.sort();
  return "{" + keys.map((k) => pyStr(k) + ": " + pyJson(v[k], sortKeys)).join(", ") + "}";
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
/** Local calendar date, like Python's date.today().isoformat(). */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** time.strftime("%Y-%m-%dT%H:%M:%S%z") */
export function pyTimestamp(d = new Date()) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  return `${today(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(a / 60))}${pad(a % 60)}`;
}
export const isoNow = () => new Date().toISOString();

export const slugify = (s, max = 60) =>
  String(s).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, max).replace(/-$/, "");

export const truncate = (s, n) => (s.length > n ? s.slice(0, n) + `\n...[truncated ${s.length - n} chars]` : s);

export function sleep(ms, signal) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });
}

/** Minimal JSON-schema check for tool inputs (type, required, enum, properties, items). Returns an error string or "". */
export function checkSchema(schema, value, at = "input") {
  if (!schema) return "";
  const t = schema.type;
  const typeOf = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v === "number" && Number.isInteger(v) ? "integer" : typeof v);
  if (t) {
    const ok = Array.isArray(t) ? t.some((x) => matches(x, value)) : matches(t, value);
    if (!ok) return `${at} should be ${Array.isArray(t) ? t.join("|") : t}, got ${typeOf(value)}`;
  }
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of ${schema.enum.join(", ")}`;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const k of schema.required || []) if (value[k] === undefined) return `${at} needs the field "${k}"`;
    for (const [k, sub] of Object.entries(schema.properties || {})) {
      if (value[k] !== undefined) { const e = checkSchema(sub, value[k], `${at}.${k}`); if (e) return e; }
    }
  }
  if (Array.isArray(value) && schema.items) {
    for (let i = 0; i < value.length; i++) { const e = checkSchema(schema.items, value[i], `${at}[${i}]`); if (e) return e; }
  }
  return "";
  function matches(type, v) {
    if (type === "integer") return Number.isInteger(v);
    if (type === "number") return typeof v === "number" && Number.isFinite(v);
    if (type === "array") return Array.isArray(v);
    if (type === "object") return v !== null && typeof v === "object" && !Array.isArray(v);
    if (type === "null") return v === null;
    return typeof v === type;
  }
}

export const log = {
  quiet: false,
  info: (...a) => { if (!log.quiet) console.error("[qcobrain]", ...a); },
  warn: (...a) => console.error("[qcobrain] warning:", ...a),
  error: (...a) => console.error("[qcobrain] error:", ...a),
};
