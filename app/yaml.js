// A small YAML subset parser for loop and workflow frontmatter. Supports block mappings and
// sequences, "- key: value" items, flow [lists] and {maps}, quoted and plain scalars, numbers,
// booleans, null, comments, and | / > block scalars. Not supported: anchors, tags, multi-docs.

export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { data: {}, body: text };
  return { data: parseYaml(m[1]) || {}, body: text.slice(m[0].length) };
}

export function parseYaml(src) {
  const lines = src.replace(/\r\n?/g, "\n").split("\n").map((raw, idx) => ({ raw: raw.replace(/\t/g, "  "), n: idx + 1 }));
  let i = 0;
  const indentOf = (s) => s.match(/^ */)[0].length;
  const blank = (s) => /^\s*(#.*)?$/.test(s);
  const isSeq = (t) => t === "-" || t.startsWith("- ");
  const fail = (msg) => { throw new Error(`YAML line ${lines[Math.min(i, lines.length - 1)]?.n ?? "?"}: ${msg}`); };

  function skipBlank() { while (i < lines.length && blank(lines[i].raw)) i++; }

  function node(minIndent) {
    skipBlank();
    if (i >= lines.length) return null;
    const ind = indentOf(lines[i].raw);
    if (ind < minIndent) return null;
    return isSeq(lines[i].raw.slice(ind)) ? seq(ind) : map(ind);
  }

  function seq(ind) {
    const out = [];
    for (;;) {
      skipBlank();
      if (i >= lines.length) break;
      const raw = lines[i].raw, ci = indentOf(raw), t = raw.slice(ci);
      if (ci !== ind || !isSeq(t)) break;
      const rest = t === "-" ? "" : t.slice(2);
      const rt = stripComment(rest).trim();
      if (rt === "") { i++; out.push(node(ind + 1)); continue; }
      if (keyLine(rest)) { lines[i] = { raw: " ".repeat(ci + 2) + rest, n: lines[i].n }; out.push(map(ci + 2)); continue; }
      i++;
      out.push(value(rt, ind));
    }
    return out;
  }

  function map(ind) {
    const out = {};
    for (;;) {
      skipBlank();
      if (i >= lines.length) break;
      const raw = lines[i].raw, ci = indentOf(raw), t = raw.slice(ci);
      if (ci !== ind || isSeq(t)) break;
      const m = /^("((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|[^:#]+?)\s*:(?:[ ]+|$)(.*)$/.exec(t);
      if (!m) fail(`expected "key: value", got "${t.trim()}"`);
      const key = m[2] !== undefined ? JSON.parse(`"${m[2]}"`) : m[3] !== undefined ? m[3].replace(/''/g, "'") : m[1].trim();
      const rest = stripComment(m[4]).trim();
      i++;
      if (rest === "") {
        skipBlank();
        if (i < lines.length) {
          const ni = indentOf(lines[i].raw), nt = lines[i].raw.slice(ni);
          if (ni > ind) { out[key] = node(ind + 1); continue; }
          if (ni === ind && isSeq(nt)) { out[key] = seq(ind); continue; }
        }
        out[key] = null;
      } else out[key] = value(rest, ind);
    }
    return out;
  }

  function keyLine(t) {
    return /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#'"{[\-][^:#]*?|-[^\s:#][^:#]*?)\s*:(?:[ ]|$)/.test(t);
  }

  function value(s, ind) {
    if (/^[|>][-+]?$/.test(s)) return blockScalar(s, ind);
    if (s[0] === "[" || s[0] === "{") {
      let buf = s;
      while (!balanced(buf) && i < lines.length) buf += " " + stripComment(lines[i++].raw).trim();
      const p = { s: buf, k: 0 };
      const v = flow(p);
      return v;
    }
    return scalar(s);
  }

  function blockScalar(style, ind) {
    const folded = style[0] === ">";
    const chomp = style.includes("-") ? "strip" : style.includes("+") ? "keep" : "clip";
    const buf = [];
    let bi = -1;
    while (i < lines.length) {
      const raw = lines[i].raw;
      if (raw.trim() === "") { buf.push(""); i++; continue; }
      const ci = indentOf(raw);
      if (ci <= ind || (bi >= 0 && ci < bi)) break;
      if (bi < 0) bi = ci;
      buf.push(raw.slice(bi));
      i++;
    }
    let trailing = 0;
    while (buf.length && buf[buf.length - 1] === "") { buf.pop(); trailing++; }
    let s;
    if (folded) {
      s = "";
      for (let k = 0; k < buf.length; k++) {
        if (buf[k] === "") s += "\n";
        else s += (s && !s.endsWith("\n") ? " " : "") + buf[k];
      }
    } else s = buf.join("\n");
    if (chomp === "clip" && buf.length) s += "\n";
    if (chomp === "keep") s += "\n".repeat(trailing + 1);
    return s;
  }

  return node(0);
}

function balanced(s) {
  let depth = 0, q = null;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (q) { if (c === "\\" && q === '"') k++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
  }
  return depth <= 0;
}

function stripComment(s) {
  let q = null;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (q) { if (c === "\\" && q === '"') k++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { if (k === 0 || /[\s[{,:]/.test(s[k - 1])) q = c; continue; }
    if (c === "#" && (k === 0 || /\s/.test(s[k - 1]))) return s.slice(0, k);
  }
  return s;
}

function scalar(s) {
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try { return JSON.parse(s.replace(/\\'/g, "'")); } catch { return s.slice(1, -1); }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) return s.slice(1, -1).replace(/''/g, "'");
  if (/^(null|Null|NULL|~)$/.test(s)) return null;
  if (/^(true|True|TRUE)$/.test(s)) return true;
  if (/^(false|False|FALSE)$/.test(s)) return false;
  if (/^[-+]?\d+$/.test(s) && !/^[-+]?0\d/.test(s)) return parseInt(s, 10);
  if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(s) && !/^[-+]?0\d/.test(s)) return parseFloat(s);
  return s;
}

function flow(p) {
  ws(p);
  const c = p.s[p.k];
  if (c === "[") {
    p.k++;
    const out = [];
    for (;;) {
      ws(p);
      if (p.s[p.k] === "]") { p.k++; return out; }
      out.push(flow(p));
      ws(p);
      if (p.s[p.k] === ",") { p.k++; continue; }
      if (p.s[p.k] === "]") { p.k++; return out; }
      throw new Error(`YAML flow list: unexpected "${p.s[p.k] ?? "end"}"`);
    }
  }
  if (c === "{") {
    p.k++;
    const out = {};
    for (;;) {
      ws(p);
      if (p.s[p.k] === "}") { p.k++; return out; }
      const key = String(flowScalar(p, true));
      ws(p);
      if (p.s[p.k] !== ":") throw new Error(`YAML flow map: expected ":" after ${key}`);
      p.k++;
      ws(p);
      out[key] = p.s[p.k] === "," || p.s[p.k] === "}" ? null : flow(p);
      ws(p);
      if (p.s[p.k] === ",") { p.k++; continue; }
      if (p.s[p.k] === "}") { p.k++; return out; }
      throw new Error(`YAML flow map: unexpected "${p.s[p.k] ?? "end"}"`);
    }
  }
  return flowScalar(p, false);
}

function ws(p) { while (p.k < p.s.length && /\s/.test(p.s[p.k])) p.k++; }

function flowScalar(p, isKey) {
  const c = p.s[p.k];
  if (c === '"' || c === "'") {
    let k = p.k + 1;
    for (; k < p.s.length; k++) {
      if (c === '"' && p.s[k] === "\\") { k++; continue; }
      if (p.s[k] === c) { if (c === "'" && p.s[k + 1] === "'") { k++; continue; } break; }
    }
    const raw = p.s.slice(p.k, k + 1);
    p.k = k + 1;
    return scalar(raw);
  }
  let k = p.k;
  while (k < p.s.length && !/[,\]}]/.test(p.s[k]) && !(p.s[k] === ":" && (isKey || /\s/.test(p.s[k + 1] ?? " ")))) k++;
  const raw = p.s.slice(p.k, k).trim();
  p.k = k;
  return scalar(raw);
}
