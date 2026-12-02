// Small file-backed stores: approvals, notifications, run logs, automation state. They are
// re-read on every access, so the server and a separate `qcobrain mcp` process share them.
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { isoNow, newId, readJson, writeJson } from "../util.js";

export class Approvals extends EventEmitter {
  constructor(file) { super(); this.file = file; }
  all() {
    const list = readJson(this.file, []);
    const now = Date.now();
    let dirty = false;
    for (const a of list) if (a.status === "pending" && now - Date.parse(a.created) > 7 * 864e5) { a.status = "expired"; dirty = true; }
    if (dirty) writeJson(this.file, list);
    return list;
  }
  save(list) { writeJson(this.file, list.slice(-500)); }
  list(status) { const l = this.all(); return (status ? l.filter((a) => a.status === status) : l).slice().reverse(); }
  get(id) { return this.all().find((a) => a.id === id); }
  pendingCount() { return this.all().filter((a) => a.status === "pending").length; }

  create(rec) {
    const list = this.all();
    const a = { id: newId("apr"), status: "pending", created: isoNow(), reported: false, ...rec };
    list.push(a);
    this.save(list);
    this.emit("created", a);
    return a;
  }

  update(id, patch) {
    const list = this.all();
    const a = list.find((x) => x.id === id);
    if (!a) return null;
    Object.assign(a, patch);
    this.save(list);
    this.emit("updated", a);
    return a;
  }

  /** Approve (and run) or reject. `run` executes the approved action and returns its result text. */
  async decide(id, decision, run) {
    const a = this.get(id);
    if (!a) throw new Error("no such approval");
    if (a.status !== "pending") throw new Error(`already ${a.status}`);
    if (decision !== "approve") return this.update(id, { status: "rejected", decided: isoNow() });
    this.update(id, { status: "running", decided: isoNow() });
    try {
      const result = await run(a);
      return this.update(id, { status: "done", result: String(result).slice(0, 20000), finished: isoNow() });
    } catch (e) {
      return this.update(id, { status: "failed", result: String(e.message || e).slice(0, 4000), finished: isoNow() });
    }
  }

  /** Decided approvals from a chat thread that the model has not been told about yet. */
  takeUnreported(threadId) {
    const list = this.all();
    const out = list.filter((a) => a.threadId === threadId && !a.reported && ["done", "failed", "rejected", "expired"].includes(a.status));
    if (out.length) { for (const a of out) a.reported = true; this.save(list); }
    return out;
  }
}

export class Notifications extends EventEmitter {
  constructor(file) { super(); this.file = file; }
  list() { return readJson(this.file, []).slice().reverse(); }
  unread() { return readJson(this.file, []).filter((n) => !n.read).length; }
  add({ title, message, from, level = "info", link }) {
    const l = readJson(this.file, []);
    const n = { id: newId("ntf"), title: String(title).slice(0, 200), message: String(message || "").slice(0, 4000), from, level, link, created: isoNow(), read: false };
    l.push(n);
    writeJson(this.file, l.slice(-300));
    this.emit("created", n);
    return n;
  }
  markRead(id) {
    const l = readJson(this.file, []);
    for (const n of l) if (!id || n.id === id) n.read = true;
    writeJson(this.file, l);
  }
}

export class RunLog {
  constructor(dir) { this.dir = dir; }
  start({ kind, name, trigger }) {
    const run = { id: newId("run"), kind, name, trigger, status: "running", started: isoNow(), events: [], changes: [], report: [], flags: [] };
    this.save(run);
    return run;
  }
  save(run) {
    writeJson(path.join(this.dir, `${run.id}.json`), run);
  }
  finish(run, status, extra = {}) {
    Object.assign(run, extra, { status, finished: isoNow() });
    this.save(run);
    this.prune();
    return run;
  }
  get(id) { return /^run_[a-f0-9]+$/.test(id) ? readJson(path.join(this.dir, `${id}.json`)) : null; }
  list({ limit = 50, name } = {}) {
    let files = [];
    try { files = fs.readdirSync(this.dir).filter((f) => f.endsWith(".json")); } catch { return []; }
    const items = files.map((f) => { try { return { f, t: fs.statSync(path.join(this.dir, f)).mtimeMs }; } catch { return null; } }).filter(Boolean)
      .sort((a, b) => b.t - a.t);
    const out = [];
    for (const { f } of items) {
      const r = readJson(path.join(this.dir, f));
      if (!r || (name && r.name !== name)) continue;
      const { events, ...summary } = r;
      out.push({ ...summary, eventCount: events?.length || 0 });
      if (out.length >= limit) break;
    }
    return out;
  }
  prune(max = 500) {
    try {
      const files = fs.readdirSync(this.dir).filter((f) => f.endsWith(".json"))
        .map((f) => ({ f, t: fs.statSync(path.join(this.dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
      for (const { f } of files.slice(max)) fs.rmSync(path.join(this.dir, f), { force: true });
    } catch { /* ignore */ }
  }
}

export class StateFile {
  constructor(file) { this.file = file; }
  get(key) { return readJson(this.file, {})[key] || {}; }
  set(key, patch) {
    const all = readJson(this.file, {});
    all[key] = { ...(all[key] || {}), ...patch };
    writeJson(this.file, all);
    return all[key];
  }
}
