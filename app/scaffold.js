// Creating a brain, and keeping a brain's framework files current without ever touching what
// the owner wrote. The rules (also in UPDATING.md):
//   - Your content is yours: wiki/, sources/, context/, decisions/, digests/, inbox/, learnings/,
//     log/, memory/, archives/, runtime/, loops/, workflows/, agents/, integrations/ and your own
//     settings are never changed by an update.
//   - "Contract" files ship with qcobrain and you may edit them (AGENTS.md, CLAUDE.md, the
//     references/ rules, the skills). An update replaces one only if you never edited it. If you
//     did, your file stays and the new version is written beside it as <file>.qcobrain-new.
//   - The program itself (app/, bin/, ui/, engine/, runner/) is replaced as a whole by npm or git.
import fs from "node:fs";
import path from "node:path";
import { APP_ROOT, VERSION, isBrain } from "./paths.js";
import { readJson, sha12, writeJson } from "./util.js";

export const CONTENT_DIRS = ["wiki", "sources", "context", "decisions", "digests", "inbox", "learnings", "log", "memory", "archives", "runtime", "loops", "workflows", "agents", "integrations"];
export const CONTENT_FILES = ["INDEX.md", "intake.md", "connections.md", "config.yml"];
export const CONTRACT = ["AGENTS.md", "CLAUDE.md", "ETHOS.md", "UPDATING.md", "references", "skills", ".claude/skills"];

const SKIP = new Set(["node_modules", ".git", ".qcobrain", "__pycache__", ".DS_Store", ".index"]);

function walk(abs, rel, out) {
  if (!fs.existsSync(abs)) return out;
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    for (const n of fs.readdirSync(abs).sort()) if (!SKIP.has(n) && !n.endsWith(".pyc")) walk(path.join(abs, n), rel ? `${rel}/${n}` : n, out);
  } else out.push(rel);
  return out;
}

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  try { fs.chmodSync(to, fs.statSync(from).mode); } catch { /* ok */ }
}

/** Contract files the program ships, relative paths. */
export function contractFiles() {
  const out = [];
  for (const c of CONTRACT) walk(path.join(APP_ROOT, c), c, out);
  return out;
}

const BRAIN_GITIGNORE = `# qcobrain brain: private, machine-specific files that never belong in git
.qcobrain/
.env
.env.local
config.json
.index/
runtime/checkpoints/*.snapshot*
.DS_Store
*.qcobrain-new
`;

/** Create a new brain at `dir` from the template that ships with qcobrain. */
export function initBrain(dir, { examples = true } = {}) {
  const target = path.resolve(dir);
  if (isBrain(target)) return { created: false, brain: target };
  if (fs.existsSync(target) && fs.readdirSync(target).filter((n) => !n.startsWith(".")).length) {
    throw new Error(`${target} already exists and is not empty. Pick another folder: qcobrain init <folder>`);
  }
  fs.mkdirSync(target, { recursive: true });
  const files = [];
  for (const d of CONTENT_DIRS) walk(path.join(APP_ROOT, d), d, files);
  for (const f of CONTENT_FILES) if (fs.existsSync(path.join(APP_ROOT, f))) files.push(f);
  for (const rel of files) {
    if (!examples && /(^|\/)EXAMPLE[-_]/.test(rel)) continue;
    copyFile(path.join(APP_ROOT, rel), path.join(target, rel));
  }
  for (const d of CONTENT_DIRS) fs.mkdirSync(path.join(target, d), { recursive: true });
  syncContract(target, { initial: true });
  if (fs.existsSync(path.join(APP_ROOT, ".env.example"))) copyFile(path.join(APP_ROOT, ".env.example"), path.join(target, ".env.example"));
  fs.writeFileSync(path.join(target, ".gitignore"), BRAIN_GITIGNORE);
  return { created: true, brain: target };
}

/**
 * Bring a brain's contract files up to this version (dpkg-conffile rules). Returns a report.
 * Skipped when the brain is the program's own folder (a git clone updates itself with git).
 */
export function syncContract(brain, { initial = false } = {}) {
  const b = path.resolve(brain);
  if (b === path.resolve(APP_ROOT)) return { skipped: "this brain is the qcobrain folder itself; git keeps it current" };
  const mfile = path.join(b, ".qcobrain", "manifest.json");
  const man = readJson(mfile, { version: null, files: {} });
  if (!initial && man.version === VERSION) return { upToDate: true };
  const report = { version: VERSION, from: man.version, added: [], updated: [], kept: [], unchanged: 0 };
  const next = { version: VERSION, files: {} };
  for (const rel of contractFiles()) {
    const src = path.join(APP_ROOT, rel), dst = path.join(b, rel);
    const newHash = sha12(fs.readFileSync(src));
    next.files[rel] = newHash;
    if (!fs.existsSync(dst)) { copyFile(src, dst); report.added.push(rel); continue; }
    const cur = sha12(fs.readFileSync(dst));
    if (cur === newHash) { report.unchanged++; continue; }
    const shipped = man.files[rel];
    if (shipped && cur === shipped) { copyFile(src, dst); report.updated.push(rel); continue; }
    // The owner edited it (or we can't tell): keep theirs, put ours beside it.
    copyFile(src, dst + ".qcobrain-new");
    next.files[rel] = shipped || null;
    report.kept.push(rel);
  }
  fs.mkdirSync(path.dirname(mfile), { recursive: true });
  writeJson(mfile, next);
  return report;
}
