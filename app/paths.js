// Where things live. The app (code) and the brain (your files) can be the same folder (git clone)
// or different folders (npx / npm install -g). Everything private to this machine lives in
// <brain>/.qcobrain/, which is gitignored.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PKG = JSON.parse(fs.readFileSync(path.join(APP_ROOT, "package.json"), "utf8"));
export const VERSION = PKG.version;

export function isBrain(dir) {
  return fs.existsSync(path.join(dir, "sources", "_sources.md")) && fs.existsSync(path.join(dir, "wiki"));
}

export const DEFAULT_HOME = path.join(os.homedir(), "qcobrain");

/** Pick the brain folder: --brain, then QCOBRAIN_BRAIN, then the current folder if it is a brain, then ~/qcobrain. */
export function resolveBrain(explicit) {
  const pick = explicit || process.env.QCOBRAIN_BRAIN;
  if (pick) return path.resolve(pick);
  if (isBrain(process.cwd())) return process.cwd();
  return DEFAULT_HOME;
}

export function stateDir(brain) {
  return path.join(brain, ".qcobrain");
}

export function brainPaths(brain) {
  const state = stateDir(brain);
  return {
    brain,
    state,
    config: path.join(state, "config.json"),
    secrets: path.join(state, "secrets.json"),
    threads: path.join(state, "threads"),
    runs: path.join(state, "runs"),
    approvals: path.join(state, "approvals.json"),
    inbox: path.join(state, "notifications.json"),
    automationState: path.join(state, "automations.json"),
    manifest: path.join(state, "manifest.json"),
    tmp: path.join(state, "tmp"),
    loops: path.join(brain, "loops"),
    workflows: path.join(brain, "workflows"),
    ledger: path.join(brain, "ledger.jsonl"),
  };
}
