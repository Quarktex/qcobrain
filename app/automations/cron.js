// Schedules. Accepts 5-field cron ("*/15 9-17 * * 1-5"), the @hourly/@daily/@weekly/@monthly
// macros, and plain forms: "every 15m", "every 2h", "every day", "hourly", "daily 08:00",
// "weekdays 09:30", "weekly mon 09:00", "monthly 1 09:00". Times are the machine's local time.

const DOW = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function hm(s) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(String(s).trim());
  if (!m) throw new Error(`bad time "${s}" (use 08:00 or 8am)`);
  let h = +m[1];
  const mi = m[2] ? +m[2] : 0;
  if (m[3]) { const pm = m[3].toLowerCase() === "pm"; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  if (h > 23 || mi > 59) throw new Error(`bad time "${s}"`);
  return [h, mi];
}

/** Turn any accepted schedule string into either {everyMs} or a cron expression. */
export function normalizeSchedule(input) {
  const s = String(input).trim().toLowerCase().replace(/\s+/g, " ");
  const macros = { "@hourly": "0 * * * *", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@weekly": "0 0 * * 0", "@monthly": "0 0 1 * *", hourly: "0 * * * *" };
  if (macros[s]) return { cron: macros[s] };
  let m = /^every (\d+) ?(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)$/.exec(s);
  if (m) {
    const n = +m[1], u = m[2][0];
    const ms = n * (u === "s" ? 1e3 : u === "m" ? 6e4 : u === "h" ? 36e5 : 864e5);
    if (ms < 60e3) throw new Error("the shortest interval is every 1m");
    return { everyMs: ms };
  }
  if (s === "every day" || s === "daily") return { cron: "0 9 * * *" };
  if (s === "every hour") return { cron: "0 * * * *" };
  m = /^(?:daily|every day)(?: at)? (.+)$/.exec(s);
  if (m) { const [h, mi] = hm(m[1]); return { cron: `${mi} ${h} * * *` }; }
  m = /^weekdays?(?: at)? (.+)$/.exec(s);
  if (m) { const [h, mi] = hm(m[1]); return { cron: `${mi} ${h} * * 1-5` }; }
  m = /^weekends?(?: at)? (.+)$/.exec(s);
  if (m) { const [h, mi] = hm(m[1]); return { cron: `${mi} ${h} * * 0,6` }; }
  m = /^(?:weekly|every) (sun|mon|tue|wed|thu|fri|sat)[a-z]*(?: at)? (.+)$/.exec(s);
  if (m) { const [h, mi] = hm(m[2]); return { cron: `${mi} ${h} * * ${DOW[m[1]]}` }; }
  m = /^monthly (\d{1,2})(?:st|nd|rd|th)?(?: at)? (.+)$/.exec(s);
  if (m) { const [h, mi] = hm(m[2]); return { cron: `${mi} ${h} ${+m[1]} * *` }; }
  const fields = s.replace(/^cron:?\s*/, "").split(" ");
  if (fields.length === 5) { parseCron(fields.join(" ")); return { cron: fields.join(" ") }; }
  throw new Error(`unknown schedule "${input}". Try "every 30m", "daily 08:00", "weekdays 09:30" or a cron line.`);
}

function field(spec, lo, hi, names) {
  const out = new Set();
  for (const part of spec.split(",")) {
    const [rangeRaw, stepRaw] = part.split("/");
    const step = stepRaw ? +stepRaw : 1;
    if (!(step >= 1)) throw new Error(`bad step in "${spec}"`);
    const val = (x) => {
      const n = names?.[x.toLowerCase().slice(0, 3)] ?? +x;
      if (!Number.isInteger(n)) throw new Error(`bad value "${x}" in "${spec}"`);
      return n;
    };
    let a, b;
    if (rangeRaw === "*") { a = lo; b = hi; }
    else if (rangeRaw.includes("-")) { const [x, y] = rangeRaw.split("-"); a = val(x); b = val(y); }
    else { a = val(rangeRaw); b = stepRaw ? hi : a; }
    if (a < lo || b > hi || a > b) throw new Error(`value out of range in "${spec}"`);
    for (let x = a; x <= b; x += step) out.add(x);
  }
  if (names === DOW && out.has(7)) { out.delete(7); out.add(0); }
  return out;
}

export function parseCron(expr) {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) throw new Error(`cron needs 5 fields, got "${expr}"`);
  return {
    min: field(f[0], 0, 59), hour: field(f[1], 0, 23), dom: field(f[2], 1, 31),
    mon: field(f[3], 1, 12, MON), dow: field(f[4], 0, 7, DOW),
    domStar: f[2] === "*", dowStar: f[4] === "*",
  };
}

function dayMatches(c, d) {
  const dom = c.dom.has(d.getDate()), dow = c.dow.has(d.getDay());
  if (c.domStar && c.dowStar) return true;
  if (c.domStar) return dow;
  if (c.dowStar) return dom;
  return dom || dow; // classic cron: either restricted field may match
}

/** Next time strictly after `from` that the cron expression fires (local time). */
export function nextCron(expr, from = new Date()) {
  const c = typeof expr === "string" ? parseCron(expr) : expr;
  const d = new Date(from.getTime());
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const limit = from.getTime() + 366 * 864e5 * 2;
  while (d.getTime() <= limit) {
    if (!c.mon.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0, 0); continue; }
    if (!dayMatches(c, d)) { d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); continue; }
    if (!c.hour.has(d.getHours())) { d.setHours(d.getHours() + 1, 0, 0, 0); continue; }
    if (!c.min.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1, 0, 0); continue; }
    return d;
  }
  return null;
}

/**
 * When a schedule is next due. `lastRun` is the last time it ran (or null); `anchor` is when it
 * was switched on, used until the first run. A due time in the past means "run now". After a
 * sleep or a restart a missed slot runs once, not once per missed slot.
 */
export function nextRun(schedule, lastRun, anchor = new Date()) {
  const n = typeof schedule === "string" ? normalizeSchedule(schedule) : schedule;
  if (n.everyMs) {
    if (!lastRun) return new Date(new Date(anchor).getTime() + Math.min(n.everyMs, 60e3));
    return new Date(new Date(lastRun).getTime() + n.everyMs);
  }
  return nextCron(n.cron, new Date(lastRun || anchor));
}

export function describeSchedule(schedule) {
  try {
    const n = normalizeSchedule(schedule);
    if (n.everyMs) {
      const m = n.everyMs / 6e4;
      const every = (k, unit) => (k === 1 ? `every ${unit}` : `every ${k} ${unit}s`);
      return m % 1440 === 0 ? every(m / 1440, "day") : m % 60 === 0 ? every(m / 60, "hour") : every(m, "minute");
    }
    return cronInWords(n.cron);
  } catch (e) { return `invalid: ${e.message}`; }
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Plain words for the common shapes; anything else is shown as the cron line itself. */
function cronInWords(expr) {
  const [mi, h, dom, mon, dow] = expr.split(" ");
  const num = (x) => /^\d+$/.test(x);
  if (mi === "0" && h === "*" && dom === "*" && mon === "*" && dow === "*") return "every hour";
  if (!num(mi) || !num(h) || mon !== "*") return `cron ${expr}`;
  const at = `at ${String(+h).padStart(2, "0")}:${String(+mi).padStart(2, "0")}`;
  if (dom === "*" && dow === "*") return `every day ${at}`;
  if (dom === "*" && dow === "1-5") return `weekdays ${at}`;
  if (dom === "*" && (dow === "0,6" || dow === "6,0")) return `weekends ${at}`;
  if (dom === "*" && num(dow) && +dow <= 7) return `every ${DAY_NAMES[+dow % 7]} ${at}`;
  if (num(dom) && dow === "*") return `monthly on day ${+dom} ${at}`;
  return `cron ${expr}`;
}
