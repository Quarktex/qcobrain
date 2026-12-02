// `qcobrain update`: update the program, never your brain. See UPDATING.md.
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { APP_ROOT, VERSION, PKG } from "./paths.js";
import { sha12 } from "./util.js";

export function newer(a, b) {
  const pa = String(a).replace(/^v/, "").split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

/** git (a clone), npx, npm (installed with npm install -g) or folder (a downloaded zip). */
export function installKind() {
  if (fs.existsSync(path.join(APP_ROOT, ".git"))) return "git";
  if (APP_ROOT.includes(`${path.sep}_npx${path.sep}`)) return "npx";
  if (APP_ROOT.includes(`${path.sep}node_modules${path.sep}`)) return "npm";
  return "folder";
}

export const RELEASES_URL = "https://github.com/Quarktex/qcobrain/releases/latest";

/** How to update this install, in one line. */
export function updateHow(kind = installKind()) {
  return {
    git: "qcobrain update (or git pull in the qcobrain folder)",
    npx: "npx qcobrain@latest",
    npm: "qcobrain update",
    folder: `download the newest zip from ${RELEASES_URL}, unzip it and start it (your brain is in its own folder and is not touched)`,
  }[kind];
}

/** Latest published version on npm, or null. Never throws. */
export async function latestVersion() {
  try {
    const r = await fetch(`https://registry.npmjs.org/${PKG.name}/latest`, { signal: AbortSignal.timeout(4000), headers: { accept: "application/json" } });
    if (!r.ok) return null;
    return (await r.json()).version || null;
  } catch { return null; }
}

export async function checkForUpdate() {
  const latest = await latestVersion();
  const kind = installKind();
  return { current: VERSION, latest, available: !!latest && newer(latest, VERSION), kind, how: updateHow(kind) };
}

const git = (...args) => execFileSync("git", ["-C", APP_ROOT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

export async function runUpdate({ check = false, brain, log = console.log } = {}) {
  const kind = installKind();
  if (kind === "git") {
    let branch, behind = 0;
    try {
      branch = git("rev-parse", "--abbrev-ref", "HEAD");
      git("fetch", "--quiet", "origin");
      const up = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}");
      behind = parseInt(git("rev-list", "--count", `HEAD..${up}`), 10) || 0;
    } catch (e) { log(`Could not check git for updates: ${String(e.stderr || e.message).trim().split("\n")[0]}`); return { ok: false }; }
    if (check) { log(behind ? `${behind} new commit(s) on ${branch}. Run: qcobrain update` : `Up to date (${VERSION}, branch ${branch}).`); return { ok: true, behind }; }
    if (!behind) { log(`Already up to date (${VERSION}).`); return { ok: true }; }
    const dirty = git("status", "--porcelain", "--", "app", "bin", "ui", "engine", "runner", "package.json", "package-lock.json");
    if (dirty) { log("The program files have local changes, so the update stopped (your brain files are fine):\n" + dirty + "\nCommit or stash those changes, then run qcobrain update again."); return { ok: false }; }
    const pkgBefore = sha12(fs.readFileSync(path.join(APP_ROOT, "package.json")));
    const r = spawnSync("git", ["-C", APP_ROOT, "pull", "--ff-only"], { stdio: "inherit" });
    if (r.status !== 0) { log("git pull --ff-only did not apply cleanly. Your files are unchanged. Merge by hand (git pull), then run npm install."); return { ok: false }; }
    if (sha12(fs.readFileSync(path.join(APP_ROOT, "package.json"))) !== pkgBefore) {
      spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "--no-audit", "--no-fund"], { cwd: APP_ROOT, stdio: "inherit", shell: process.platform === "win32" });
    }
    log("Updated. Restart qcobrain to use the new version.");
    return { ok: true };
  }
  const info = await checkForUpdate();
  if (check || !info.available) {
    log(info.latest ? (info.available ? `qcobrain ${info.latest} is available (you have ${VERSION}).` : `Up to date (${VERSION}).`) : "Could not reach npm to check for updates.");
    if (info.available && kind === "npx") log("npx users: run  npx qcobrain@latest");
    if (info.available && kind === "npm") log("Run: qcobrain update");
    if (info.available && kind === "folder") log(`To update: ${updateHow("folder")}`);
    return { ok: true, ...info };
  }
  if (kind === "npx") { log(`Run  npx qcobrain@latest  to use ${info.latest}. Your brain is not touched.`); return { ok: true, ...info }; }
  if (kind === "folder") { log(`qcobrain ${info.latest} is out. To update a downloaded copy: ${updateHow("folder")}.`); return { ok: true, ...info }; }
  const r = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "-g", `${PKG.name}@latest`], { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) { log("npm could not update qcobrain. Try: npm install -g qcobrain@latest (you may need admin rights)."); return { ok: false }; }
  log(`Updated to ${info.latest}. Your brain's contract files are brought up to date the next time it starts.`);
  return { ok: true, ...info };
}
