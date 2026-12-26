// Made by Farbod Yekta.
// SQL Join Studio engine: a small SELECT parser and executor that remembers which source rows made each result row.
// Shared by the web app, the REST API and the mobile app. No dependencies.

export class SqlError extends Error {
  constructor(message, pos) { super(message); this.name = "SqlError"; this.pos = pos == null ? null : pos; }
}

export const JOINS = [
  { id: "inner", label: "INNER", keyword: "INNER JOIN", keeps: "only rows that match on both sides" },
  { id: "left", label: "LEFT", keyword: "LEFT JOIN", keeps: "every left row, with NULLs where nothing matches" },
  { id: "right", label: "RIGHT", keyword: "RIGHT JOIN", keeps: "every right row, with NULLs where nothing matches" },
  { id: "full", label: "FULL", keyword: "FULL JOIN", keeps: "every row from both sides, matched or not" },
  { id: "leftonly", label: "LEFT ONLY", keyword: "LEFT JOIN", keeps: "only left rows that have no match" },
  { id: "rightonly", label: "RIGHT ONLY", keyword: "RIGHT JOIN", keeps: "only right rows that have no match" },
];

export const LIMITS = { sql: 4000, tableRows: 500, joinedRows: 20000 };

const KEYWORDS = new Set(("SELECT DISTINCT FROM JOIN INNER LEFT RIGHT FULL OUTER CROSS ON WHERE GROUP BY HAVING ORDER ASC DESC LIMIT OFFSET AS AND OR NOT IS NULL IN LIKE BETWEEN TRUE FALSE USING NATURAL UNION").split(" "));
const AGGREGATES = new Set(["COUNT", "SUM", "AVG", "MIN", "MAX"]);
const SCALARS = {
  COALESCE: (...a) => { const v = a.find((x) => x !== null); return v === undefined ? null : v; },
  UPPER: (a) => (a === null ? null : String(a).toUpperCase()),
  LOWER: (a) => (a === null ? null : String(a).toLowerCase()),
  LENGTH: (a) => (a === null ? null : String(a).length),
  ABS: (a) => (a === null ? null : Math.abs(num(a))),
  ROUND: (a, d) => { if (a === null) return null; const p = 10 ** (d || 0); const v = num(a); return Math.sign(v) * Math.round(Math.abs(v) * p + 1e-9) / p; },
};

function num(v) { const n = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(n) ? n : 0; }

// ---------- Tokenizer ----------
function tokenize(sql) {
  const out = [];
  const re = /\s+|--[^\n]*|([A-Za-z_][A-Za-z0-9_]*)|"((?:[^"]|"")+)"|(\d+(?:\.\d+)?|\.\d+)|'((?:[^']|'')*)'|(<=|>=|<>|!=|\|\||[=<>(),.*+\-/;])/y;
  let pos = 0;
  while (pos < sql.length) {
    re.lastIndex = pos;
    const m = re.exec(sql);
    if (!m) throw new SqlError(sql[pos] === "'" ? "This text value is missing its closing quote." : "Unexpected character " + sql[pos], pos);
    if (m[1] !== undefined) {
      const up = m[1].toUpperCase();
      out.push(KEYWORDS.has(up) ? { t: "kw", v: up, pos } : { t: "id", v: m[1], pos });
    } else if (m[2] !== undefined) out.push({ t: "id", v: m[2].replace(/""/g, '"'), pos, quoted: true });
    else if (m[3] !== undefined) out.push({ t: "num", v: Number(m[3]), pos });
    else if (m[4] !== undefined) out.push({ t: "str", v: m[4].replace(/''/g, "'"), pos });
    else if (m[5] !== undefined) out.push({ t: "op", v: m[5], pos });
    pos = re.lastIndex;
  }
  out.push({ t: "end", v: "end of query", pos: sql.length });
  return out;
}

// ---------- Parser ----------
export function parse(sql) {
  if (typeof sql !== "string" || !sql.trim()) throw new SqlError("Write a SELECT query first.", 0);
  if (sql.length > LIMITS.sql) throw new SqlError("That query is too long for the studio.", 0);
  const toks = tokenize(sql);
  let i = 0;
  const peek = () => toks[i];
  const is = (v, t) => peek().v === v && (t ? peek().t === t : peek().t === "kw" || peek().t === "op");
  const take = (v) => (is(v) ? toks[i++] : null);
  const need = (v, why) => take(v) || fail("Expected " + v + (why || "") + " but found " + peek().v + ".");
  const fail = (msg, tok) => { throw new SqlError(msg, (tok || peek()).pos); };
  const ident = (what) => (peek().t === "id" ? toks[i++].v : fail("Expected " + what + " but found " + peek().v + "."));

  if (!is("SELECT")) fail("The studio runs SELECT queries, so start with SELECT.");
  i++;
  const q = { distinct: Boolean(take("DISTINCT")), items: [], from: [], where: null, group: [], having: null, order: [], limit: null, offset: 0 };

  do {
    if (take("*")) { q.items.push({ star: true }); continue; }
    if (peek().t === "id" && toks[i + 1].v === "." && toks[i + 2].v === "*") { q.items.push({ star: true, table: toks[i].v, pos: toks[i].pos }); i += 3; continue; }
    const start = peek().pos;
    const e = expr();
    const text = sql.slice(start, toks[i].pos).trim();
    let alias = null;
    if (take("AS")) alias = ident("a column name after AS"); else if (peek().t === "id") alias = toks[i++].v;
    q.items.push({ e, alias, name: alias || (e.k === "col" ? e.name : text) });
  } while (take(","));

  need("FROM", " after the column list");
  q.from.push({ ...source(), join: null, on: null });
  for (;;) {
    const at = peek();
    let join = null;
    if (take(",")) join = "cross";
    else if (take("JOIN")) join = "inner";
    else if (take("INNER")) { need("JOIN"); join = "inner"; }
    else if (take("CROSS")) { need("JOIN"); join = "cross"; }
    else if (is("LEFT") || is("RIGHT") || is("FULL")) { join = toks[i++].v.toLowerCase(); take("OUTER"); need("JOIN"); }
    else if (is("NATURAL")) fail("NATURAL JOIN is not supported. Write the match with ON so you can see it.");
    if (!join) break;
    const s = source();
    let on = null;
    if (is("USING")) fail("USING is not supported here. Write ON a.column = b.column.");
    if (take("ON")) on = expr();
    else if (join !== "cross") fail("This " + join.toUpperCase() + " JOIN needs an ON condition that says how rows match.", at);
    q.from.push({ ...s, join, on });
  }
  if (take("WHERE")) q.where = expr();
  if (take("GROUP")) { need("BY"); do q.group.push(expr()); while (take(",")); }
  if (take("HAVING")) q.having = expr();
  if (take("ORDER")) { need("BY"); do { const e = expr(); const desc = Boolean(take("DESC")); if (!desc) take("ASC"); q.order.push({ e, desc }); } while (take(",")); }
  if (take("LIMIT")) { q.limit = count("LIMIT"); if (take("OFFSET")) q.offset = count("OFFSET"); }
  take(";");
  if (is("UNION")) fail("UNION is not supported. Try FULL JOIN to keep both sides.");
  if (peek().t !== "end") fail("Did not expect " + peek().v + " here.");
  return q;

  function count(word) { const t = toks[i++]; return t.t === "num" && Number.isInteger(t.v) ? t.v : fail(word + " needs a whole number.", t); }
  function source() {
    const tok = peek();
    if (take("(")) fail("Subqueries are not supported yet. Join the tables directly.", tok);
    const table = ident("a table name");
    let alias = null;
    if (take("AS")) alias = ident("an alias after AS"); else if (peek().t === "id") alias = toks[i++].v;
    return { table, alias: alias || table, pos: tok.pos };
  }
  function expr() { let l = and(); while (take("OR")) l = { k: "or", l, r: and() }; return l; }
  function and() { let l = not(); while (take("AND")) l = { k: "and", l, r: not() }; return l; }
  function not() { return take("NOT") ? { k: "not", e: not() } : compare(); }
  function compare() {
    let l = add();
    for (;;) {
      const t = peek();
      if (t.t === "op" && ["=", "<>", "!=", "<", ">", "<=", ">="].includes(t.v)) { i++; l = { k: "cmp", op: t.v === "!=" ? "<>" : t.v, l, r: add() }; continue; }
      if (take("IS")) { const neg = Boolean(take("NOT")); need("NULL"); l = { k: "isnull", e: l, neg }; continue; }
      const neg = is("NOT") && ["IN", "LIKE", "BETWEEN"].includes(toks[i + 1].v) ? Boolean(take("NOT")) : false;
      if (take("IN")) { need("("); const list = []; do list.push(expr()); while (take(",")); need(")"); l = { k: "in", e: l, list, neg }; continue; }
      if (take("LIKE")) { l = { k: "like", l, r: add(), neg }; continue; }
      if (take("BETWEEN")) { const lo = add(); need("AND"); l = { k: "between", e: l, lo, hi: add(), neg }; continue; }
      return l;
    }
  }
  function add() { let l = mul(); while (is("+") || is("-")) { const op = toks[i++].v; l = { k: "math", op, l, r: mul() }; } return l; }
  function mul() { let l = cat(); while (is("*") || is("/")) { const op = toks[i++].v; l = { k: "math", op, l, r: cat() }; } return l; }
  function cat() { let l = unary(); while (take("||")) l = { k: "cat", l, r: unary() }; return l; }
  function unary() { if (take("-")) return { k: "neg", e: unary() }; take("+"); return primary(); }
  function primary() {
    const t = toks[i];
    if (t.t === "num" || t.t === "str") { i++; return { k: "lit", v: t.v }; }
    if (take("NULL")) return { k: "lit", v: null };
    if (take("TRUE")) return { k: "lit", v: 1 };
    if (take("FALSE")) return { k: "lit", v: 0 };
    if (take("(")) { if (is("SELECT")) fail("Subqueries are not supported yet."); const e = expr(); need(")", " to close the bracket"); return e; }
    if (t.t !== "id") fail("Expected a column or value but found " + t.v + ".");
    i++;
    if (!t.quoted && take("(")) {
      const fn = t.v.toUpperCase();
      if (AGGREGATES.has(fn)) {
        if (fn === "COUNT" && take("*")) { need(")"); return { k: "agg", fn, e: null, distinct: false, pos: t.pos }; }
        const distinct = Boolean(take("DISTINCT"));
        const e = expr(); need(")");
        return { k: "agg", fn, e, distinct, pos: t.pos };
      }
      if (!Object.hasOwn(SCALARS, fn)) fail("Unknown function " + t.v + ". Try COUNT, SUM, AVG, MIN, MAX, COALESCE, ROUND, UPPER or LOWER.", t);
      const args = [];
      if (!is(")")) do args.push(expr()); while (take(","));
      need(")");
      if (!args.length) fail(fn + " needs a value inside its brackets.", t);
      return { k: "fn", fn, args };
    }
    if (take(".")) return { k: "col", table: t.v, name: ident("a column name after the dot"), pos: t.pos };
    return { k: "col", table: null, name: t.v, pos: t.pos };
  }
}

// ---------- Values: three-valued logic, like a real database ----------
function order2(a, b) {
  if (typeof a !== typeof b) {
    const na = typeof a === "number" ? a : a.trim() === "" ? NaN : Number(a), nb = typeof b === "number" ? b : b.trim() === "" ? NaN : Number(b);
    if (Number.isNaN(na) || Number.isNaN(nb)) return typeof a === "number" ? -1 : 1;
    return na - nb;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
const sortNulls = (a, b) => (a === null ? (b === null ? 0 : -1) : b === null ? 1 : order2(a, b));
const bool = (v) => (v === null ? null : typeof v === "number" ? v !== 0 : num(v) !== 0);
const bit = (v) => (v === null ? null : v ? 1 : 0);
const negate = (v) => (v === null ? null : !v);
const likeCache = new Map();
function like(text, pattern) {
  let re = likeCache.get(pattern);
  if (!re) {
    re = new RegExp("^" + String(pattern).replace(/[.*+?^$()|[\]\\{}]/g, "\\$&").replace(/%/g, "[^]*").replace(/_/g, "[^]") + "$", "i");
    if (likeCache.size > 200) likeCache.clear();
    likeCache.set(pattern, re);
  }
  return re.test(String(text));
}

const columnsOf = (rows) => { const s = new Set(); for (const r of rows) for (const k of Object.keys(r)) s.add(k); return [...s]; };
const find = (names, want) => (names.includes(want) ? want : names.find((n) => n.toLowerCase() === want.toLowerCase()));

/**
 * Run a SELECT against tables ({ name: [row, ...] }).
 * Returns columns, rows, the source tables, every joined row as source indexes (null = padded side),
 * and for each result row the joined rows it came from.
 */
export function run(sql, tables) {
  const q = parse(sql);
  const names = Object.keys(tables);
  const src = q.from.map((f) => {
    const name = find(names, f.table);
    if (!name) throw new SqlError("There is no table called " + f.table + ". This dataset has " + names.join(", ") + ".", f.pos);
    return { table: name, alias: f.alias, rows: tables[name], cols: columnsOf(tables[name]) };
  });
  src.forEach((s, n) => { if (src.findIndex((o) => o.alias.toLowerCase() === s.alias.toLowerCase()) !== n) throw new SqlError("Two tables are both called " + s.alias + ". Give one an alias.", q.from[n].pos); });

  function resolve(node, upto) {
    const pool = src.slice(0, upto);
    if (node.table) {
      const s = pool.findIndex((x) => x.alias.toLowerCase() === node.table.toLowerCase());
      if (s < 0) throw new SqlError(node.table + " is not a table in this query" + (src.some((x) => x.alias.toLowerCase() === node.table.toLowerCase()) ? " yet. It is joined later." : "."), node.pos);
      const c = find(pool[s].cols, node.name);
      if (!c) throw new SqlError(node.table + " has no column " + node.name + ". It has " + pool[s].cols.join(", ") + ".", node.pos);
      return { s, c };
    }
    const hits = pool.map((x, s) => ({ s, c: find(x.cols, node.name) })).filter((h) => h.c);
    if (!hits.length) throw new SqlError("No table here has a column called " + node.name + ".", node.pos);
    if (hits.length > 1) throw new SqlError(node.name + " is in more than one table. Write " + hits.map((h) => pool[h.s].alias + "." + h.c).join(" or ") + ".", node.pos);
    return hits[0];
  }
  // Turns a parsed expression into a function of one joined row (or of a group of them for aggregates).
  function compile(n, upto, agg) {
    const sub = (e) => compile(e, upto, agg);
    switch (n.k) {
      case "lit": return () => n.v;
      case "col": { const { s, c } = resolve(n, upto); const rows = src[s].rows; return (j) => { const at = j[s]; if (at == null) return null; const v = rows[at][c]; return v === undefined ? null : v; }; }
      case "and": { const l = sub(n.l), r = sub(n.r); return (j, g) => { const a = bool(l(j, g)); if (a === false) return 0; const b = bool(r(j, g)); return b === false ? 0 : a === null || b === null ? null : 1; }; }
      case "or": { const l = sub(n.l), r = sub(n.r); return (j, g) => { const a = bool(l(j, g)); if (a === true) return 1; const b = bool(r(j, g)); return b === true ? 1 : a === null || b === null ? null : 0; }; }
      case "not": { const e = sub(n.e); return (j, g) => bit(negate(bool(e(j, g)))); }
      case "isnull": { const e = sub(n.e); return (j, g) => bit((e(j, g) === null) !== n.neg); }
      case "cmp": {
        const l = sub(n.l), r = sub(n.r);
        const test = { "=": (d) => d === 0, "<>": (d) => d !== 0, "<": (d) => d < 0, ">": (d) => d > 0, "<=": (d) => d <= 0, ">=": (d) => d >= 0 }[n.op];
        return (j, g) => { const a = l(j, g), b = r(j, g); return a === null || b === null ? null : bit(test(order2(a, b))); };
      }
      case "in": {
        const e = sub(n.e), list = n.list.map(sub);
        return (j, g) => { const a = e(j, g); if (a === null) return null; let unknown = false; for (const f of list) { const b = f(j, g); if (b === null) unknown = true; else if (order2(a, b) === 0) return bit(!n.neg); } return unknown ? null : bit(n.neg); };
      }
      case "like": { const l = sub(n.l), r = sub(n.r); return (j, g) => { const a = l(j, g), b = r(j, g); return a === null || b === null ? null : bit(like(a, b) !== n.neg); }; }
      case "between": return sub(n.neg ? { k: "not", e: { ...n, neg: false } } : { k: "and", l: { k: "cmp", op: ">=", l: n.e, r: n.lo }, r: { k: "cmp", op: "<=", l: n.e, r: n.hi } });
      case "math": {
        const l = sub(n.l), r = sub(n.r);
        return (j, g) => { const a = l(j, g), b = r(j, g); if (a === null || b === null) return null; const x = num(a), y = num(b); return n.op === "+" ? x + y : n.op === "-" ? x - y : n.op === "*" ? x * y : y === 0 ? null : x / y; };
      }
      case "cat": { const l = sub(n.l), r = sub(n.r); return (j, g) => { const a = l(j, g), b = r(j, g); return a === null || b === null ? null : String(a) + String(b); }; }
      case "neg": { const e = sub(n.e); return (j, g) => { const a = e(j, g); return a === null ? null : -num(a); }; }
      case "fn": { const args = n.args.map(sub); return (j, g) => SCALARS[n.fn](...args.map((f) => f(j, g))); }
      case "agg": {
        if (!agg) throw new SqlError(n.fn + " cannot be used here. Filter groups with HAVING instead.", n.pos);
        const e = n.e ? compile(n.e, upto, false) : null;
        return (j, g) => {
          if (!e) return g.length;
          let v = g.map((x) => e(x)).filter((x) => x !== null);
          if (n.distinct) v = [...new Set(v)];
          if (n.fn === "COUNT") return v.length;
          if (!v.length) return null;
          if (n.fn === "MIN") return v.reduce((a, b) => (order2(b, a) < 0 ? b : a));
          if (n.fn === "MAX") return v.reduce((a, b) => (order2(b, a) > 0 ? b : a));
          const sum = v.reduce((a, b) => a + num(b), 0);
          return n.fn === "SUM" ? sum : sum / v.length;
        };
      }
      default: throw new SqlError("Unsupported expression.");
    }
  }

  // Joins, left to right, exactly as written.
  let joined = src[0].rows.map((_, i) => [i]);
  for (let s = 1; s < src.length; s++) {
    const { join, on } = q.from[s];
    const test = on ? compile(on, s + 1, false) : null;
    const hit = new Set();
    const next = [];
    for (const row of joined) {
      let any = false;
      for (let r = 0; r < src[s].rows.length; r++) {
        const pair = [...row, r];
        if (test && bool(test(pair)) !== true) continue;
        any = true; hit.add(r); next.push(pair);
        if (next.length > LIMITS.joinedRows) throw new SqlError("This join makes more than " + LIMITS.joinedRows.toLocaleString("en-US") + " rows. Check the ON condition.", q.from[s].pos);
      }
      if (!any && (join === "left" || join === "full")) next.push([...row, null]);
    }
    if (join === "right" || join === "full") src[s].rows.forEach((_, r) => { if (!hit.has(r)) next.push([...Array(s).fill(null), r]); });
    joined = next;
  }
  if (q.where) { const w = compile(q.where, src.length, false); joined = joined.filter((j) => bool(w(j)) === true); }

  // Output columns
  const items = [];
  for (const it of q.items) {
    if (!it.star) { items.push(it); continue; }
    const pick = it.table ? src.findIndex((x) => x.alias.toLowerCase() === it.table.toLowerCase()) : -1;
    if (it.table && pick < 0) throw new SqlError(it.table + " is not a table in this query.", it.pos);
    src.forEach((x, s) => { if (pick < 0 || pick === s) for (const c of x.cols) items.push({ e: { k: "col", table: x.alias, name: c }, name: c }); });
  }
  const byAlias = (e) => {
    if (e.k === "lit" && Number.isInteger(e.v)) { const it = items[e.v - 1]; if (!it) throw new SqlError("There is no result column number " + e.v + "."); return it.e; }
    if (e.k !== "col" || e.table) return e;
    const it = items.find((x) => x.alias && x.alias.toLowerCase() === e.name.toLowerCase());
    return it ? it.e : e;
  };
  const group = q.group.map(byAlias);
  const order = q.order.map((o) => ({ e: byAlias(o.e), desc: o.desc }));
  const grouped = group.length > 0 || q.having || [...items, ...order].some((x) => hasAgg(x.e));

  let out;
  if (grouped) {
    const same = (e) => { if (e.k === "col") { const r = resolve(e, src.length); return "c" + r.s + "." + r.c; } return JSON.stringify(e, (k, v) => (k === "pos" ? undefined : v)); };
    const keys = new Set(group.map(same));
    const check = (e) => {
      if (!e || typeof e !== "object" || e.k === "agg" || e.k === "lit" || keys.has(same(e))) return;
      if (e.k === "col") throw new SqlError("Add " + (e.table ? e.table + "." : "") + e.name + " to GROUP BY, or wrap it in COUNT, SUM, MIN or another aggregate.", e.pos);
      for (const child of [e.l, e.r, e.e, e.lo, e.hi, ...(e.list || []), ...(e.args || [])]) if (child) check(child);
    };
    for (const x of [...items, ...order]) check(x.e);
    if (q.having) check(q.having);
    const fns = group.map((e) => compile(e, src.length, false));
    const groups = new Map();
    if (!fns.length) groups.set("[]", []);
    joined.forEach((j, n) => { const k = JSON.stringify(fns.map((f) => f(j))); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); });
    out = [...groups.values()].map((from) => ({ from, j: from.length ? joined[from[0]] : [], g: from.map((n) => joined[n]) }));
    if (q.having) { const h = compile(q.having, src.length, true); out = out.filter((o) => bool(h(o.j, o.g)) === true); }
  } else out = joined.map((j, n) => ({ from: [n], j, g: null }));

  const cells = items.map((it) => compile(it.e, src.length, grouped));
  const sorts = order.map((o) => ({ f: compile(o.e, src.length, grouped), desc: o.desc }));
  out = out.map((o) => ({ from: o.from, row: cells.map((f) => f(o.j, o.g)), sort: sorts.map((s) => s.f(o.j, o.g)) }));
  if (q.distinct) {
    const seen = new Map();
    for (const o of out) { const k = JSON.stringify(o.row); if (seen.has(k)) seen.get(k).from.push(...o.from); else seen.set(k, { ...o, from: [...o.from] }); }
    out = [...seen.values()];
  }
  if (sorts.length) out = out.map((o, n) => ({ o, n })).sort((a, b) => { for (let s = 0; s < sorts.length; s++) { const d = sortNulls(a.o.sort[s], b.o.sort[s]); if (d) return sorts[s].desc ? -d : d; } return a.n - b.n; }).map((x) => x.o);
  out = out.slice(q.offset, q.limit === null ? undefined : q.offset + q.limit);

  return {
    columns: items.map((it) => ({ name: it.name, source: it.e.k === "col" ? resolve(it.e, src.length).s : null })),
    rows: out.map((o) => o.row),
    from: out.map((o) => o.from),
    joined,
    sources: src.map((s, n) => ({ table: s.table, alias: s.alias, join: q.from[n].join })),
    grouped: Boolean(grouped),
  };
}

function hasAgg(e) {
  if (!e || typeof e !== "object") return false;
  return e.k === "agg" || [e.l, e.r, e.e, e.lo, e.hi, ...(e.list || []), ...(e.args || [])].some(hasAgg);
}

// ---------- Building and explaining joins ----------
export function quoteIdent(name) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !KEYWORDS.has(name.toUpperCase()) ? name : '"' + String(name).replace(/"/g, '""') + '"';
}

export function joinSql(ds, type) {
  const j = JOINS.find((x) => x.id === type);
  if (!j) throw new SqlError("Unknown join type " + type + ".");
  const l = quoteIdent(ds.left), r = quoteIdent(ds.right), lk = quoteIdent(ds.leftKey), rk = quoteIdent(ds.rightKey);
  let sql = "SELECT *\nFROM " + l + "\n" + j.keyword + " " + r + "\n  ON " + l + "." + lk + " = " + r + "." + rk;
  if (type === "leftonly") sql += "\nWHERE " + r + "." + rk + " IS NULL";
  if (type === "rightonly") sql += "\nWHERE " + l + "." + lk + " IS NULL";
  return sql;
}

/** Which rows pair up, and which are left over, before any join type decides what to keep. */
export function matchRows(ds) {
  const left = ds.tables[ds.left], right = ds.tables[ds.right];
  const val = (row, key) => (row[key] === undefined ? null : row[key]);
  const pairs = [];
  left.forEach((l, i) => right.forEach((r, j) => { const a = val(l, ds.leftKey), b = val(r, ds.rightKey); if (a !== null && b !== null && order2(a, b) === 0) pairs.push([i, j]); }));
  const l = new Set(pairs.map((p) => p[0])), r = new Set(pairs.map((p) => p[1]));
  return { pairs, leftOver: left.map((_, i) => i).filter((i) => !l.has(i)), rightOver: right.map((_, j) => j).filter((j) => !r.has(j)) };
}

export function joinCounts(ds) {
  const m = matchRows(ds), p = m.pairs.length, l = m.leftOver.length, r = m.rightOver.length;
  return { inner: p, left: p + l, right: p + r, full: p + l + r, leftonly: l, rightonly: r, pairs: p, leftOver: l, rightOver: r };
}

/** The join one decision at a time: each left row, then the right rows nobody claimed. */
export function joinSteps(ds, type) {
  const m = matchRows(ds);
  const left = ds.tables[ds.left], right = ds.tables[ds.right];
  const show = (v) => (v === null || v === undefined ? "NULL" : String(v));
  const keepPairs = !type.endsWith("only"), keepLeft = ["left", "full", "leftonly"].includes(type), keepRight = ["right", "full", "rightonly"].includes(type);
  const plural = (n, one) => n + " " + one + (n === 1 ? "" : "s");
  const steps = left.map((row, i) => {
    const hits = m.pairs.filter((p) => p[0] === i).map((p) => p[1]);
    const head = ds.leftKey + " " + show(row[ds.leftKey]) + " in " + ds.left;
    const emits = hits.length ? (keepPairs ? hits.map((j) => [i, j]) : []) : keepLeft ? [[i, null]] : [];
    const text = hits.length
      ? head + " matches " + plural(hits.length, "row") + " in " + ds.right + ", so it adds " + (keepPairs ? plural(hits.length, "result row") + "." : "nothing. This query only wants rows without a match.")
      : head + " has no match" + (keepLeft ? ". The row is kept and the " + ds.right + " columns are NULL." : ", so the row is dropped.");
    return { left: i, right: hits, emits, text };
  });
  for (const j of m.rightOver) {
    const v = right[j][ds.rightKey];
    steps.push({ left: null, right: [j], emits: keepRight ? [[null, j]] : [],
      text: ds.rightKey + " " + show(v) + " in " + ds.right + (v === null || v === undefined ? " can never match, because NULL is not equal to anything" : " matched nothing") + (keepRight ? ". The row is kept and the " + ds.left + " columns are NULL." : ", so the row is dropped.") });
  }
  return steps;
}

/** One quiz question: how many rows does this join return? pick(n) returns an integer from 0 to n - 1. */
export function quizRound(datasets, pick) {
  const ds = datasets[pick(datasets.length)];
  const join = JOINS[pick(JOINS.length)];
  const c = joinCounts(ds);
  const answer = c[join.id];
  const pool = [...new Set([c.inner, c.left, c.right, c.full, c.leftonly, c.rightonly, answer + 1, Math.max(0, answer - 1), answer + 2, answer + 3])].filter((n) => n !== answer);
  const options = [answer];
  while (options.length < 4) options.push(pool.splice(pick(pool.length), 1)[0]);
  options.sort((a, b) => a - b);
  const p = c.pairs + " matching pair" + (c.pairs === 1 ? "" : "s"), l = c.leftOver + " unmatched from " + ds.left, r = c.rightOver + " unmatched from " + ds.right;
  const why = { inner: p, left: p + " + " + l, right: p + " + " + r, full: p + " + " + l + " + " + r, leftonly: l, rightonly: r }[join.id] + " = " + answer;
  return { dataset: ds.id, type: join.id, options, answer, why };
}

// ---------- Your own data ----------
/** Accepts an array of objects (as JSON text or a value) and returns clean rows. */
export function importRows(input, label) {
  let v = input;
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { throw new SqlError(label + ": this is not valid JSON."); } }
  if (v && !Array.isArray(v) && typeof v === "object") { const lists = Object.values(v).filter(Array.isArray); if (lists.length === 1) v = lists[0]; }
  if (!Array.isArray(v) || !v.length) throw new SqlError(label + ": paste a JSON array with at least one object.");
  if (v.length > LIMITS.tableRows) throw new SqlError(label + ": the limit is " + LIMITS.tableRows + " rows.");
  const rows = v.map((row, i) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new SqlError(label + ": item " + (i + 1) + " is not an object.");
    return Object.fromEntries(Object.entries(row).map(([k, x]) => [k, x === null || x === undefined ? null : typeof x === "boolean" ? Number(x) : typeof x === "object" ? JSON.stringify(x) : x]));
  });
  const cols = columnsOf(rows);
  if (!cols.length) throw new SqlError(label + ": the objects have no fields.");
  return rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] === undefined ? null : r[c]])));
}

/** Best guess at the columns that link two tables. */
export function guessKeys(leftName, left, rightName, right) {
  const lc = columnsOf(left), rc = columnsOf(right);
  const single = (n) => n.toLowerCase().replace(/ies$/, "y").replace(/s$/, "");
  let best = { score: -1, leftKey: lc[0], rightKey: rc[0] };
  for (const a of lc) for (const b of rc) {
    const values = new Set(left.map((r) => r[a]).filter((v) => v !== null).map(String));
    const hits = right.filter((r) => r[b] !== null && values.has(String(r[b]))).length / right.length;
    const x = a.toLowerCase(), y = b.toLowerCase();
    const named = (x === "id" && y === single(leftName) + "_id") || (y === "id" && x === single(rightName) + "_id") ? 3 : x === y && x !== "id" ? 2 : 0;
    const score = named + hits;
    if (score > best.score) best = { score, leftKey: a, rightKey: b };
  }
  return { leftKey: best.leftKey, rightKey: best.rightKey };
}

export function toCsv(columns, rows) {
  const cell = (v) => { if (v === null) return ""; const s = String(v); const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe; };
  return [columns.map((c) => cell(c.name)), ...rows.map((r) => r.map(cell))].map((r) => r.join(",")).join("\r\n") + "\r\n";
}
