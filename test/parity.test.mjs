// The JS engine must give the same answers as the Python engine, byte for byte, on the example
// brain and on the bench fixture, including after tampering. Needs python3; skipped without it.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Engine, formatResult } from "../app/brain/engine.js";
import { audit, commit, inclusionProof, verifyInclusion } from "../app/brain/ledger.js";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hasPython = spawnSync("python3", ["--version"]).status === 0;

function copyDir(src, dst) { fs.cpSync(src, dst, { recursive: true, filter: (s) => !s.includes("__pycache__") }); }

function exampleBrain() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qco-parity-"));
  for (const d of ["wiki", "sources", "engine"]) copyDir(path.join(REPO, d), path.join(dir, d));
  return dir;
}

function fixtureBrain() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "qco-fixture-"));
  execFileSync("python3", [path.join(REPO, "bench/fixture/build.py"), out]);
  return path.join(out, "home", "brain");
}

function py(brain, query, args = []) {
  const out = execFileSync("python3", ["-m", "engine", query, "--json", "--brain", ".", ...args], { cwd: brain, encoding: "utf8" });
  return JSON.parse(out);
}
function pyText(brain, query, args = []) {
  return execFileSync("python3", ["-m", "engine", query, "--brain", ".", ...args], { cwd: brain, encoding: "utf8" }).trimEnd();
}

const round3 = (x) => Math.round(x * 1000) / 1000;
function normalize(r) {
  const c = JSON.parse(JSON.stringify(r));
  for (const b of c.blocks) b.score = round3(b.score);
  return c;
}

const QUERIES = ["acme", "Acme Robotics markets", "reliability of the robots", "who founded acme", "example note",
  "zebra quantum nonsense", "what markets does acme sell in", "pricing agents collusion", "two-sided platforms",
  "supply chain LLM agents", "teaching", "Kavita Menon"];
const OPTS = [[], ["--hops", "1"], ["--hops", "0"], ["--budget", "60"], ["--trust", "self"], ["--trust", "own-artifact"]];

function compareAll(brain, label) {
  const e = new Engine(brain);
  let n = 0;
  for (const q of QUERIES) {
    for (const o of OPTS) {
      const opt = {};
      for (let i = 0; i < o.length; i += 2) {
        if (o[i] === "--hops") opt.hops = +o[i + 1];
        if (o[i] === "--budget") opt.budget = +o[i + 1];
        if (o[i] === "--trust") opt.trustFloor = o[i + 1];
      }
      const js = normalize(e.retrieve(q, opt));
      const pyRes = normalize(py(brain, q, o));
      assert.deepEqual(js, pyRes, `${label}: "${q}" ${o.join(" ")}`);
      n++;
    }
  }
  return n;
}

test("JS CiteGate matches Python on the example brain", { skip: !hasPython && "python3 not found" }, () => {
  const brain = exampleBrain();
  assert.ok(compareAll(brain, "example") > 50);
  assert.equal(formatResult(new Engine(brain).retrieve("acme")), pyText(brain, "acme"));
});

test("JS CiteGate matches Python on the bench fixture (incl. a planted missing source)", { skip: !hasPython && "python3 not found" }, () => {
  const brain = fixtureBrain();
  compareAll(brain, "fixture");
  const all = new Engine(brain).statusAll();
  assert.ok(all.some((x) => !x.v.verified), "fixture has a planted unverifiable note");
});

test("tampering is refused the same way by both engines", { skip: !hasPython && "python3 not found" }, () => {
  const brain = exampleBrain();
  const reg = fs.readFileSync(path.join(brain, "sources/_sources.md"), "utf8");
  const files = [...reg.matchAll(/^\| [^|]+ \| (sources\/[^ |]+) \|/gm)].map((m) => m[1]);
  assert.ok(files.length >= 2);
  // 1) hash drift: append to a source without touching quoted text
  fs.appendFileSync(path.join(brain, files[0]), "\nappended later\n");
  compareAll(brain, "hash-drift");
  // 2) quote drift: rewrite every sentence of the second source
  fs.writeFileSync(path.join(brain, files[1]), "This file was rewritten.\n");
  compareAll(brain, "quote-drift");
  // 3) missing source
  fs.rmSync(path.join(brain, files[1]));
  compareAll(brain, "missing-source");
  // 4) a note marked superseded is refused as inactive
  const w = fs.readdirSync(path.join(brain, "wiki")).find((f) => f.startsWith("EXAMPLE-"));
  const wp = path.join(brain, "wiki", w);
  fs.writeFileSync(wp, fs.readFileSync(wp, "utf8").replace(/^status:.*$/m, "status: superseded"));
  compareAll(brain, "inactive");
});

test("ledger: JS and Python verify each other's chains", { skip: !hasPython && "python3 not found" }, () => {
  const brain = exampleBrain();
  commit(brain);
  const pyAudit = JSON.parse(execFileSync("python3", ["-m", "engine.ledger", "audit", "--brain", "."], { cwd: brain, encoding: "utf8" }));
  assert.equal(pyAudit.ok, true);
  execFileSync("python3", ["-m", "engine.ledger", "commit", "--brain", "."], { cwd: brain });
  const jsAudit = audit(brain);
  assert.equal(jsAudit.ok, true);
  assert.equal(jsAudit.entries, 2);
  const key = Object.keys(JSON.parse(fs.readFileSync(path.join(brain, "ledger.jsonl"), "utf8").trim().split("\n").pop()).sources)[0];
  const pr = inclusionProof(brain, key);
  assert.ok(pr.match && verifyInclusion(pr.leaf_current, pr.path, pr.root));
  // ledger_ok flags now appear on proofs, in both engines
  const js = normalize(new Engine(brain).retrieve("acme"));
  assert.deepEqual(js, normalize(py(brain, "acme")));
  // tamper after commit: both audits name the drifted key
  const reg = fs.readFileSync(path.join(brain, "sources/_sources.md"), "utf8");
  const file = reg.match(/^\| [^|]+ \| (sources\/[^ |]+) \|/m)[1];
  fs.appendFileSync(path.join(brain, file), "x");
  assert.equal(audit(brain).ok, false);
  assert.deepEqual(audit(brain).drifted, JSON.parse(execFileSync("python3", ["-m", "engine.ledger", "audit", "--brain", "."], { cwd: brain, encoding: "utf8" })).drifted);
});
