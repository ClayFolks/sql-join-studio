// Made by Farbod Yekta.
// SQL Join Studio web app: a professional SQLite workspace powered by sql.js (SQLite compiled to WebAssembly, bundled locally).

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const FREE_DATASET = "ecommerce";
const LS = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

let pro = null;
const isPro = () => Boolean(pro && pro.isUnlocked());
const needPro = (name) => (isPro() ? true : pro ? pro.requirePro(name) : false);

const state = {
  SQL: null, db: null, datasets: [], datasetId: FREE_DATASET, tabs: [], activeTab: null,
  customTables: {}, result: null, sort: null,
  history: LS.get("sjs.history", []), snippets: LS.get("sjs.snippets", []), workspaces: LS.get("sjs.workspaces", []),
  messages: [], dataTable: null, page: 0, view: "editor",
};

const uid = () => Math.random().toString(36).slice(2, 9);
const q = (id) => '"' + String(id).replace(/"/g, '""') + '"';
const lit = (v) => v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const fmtInt = (n) => Number(n).toLocaleString("en-US");

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "className") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

function message(text, kind = "ok") {
  const t = new Date();
  state.messages.unshift({ t: t.toLocaleTimeString("en-US", { hour12: false }), text, kind });
  state.messages = state.messages.slice(0, 200);
  $("#msgCount").textContent = state.messages.length ? String(state.messages.length) : "";
  $("#messages").replaceChildren(...state.messages.map((m) => el("li", { className: m.kind }, el("time", {}, m.t), m.text)));
}

// ---------------------------------------------------------------- engine
async function loadEngine() {
  const wasm = await fetch("vendor/sql-wasm.wasm").then((r) => { if (!r.ok) throw new Error("Could not load the SQLite engine (" + r.status + ")."); return r.arrayBuffer(); });
  state.SQL = await window.initSqlJs({ wasmBinary: wasm });
  let version = "";
  try { const probe = new state.SQL.Database(); version = probe.exec("SELECT sqlite_version()")[0].values[0][0]; probe.close(); } catch {}
  $("#stEngine").textContent = "SQLite " + version + " (WebAssembly)";
  $("#stEngine").classList.add("ready");
}

function inferType(rows, col) {
  const vals = rows.map((r) => r[col]).filter((v) => v !== null && v !== undefined && v !== "");
  if (vals.length && vals.every((v) => (typeof v === "number" && Number.isInteger(v)) || (typeof v === "string" && /^-?\d+$/.test(v)))) return "INTEGER";
  if (vals.length && vals.every((v) => typeof v === "number" || (typeof v === "string" && /^-?(\d+\.?\d*|\.\d+)$/.test(v)))) return "REAL";
  return "TEXT";
}

function tableStatements(name, rows, columns) {
  const cols = columns || [...rows.reduce((s, r) => { Object.keys(r).forEach((k) => s.add(k)); return s; }, new Set())];
  const types = Object.fromEntries(cols.map((c) => [c, inferType(rows, c)]));
  const out = ["CREATE TABLE " + q(name) + " (" + cols.map((c) => q(c) + " " + types[c]).join(", ") + ")"];
  for (const r of rows) {
    out.push("INSERT INTO " + q(name) + " (" + cols.map(q).join(", ") + ") VALUES (" + cols.map((c) => {
      let v = r[c];
      if (v === undefined) v = null;
      if (v === "" && types[c] !== "TEXT") v = null;
      if (v !== null && types[c] !== "TEXT" && typeof v === "string") v = Number(v);
      if (typeof v === "boolean") v = v ? 1 : 0;
      if (v !== null && typeof v === "object") v = JSON.stringify(v);
      return lit(v);
    }).join(", ") + ")");
  }
  return out;
}

const currentDataset = () => state.datasets.find((d) => d.id === state.datasetId) || state.datasets[0];

function buildDatabase() {
  if (state.db) state.db.close();
  const db = new state.SQL.Database();
  const ds = currentDataset();
  for (const [name, rows] of Object.entries(ds.tables)) for (const s of tableStatements(name, rows)) db.run(s);
  for (const t of state.customTables[ds.id] || []) {
    try { for (const s of t.sql) db.run(s); } catch (e) { message("Could not restore table " + t.name + ": " + e.message, "err"); }
  }
  state.db = db;
  $("#stDb").textContent = "Database: " + ds.name;
}

function splitStatements(sql) {
  const out = [];
  let cur = "", i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < sql.length) { if (sql[j] === c) { if (sql[j + 1] === c) { j += 2; continue; } break; } j++; }
      cur += sql.slice(i, j + 1); i = j + 1; continue;
    }
    if (sql.startsWith("--", i)) { const e = sql.indexOf("\n", i); const end = e < 0 ? sql.length : e; cur += sql.slice(i, end); i = end; continue; }
    if (sql.startsWith("/*", i)) { const e = sql.indexOf("*/", i + 2); const end = e < 0 ? sql.length : e + 2; cur += sql.slice(i, end); i = end; continue; }
    if (c === ";") { if (cur.trim()) out.push(cur.trim()); cur = ""; i++; continue; }
    cur += c; i++;
  }
  if (cur.replace(/--[^\n]*/g, "").trim()) out.push(cur.trim());
  return out;
}

function execAll(sql) {
  const db = state.db;
  const t0 = performance.now();
  const log = [];
  let last = null, count = 0;
  for (const text of splitStatements(sql)) {
    count++;
    const res = db.exec(text);
    const changed = db.getRowsModified();
    if (res.length) {
      const r = res[res.length - 1];
      last = { columns: r.columns, rows: r.values, sql: text };
      log.push({ text, rows: r.values.length, select: true });
    } else {
      const isQuery = /^\s*(select|with|values|pragma|explain)\b/i.test(text.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*/, ""));
      if (isQuery) { last = { columns: [], rows: [], sql: text }; log.push({ text, rows: 0, select: true }); }
      else log.push({ text, rows: changed, select: false });
    }
  }
  return { last, log, count, ms: performance.now() - t0 };
}

function query(sql) {
  const res = state.db.exec(sql);
  if (!res.length) return { columns: [], rows: [] };
  return { columns: res[res.length - 1].columns, rows: res[res.length - 1].values };
}
const scalar = (sql) => { const r = query(sql); return r.rows.length ? r.rows[0][0] : null; };

function schema() {
  const tables = query("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name").rows;
  return tables.map(([name, type]) => {
    const cols = query("PRAGMA table_info(" + q(name) + ")").rows.map((r) => ({ name: r[1], type: r[2] || "", notnull: !!r[3], pk: !!r[5] }));
    let count = 0;
    try { count = scalar("SELECT COUNT(*) FROM " + q(name)); } catch {}
    return { name, type, cols, count };
  });
}

// ---------------------------------------------------------------- grid rendering
function columnKinds(columns, rows) {
  return columns.map((_, i) => {
    let seen = 0, nums = 0;
    for (const r of rows.slice(0, 200)) { const v = r[i]; if (v === null || v === undefined) continue; seen++; if (typeof v === "number" || typeof v === "bigint") nums++; }
    return seen && nums === seen ? "num" : "text";
  });
}
function cellText(v) {
  if (v === null || v === undefined) return "NULL";
  if (v instanceof Uint8Array) return "BLOB (" + v.length + " bytes)";
  if (typeof v === "number" && !Number.isInteger(v)) return String(Math.round(v * 1e6) / 1e6);
  return String(v);
}
function renderGrid(container, columns, rows, opts = {}) {
  container.replaceChildren();
  if (!columns.length) { container.append(el("div", { className: "empty-state" }, opts.empty || "No result set.")); return; }
  const kinds = columnKinds(columns, rows);
  const table = el("table", { className: "grid" });
  const hr = el("tr", {}, el("th", { className: "rn", scope: "col" }, "#"));
  columns.forEach((c, i) => {
    const th = el("th", { scope: "col", title: c.name + (c.type ? " · " + c.type : "") }, c.name);
    if (c.type) th.append(el("span", { className: "ty" }, c.type));
    if (opts.sortable) {
      if (opts.sort && opts.sort.col === i) th.append(el("span", { className: "sort" }, opts.sort.dir > 0 ? "▲" : "▼"));
      th.addEventListener("click", () => opts.onSort(i));
    }
    hr.append(th);
  });
  const tbody = el("tbody");
  const offset = opts.offset || 0;
  rows.forEach((r, ri) => {
    const tr = el("tr", {}, el("td", { className: "rn" }, String(offset + ri + 1)));
    r.forEach((v, ci) => {
      const td = el("td", { className: (v === null || v === undefined ? "null " : "") + (kinds[ci] === "num" ? "num" : "") }, cellText(v));
      if (v !== null && v !== undefined) td.title = String(v);
      tr.append(td);
    });
    tbody.append(tr);
  });
  table.append(el("thead", {}, hr), tbody);
  container.append(table);
  if (!rows.length) container.append(el("div", { className: "empty-state" }, opts.empty || "The query returned no rows."));
}
function sortedRows(rows, sort) {
  if (!sort) return rows;
  const { col, dir } = sort;
  return [...rows].sort((a, b) => {
    const x = a[col], y = b[col];
    if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1;
    if (y === null || y === undefined) return -1;
    if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * dir;
  });
}
function renderResults() {
  const r = state.result;
  const grid = $("#resultGrid");
  if (!r) { grid.replaceChildren(el("div", { className: "empty-state" }, "Run a query to see results. Press Ctrl+Enter.")); $("#resultCount").textContent = ""; return; }
  if (!r.columns.length) { grid.replaceChildren(el("div", { className: "empty-state" }, r.note || "Statement executed.")); $("#resultCount").textContent = ""; return; }
  const cols = r.columns.map((name, i) => ({ name, type: r.types ? r.types[i] : "" }));
  renderGrid(grid, cols, sortedRows(r.rows, state.sort), {
    sortable: true, sort: state.sort,
    onSort: (i) => { state.sort = state.sort && state.sort.col === i ? (state.sort.dir > 0 ? { col: i, dir: -1 } : null) : { col: i, dir: 1 }; renderResults(); },
  });
  $("#resultCount").textContent = fmtInt(r.rows.length) + (r.rows.length === 1 ? " row" : " rows");
}

// ---------------------------------------------------------------- tabs & editor
const editor = () => $("#sql");
function activeTab() { return state.tabs.find((t) => t.id === state.activeTab); }
function syncTabFromEditor() { const t = activeTab(); if (t) t.sql = editor().value; }
function defaultSql(ds) { return (ds.queries && ds.queries[0] && ds.queries[0].sql) || "SELECT * FROM " + ds.left + " LIMIT 50;"; }

function renderTabs() {
  const strip = $("#tabstrip");
  strip.replaceChildren();
  state.tabs.forEach((t) => {
    const tab = el("div", { className: "tab", role: "tab", "aria-selected": String(t.id === state.activeTab), title: t.title, onclick: () => switchTab(t.id) }, el("span", { className: "title" }, t.title));
    tab.append(el("button", { type: "button", className: "x", "aria-label": "Close " + t.title, onclick: (e) => { e.stopPropagation(); closeTab(t.id); } }, "×"));
    strip.append(tab);
  });
  strip.append(el("button", { type: "button", className: "add", title: "New tab (Ctrl+Alt+T)", onclick: () => newTab() }, "+ New tab"));
}
function switchTab(id) {
  syncTabFromEditor();
  state.activeTab = id;
  editor().value = activeTab().sql;
  renderTabs(); updateGutter(); updateCursor(); persistSession();
  editor().focus();
}
function newTab(sql = "", title) {
  syncTabFromEditor();
  const t = { id: uid(), title: title || "Query " + (state.tabs.length + 1), sql };
  state.tabs.push(t);
  state.activeTab = t.id;
  editor().value = sql;
  renderTabs(); updateGutter(); persistSession();
  editor().focus();
}
function closeTab(id) {
  syncTabFromEditor();
  const i = state.tabs.findIndex((t) => t.id === id);
  state.tabs.splice(i, 1);
  if (!state.tabs.length) state.tabs.push({ id: uid(), title: "Query 1", sql: "" });
  if (state.activeTab === id) state.activeTab = state.tabs[Math.max(0, i - 1)].id;
  editor().value = activeTab().sql;
  renderTabs(); updateGutter(); persistSession();
}
function persistSession() {
  syncTabFromEditor();
  LS.set("sjs.session", { datasetId: state.datasetId, tabs: state.tabs, activeTab: state.activeTab });
}
function updateGutter() {
  const lines = editor().value.split("\n").length;
  let s = "";
  for (let i = 1; i <= lines; i++) s += i + "\n";
  $("#gutter").textContent = s;
  $("#gutter").scrollTop = editor().scrollTop;
}
function updateCursor() {
  const v = editor().value, p = editor().selectionStart;
  const before = v.slice(0, p);
  const line = before.split("\n").length;
  const col = p - before.lastIndexOf("\n");
  const selLen = Math.abs(editor().selectionEnd - editor().selectionStart);
  $("#stCursor").textContent = "Ln " + line + ", Col " + col + (selLen ? " (" + selLen + " selected)" : "");
}

// ---------------------------------------------------------------- formatter
const CLAUSE_BREAK = ["SELECT", "FROM", "WHERE", "GROUP BY", "HAVING", "ORDER BY", "LIMIT", "OFFSET", "UNION ALL", "UNION", "INTERSECT", "EXCEPT",
  "LEFT OUTER JOIN", "RIGHT OUTER JOIN", "FULL OUTER JOIN", "LEFT JOIN", "RIGHT JOIN", "FULL JOIN", "INNER JOIN", "CROSS JOIN", "JOIN", "VALUES", "SET", "RETURNING", "WITH"];
const KEYWORDS = new Set(("select distinct from where group by having order asc desc limit offset union all intersect except join inner left right full outer cross on using as and or not in is null like glob between exists case when then else end with recursive insert into values update set delete create table view index drop alter add column primary key foreign references default unique check if cast collate over partition rows range preceding following unbounded current row explain query plan analyze pragma").split(" "));
const FUNCS = new Set(["count", "sum", "avg", "min", "max", "round", "coalesce", "ifnull", "nullif", "upper", "lower", "length", "substr", "trim", "abs", "typeof", "strftime", "date", "julianday", "group_concat", "row_number", "rank", "dense_rank", "total", "replace", "instr", "printf", "lag", "lead"]);

function tokenizeSql(sql) {
  const toks = [];
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (sql.startsWith("--", i)) { const e = sql.indexOf("\n", i); const end = e < 0 ? sql.length : e; toks.push({ t: "comment", v: sql.slice(i, end) }); i = end; continue; }
    if (sql.startsWith("/*", i)) { const e = sql.indexOf("*/", i + 2); const end = e < 0 ? sql.length : e + 2; toks.push({ t: "comment", v: sql.slice(i, end) }); i = end; continue; }
    if (c === "'" || c === '"' || c === String.fromCharCode(96)) {
      let j = i + 1;
      while (j < sql.length) { if (sql[j] === c) { if (sql[j + 1] === c) { j += 2; continue; } break; } j++; }
      toks.push({ t: c === "'" ? "str" : "qid", v: sql.slice(i, j + 1) }); i = j + 1; continue;
    }
    if (c === "[") { const e = sql.indexOf("]", i); const end = e < 0 ? sql.length : e + 1; toks.push({ t: "qid", v: sql.slice(i, end) }); i = end; continue; }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(sql.slice(i));
    if (num && /[\d.]/.test(c)) { toks.push({ t: "num", v: num[0] }); i += num[0].length; continue; }
    const word = /^[A-Za-z_][A-Za-z0-9_$]*/.exec(sql.slice(i));
    if (word) { toks.push({ t: "word", v: word[0] }); i += word[0].length; continue; }
    const op = /^(<=|>=|<>|!=|==|\|\||->>|->)/.exec(sql.slice(i));
    if (op) { toks.push({ t: "op", v: op[0] }); i += op[0].length; continue; }
    toks.push({ t: "sym", v: c }); i++;
  }
  return toks;
}

function formatSql(sql) {
  const toks = tokenizeSql(sql);
  const merged = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i], b = toks[i + 1], c = toks[i + 2];
    if (a.t === "word") {
      const w3 = b && c && b.t === "word" && c.t === "word" ? (a.v + " " + b.v + " " + c.v).toUpperCase() : null;
      const w2 = b && b.t === "word" ? (a.v + " " + b.v).toUpperCase() : null;
      if (w3 && CLAUSE_BREAK.includes(w3)) { merged.push({ t: "word", v: w3 }); i += 2; continue; }
      if (w2 && (CLAUSE_BREAK.includes(w2) || ["INSERT INTO", "IS NOT", "NOT IN", "NOT LIKE", "NOT BETWEEN", "PARTITION BY"].includes(w2))) { merged.push({ t: "word", v: w2 }); i += 1; continue; }
    }
    merged.push(a);
  }
  const lines = [];
  let line = "", indent = 0, listIndent = false;
  const flush = () => { if (line.trim()) lines.push("  ".repeat(indent) + (listIndent ? "  " : "") + line.trim()); line = ""; };
  const parenStack = [];
  let prev = null;
  const append = (s, spaceBefore = true) => {
    if (spaceBefore && line && !/[\s(.]$/.test(line)) line += " ";
    line += s;
  };
  for (let i = 0; i < merged.length; i++) {
    const tk = merged[i];
    const up = tk.t === "word" ? tk.v.toUpperCase() : null;
    const next = merged[i + 1];
    if (tk.t === "comment") { append(tk.v); if (tk.v.startsWith("--")) flush(); prev = tk; continue; }
    if (up && CLAUSE_BREAK.includes(up)) {
      flush();
      listIndent = false;
      line = up;
      if (up === "SELECT") { flush(); listIndent = true; }
      prev = tk; continue;
    }
    if (up === "AND" || up === "OR") { flush(); append(up, false); prev = tk; continue; }
    if (tk.v === ",") {
      line += ",";
      const top = parenStack[parenStack.length - 1];
      if (!top || top === "sub") flush();
      prev = tk; continue;
    }
    if (tk.v === "(") {
      const sub = next && next.t === "word" && /^(SELECT|WITH)$/i.test(next.v);
      const callLike = prev && (prev.t === "word" || prev.t === "qid") && !(prev.t === "word" && KEYWORDS.has(prev.v.toLowerCase()) && !FUNCS.has(prev.v.toLowerCase()));
      append("(", !callLike);
      parenStack.push(sub ? "sub" : "paren");
      if (sub) { flush(); indent++; }
      prev = tk; continue;
    }
    if (tk.v === ")") {
      const kind = parenStack.pop();
      if (kind === "sub") { flush(); indent = Math.max(0, indent - 1); listIndent = false; }
      line += ")";
      prev = tk; continue;
    }
    if (tk.v === ";") { line = line.replace(/\s+$/, "") + ";"; flush(); listIndent = false; if (next) lines.push(""); prev = tk; continue; }
    if (tk.v === ".") { line += "."; prev = tk; continue; }
    if (tk.t === "op" || (tk.v.length === 1 && "=<>+-*/%".includes(tk.v))) {
      if (tk.v === "*" && (!prev || prev.v === "(" || prev.v === "." || prev.v === "," || (prev.t === "word" && /^(SELECT|DISTINCT|ALL)$/i.test(prev.v)))) { append("*", !(prev && (prev.v === "(" || prev.v === "."))); prev = tk; continue; }
      if ((tk.v === "-" || tk.v === "+") && (!prev || ["(", ",", "=", "<", ">"].includes(prev.v) || prev.t === "op" || (prev.t === "word" && KEYWORDS.has(prev.v.toLowerCase()) && prev.v.toUpperCase() !== "END"))) { append(tk.v); prev = { t: "unary", v: tk.v }; continue; }
      append(tk.v); line += " ";
      prev = tk; continue;
    }
    let text = tk.v;
    if (tk.t === "word") {
      const lw = tk.v.toLowerCase();
      if (FUNCS.has(lw) && next && next.v === "(") text = tk.v.toUpperCase();
      else if (KEYWORDS.has(lw)) text = tk.v.toUpperCase();
    }
    const noSpace = prev && (prev.v === "(" || prev.v === "." || prev.t === "unary");
    append(text, !noSpace);
    prev = tk;
  }
  flush();
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------------------------------------------------------------- running
function columnTypes(sql, columns) {
  try {
    const inner = sql.replace(/;\s*$/, "");
    if (!/^\s*(select|with|values)/i.test(inner)) return columns.map(() => "");
    const r = query("SELECT * FROM (" + inner + ") LIMIT 1");
    if (!r.rows.length) return columns.map(() => "");
    return columns.map((_, i) => { const v = r.rows[0][i]; return v === null || v === undefined ? "" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "real") : typeof v === "string" ? "text" : "blob"; });
  } catch { return columns.map(() => ""); }
}
function showError(msg) {
  const bar = $("#errorBar");
  bar.hidden = !msg;
  bar.textContent = msg || "";
}
function runSql(sql, { record = true } = {}) {
  sql = sql.trim();
  if (!sql) { showError("Write a SQL statement first."); return; }
  showError("");
  try {
    const res = execAll(sql);
    for (const l of res.log) message((l.select ? "Returned " + fmtInt(l.rows) + (l.rows === 1 ? " row" : " rows") : "OK, " + l.rows + (l.rows === 1 ? " row" : " rows") + " affected") + " · " + l.text.replace(/\s+/g, " ").slice(0, 140));
    if (res.last && res.last.columns.length) {
      state.result = { columns: res.last.columns, rows: res.last.rows, ms: res.ms, sql: res.last.sql, types: columnTypes(res.last.sql, res.last.columns) };
    } else {
      const affected = res.log.filter((l) => !l.select).map((l) => l.rows + " row(s) affected");
      state.result = { columns: [], rows: [], ms: res.ms, sql, note: res.count ? "Statement executed" + (affected.length ? ". " + affected.join(", ") : "") + "." : "Nothing to run." };
    }
    state.sort = null;
    renderResults();
    selectPanel("results");
    $("#stResult").textContent = (state.result.columns.length ? fmtInt(state.result.rows.length) + " rows · " : "") + res.ms.toFixed(1) + " ms";
    if (record) addHistory(sql, state.result.columns.length ? state.result.rows.length : null, res.ms, true);
    if (/\b(create|drop|alter|insert|update|delete|replace)\b/i.test(sql)) { captureCustomTables(); refreshSchema(); }
  } catch (e) {
    showError(e.message);
    message("Error: " + e.message, "err");
    $("#stResult").textContent = "Error";
    if (record) addHistory(sql, null, null, false);
  }
}
function captureCustomTables() {
  const ds = currentDataset();
  const base = new Set(Object.keys(ds.tables));
  const list = [];
  for (const t of schema()) {
    if (base.has(t.name)) continue;
    const ddl = scalar("SELECT sql FROM sqlite_master WHERE name = " + lit(t.name));
    const stmts = [ddl];
    if (t.type === "table") {
      const data = query("SELECT * FROM " + q(t.name));
      for (const r of data.rows) stmts.push("INSERT INTO " + q(t.name) + " (" + data.columns.map(q).join(", ") + ") VALUES (" + r.map(lit).join(", ") + ")");
    }
    list.push({ name: t.name, sql: stmts });
  }
  state.customTables[ds.id] = list;
  LS.set("sjs.customTables", state.customTables);
}

// ---------------------------------------------------------------- history / snippets / workspaces
function addHistory(sql, rows, ms, ok) {
  state.history.unshift({ sql, rows, ms, ok, at: Date.now(), dataset: state.datasetId });
  state.history = state.history.slice(0, 200);
  LS.set("sjs.history", state.history);
  renderHistory();
}
function renderHistory() {
  const box = $("#historyBody");
  box.replaceChildren();
  if (!state.history.length) { box.append(el("div", { className: "empty-state" }, "No queries yet.")); return; }
  const table = el("table", { className: "grid" });
  table.append(el("thead", {}, el("tr", {}, el("th", {}, "Time"), el("th", {}, "Status"), el("th", {}, "Rows"), el("th", {}, "Duration"), el("th", {}, "Statement"))));
  const tb = el("tbody");
  for (const h of state.history) {
    tb.append(el("tr", { className: "clickable", title: "Open in the editor", onclick: () => { editor().value = h.sql; syncTabFromEditor(); updateGutter(); selectPanel("results"); editor().focus(); } },
      el("td", {}, new Date(h.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })),
      el("td", {}, h.ok ? "OK" : "Error"),
      el("td", { className: "num" }, h.rows == null ? "" : fmtInt(h.rows)),
      el("td", { className: "num" }, h.ms == null ? "" : h.ms.toFixed(1) + " ms"),
      el("td", { className: "sql-cell" }, h.sql.replace(/\s+/g, " "))));
  }
  table.append(tb);
  box.append(table);
}
function renderSnippets() {
  const ul = $("#snippetList");
  ul.replaceChildren();
  if (!state.snippets.length) { ul.append(el("li", { className: "empty" }, "No saved snippets.")); return; }
  for (const s of state.snippets) {
    ul.append(el("li", {},
      el("button", { type: "button", className: "open", title: s.sql, onclick: () => { newTab(s.sql, s.name); setView("editor"); } }, s.name),
      el("button", { type: "button", className: "del", "aria-label": "Delete snippet " + s.name, onclick: () => { state.snippets = state.snippets.filter((x) => x !== s); LS.set("sjs.snippets", state.snippets); renderSnippets(); } }, "×")));
  }
}
function saveSnippet() {
  syncTabFromEditor();
  const sql = editor().value.trim();
  if (!sql) return;
  const name = prompt("Snippet name", activeTab().title);
  if (!name) return;
  state.snippets.unshift({ id: uid(), name: name.slice(0, 60), sql });
  LS.set("sjs.snippets", state.snippets);
  renderSnippets();
  message("Saved snippet " + name + ".");
}
function renderWorkspaces() {
  const ul = $("#wsList");
  ul.replaceChildren();
  if (!state.workspaces.length) { ul.append(el("li", { className: "empty" }, "No saved workspaces.")); return; }
  for (const w of state.workspaces) {
    ul.append(el("li", {},
      el("button", { type: "button", className: "open", title: "Open workspace " + w.name, onclick: () => openWorkspace(w) }, w.name),
      el("button", { type: "button", className: "del", "aria-label": "Delete workspace " + w.name, onclick: () => { state.workspaces = state.workspaces.filter((x) => x !== w); LS.set("sjs.workspaces", state.workspaces); renderWorkspaces(); } }, "×")));
  }
}
function saveWorkspace() {
  if (state.workspaces.length >= 1 && !needPro("Unlimited saved workspaces")) return;
  syncTabFromEditor();
  const name = prompt("Workspace name", currentDataset().name + " · " + new Date().toLocaleDateString("en-US"));
  if (!name) return;
  state.workspaces.unshift({ id: uid(), name: name.slice(0, 60), datasetId: state.datasetId, tabs: state.tabs.map((t) => ({ ...t })), activeTab: state.activeTab, custom: state.customTables[state.datasetId] || [] });
  LS.set("sjs.workspaces", state.workspaces);
  renderWorkspaces();
  message("Saved workspace " + name + ".");
}
function openWorkspace(w) {
  if (w.datasetId !== FREE_DATASET && !needPro("Switching datasets")) return;
  state.datasetId = w.datasetId;
  state.customTables[w.datasetId] = w.custom || [];
  LS.set("sjs.customTables", state.customTables);
  state.tabs = w.tabs.map((t) => ({ ...t, id: uid() }));
  if (!state.tabs.length) state.tabs = [{ id: uid(), title: "Query 1", sql: "" }];
  state.activeTab = state.tabs[0].id;
  $("#dataset").value = state.datasetId;
  buildDatabase();
  editor().value = activeTab().sql;
  renderTabs(); updateGutter(); refreshSchema(); fillExamples();
  message("Opened workspace " + w.name + ".");
}

// ---------------------------------------------------------------- schema explorer
let schemaCache = [];
const expanded = new Set();
function refreshSchema() {
  schemaCache = schema();
  renderTree();
  renderTableTabs();
  fillDiagTables();
  if (state.view === "data") renderDataView();
}
function renderTree() {
  const tree = $("#schemaTree");
  const f = $("#schemaFilter").value.trim().toLowerCase();
  tree.replaceChildren();
  const custom = new Set((state.customTables[state.datasetId] || []).map((t) => t.name));
  for (const t of schemaCache) {
    const colMatch = t.cols.filter((c) => c.name.toLowerCase().includes(f));
    if (f && !t.name.toLowerCase().includes(f) && !colMatch.length) continue;
    const open = expanded.has(t.name) || Boolean(f && colMatch.length);
    const row = el("button", { type: "button", className: "tbl-row", "aria-expanded": String(open), role: "treeitem", title: "Open " + t.name + " in the Data view" },
      el("span", { className: "caret" }, "▶"),
      el("span", { className: "tname" }, t.name),
      custom.has(t.name) ? el("span", { className: "custom-mark" }, t.type === "view" ? "view" : "custom") : null,
      el("span", { className: "tcount" }, fmtInt(t.count)));
    row.querySelector(".caret").addEventListener("click", (e) => { e.stopPropagation(); expanded.has(t.name) ? expanded.delete(t.name) : expanded.add(t.name); renderTree(); });
    row.addEventListener("click", () => { expanded.add(t.name); state.dataTable = t.name; state.page = 0; setView("data"); });
    tree.append(row);
    if (open) {
      const ul = el("ul", { role: "group" });
      for (const c of (f && !t.name.toLowerCase().includes(f) ? colMatch : t.cols)) {
        ul.append(el("li", {}, el("button", { type: "button", title: "Insert " + c.name + " into the editor", onclick: () => insertAtCursor(c.name) },
          el("span", { className: "cname" }, c.name), c.pk ? el("span", { className: "pk" }, "PK") : null, el("span", { className: "ctype" }, c.type || "any"))));
      }
      tree.append(ul);
    }
  }
}
function insertAtCursor(text) {
  setView("editor");
  const ta = editor();
  const s = ta.selectionStart, e = ta.selectionEnd;
  ta.value = ta.value.slice(0, s) + text + ta.value.slice(e);
  ta.selectionStart = ta.selectionEnd = s + text.length;
  syncTabFromEditor(); updateGutter(); ta.focus();
}

// ---------------------------------------------------------------- data view
function renderTableTabs() {
  const box = $("#tableTabs");
  box.replaceChildren();
  if (!schemaCache.some((t) => t.name === state.dataTable)) state.dataTable = schemaCache[0] ? schemaCache[0].name : null;
  for (const t of schemaCache) {
    box.append(el("button", { type: "button", role: "tab", "aria-selected": String(t.name === state.dataTable), onclick: () => { state.dataTable = t.name; state.page = 0; renderDataView(); } }, t.name));
  }
}
function renderDataView() {
  renderTableTabs();
  const t = schemaCache.find((x) => x.name === state.dataTable);
  if (!t) { $("#dataGrid").replaceChildren(el("div", { className: "empty-state" }, "No tables.")); return; }
  const size = Number($("#pageSize").value) || 100;
  const pages = Math.max(1, Math.ceil(t.count / size));
  state.page = Math.min(state.page, pages - 1);
  let res;
  try { res = query("SELECT * FROM " + q(t.name) + " LIMIT " + size + " OFFSET " + state.page * size); }
  catch (e) { $("#dataGrid").replaceChildren(el("div", { className: "empty-state" }, e.message)); return; }
  const types = Object.fromEntries(t.cols.map((c) => [c.name, c.type]));
  renderGrid($("#dataGrid"), res.columns.map((c) => ({ name: c, type: types[c] || "" })), res.rows, { offset: state.page * size });
  $("#dataTitle").textContent = t.name;
  $("#dataSub").textContent = fmtInt(t.count) + " rows · " + t.cols.length + " columns · " + currentDataset().name;
  $("#pageInfo").textContent = "Page " + (state.page + 1) + " of " + pages;
  $("#prevPage").disabled = state.page === 0;
  $("#nextPage").disabled = state.page >= pages - 1;
  const st = $("#structure");
  st.replaceChildren(el("h3", {}, "Columns"));
  const holder = el("div");
  st.append(holder);
  renderGrid(holder, [{ name: "column" }, { name: "type" }, { name: "not null" }, { name: "primary key" }], t.cols.map((c) => [c.name, c.type || "", c.notnull ? "yes" : "", c.pk ? "yes" : ""]));
  const ddl = scalar("SELECT sql FROM sqlite_master WHERE name = " + lit(t.name));
  const pre = el("pre", {}, (ddl || "") + ";");
  pre.style.cssText = "margin:0;padding:4px 14px 12px;font:12.5px/1.5 var(--mono);white-space:pre-wrap";
  st.append(el("h3", {}, "Definition"), pre);
}

// ---------------------------------------------------------------- diagnostics
function fillDiagTables() {
  const names = schemaCache.map((t) => t.name);
  const ds = currentDataset();
  for (const [id, pref] of [["#diagLeft", ds.left], ["#diagRight", ds.right]]) {
    const sel = $(id);
    const prev = sel.dataset.touched ? sel.value : "";
    sel.replaceChildren(...names.map((n) => el("option", { value: n }, n)));
    sel.value = names.includes(prev) ? prev : names.includes(pref) ? pref : names[0];
  }
  fillDiagKeys();
}
function fillDiagKeys() {
  const ds = currentDataset();
  for (const [tid, kid, prefTable, pref] of [["#diagLeft", "#diagLeftKey", ds.left, ds.leftKey], ["#diagRight", "#diagRightKey", ds.right, ds.rightKey]]) {
    const t = schemaCache.find((x) => x.name === $(tid).value);
    const sel = $(kid);
    const prev = sel.dataset.touched ? sel.value : "";
    const cols = t ? t.cols.map((c) => c.name) : [];
    sel.replaceChildren(...cols.map((c) => el("option", { value: c }, c)));
    if (cols.includes(prev)) sel.value = prev;
    else if ($(tid).value === prefTable && cols.includes(pref)) sel.value = pref;
    else { const guess = cols.find((c) => /_id$|^id$/i.test(c)); if (guess) sel.value = guess; }
  }
}
function dupInfo(table, key) {
  return query("SELECT " + q(key) + ", COUNT(*) AS n FROM " + q(table) + " WHERE " + q(key) + " IS NOT NULL GROUP BY " + q(key) + " HAVING COUNT(*) > 1 ORDER BY n DESC").rows;
}

function analyzeJoin() {
  const L = $("#diagLeft").value, R = $("#diagRight").value, lk = $("#diagLeftKey").value, rk = $("#diagRightKey").value, type = $("#diagType").value;
  const body = $("#diagBody");
  if (!L || !R || !lk || !rk) return;
  const t0 = performance.now();
  try {
    const lq = q(L), rq = q(R), lkc = "l." + q(lk), rkc = "r." + q(rk);
    const leftRows = scalar("SELECT COUNT(*) FROM " + lq);
    const rightRows = scalar("SELECT COUNT(*) FROM " + rq);
    const matchedPairs = scalar("SELECT COUNT(*) FROM " + lq + " l JOIN " + rq + " r ON " + lkc + " = " + rkc);
    const leftMatched = scalar("SELECT COUNT(*) FROM " + lq + " l WHERE " + lkc + " IS NOT NULL AND EXISTS (SELECT 1 FROM " + rq + " r WHERE " + rkc + " = " + lkc + ")");
    const rightMatched = scalar("SELECT COUNT(*) FROM " + rq + " r WHERE " + rkc + " IS NOT NULL AND EXISTS (SELECT 1 FROM " + lq + " l WHERE " + lkc + " = " + rkc + ")");
    const leftOnly = leftRows - leftMatched, rightOnly = rightRows - rightMatched;
    const leftNull = scalar("SELECT COUNT(*) FROM " + lq + " WHERE " + q(lk) + " IS NULL");
    const rightNull = scalar("SELECT COUNT(*) FROM " + rq + " WHERE " + q(rk) + " IS NULL");
    const joinKw = { inner: "INNER JOIN", left: "LEFT JOIN", right: "RIGHT JOIN", full: "FULL OUTER JOIN", cross: "CROSS JOIN" }[type];
    const joinSql = type === "cross" ? "SELECT *\nFROM " + L + "\nCROSS JOIN " + R + ";" : "SELECT *\nFROM " + L + "\n" + joinKw + " " + R + " ON " + L + "." + lk + " = " + R + "." + rk + ";";
    const outRows = scalar("SELECT COUNT(*) FROM (" + joinSql.replace(/;$/, "") + ")");
    const ms = performance.now() - t0;

    const lDup = dupInfo(L, lk), rDup = dupInfo(R, rk);
    const lDistinct = scalar("SELECT COUNT(DISTINCT " + q(lk) + ") FROM " + lq);
    const rDistinct = scalar("SELECT COUNT(DISTINCT " + q(rk) + ") FROM " + rq);
    const card = (lDup.length ? "N" : "1") + ":" + (rDup.length ? "N" : "1");
    const cardText = card === "1:1" ? "One-to-one" : card === "1:N" ? "One-to-many (left to right)" : card === "N:1" ? "Many-to-one (left to right)" : "Many-to-many";

    const lcols = schemaCache.find((t) => t.name === L).cols.map((c) => c.name);
    const rcols = schemaCache.find((t) => t.name === R).cols.map((c) => c.name);
    const sel = ["l.rowid", ...lcols.map((c) => "l." + q(c)), "r.rowid", ...rcols.map((c) => "r." + q(c))].join(", ");
    const head = [L + ".rowid", ...lcols.map((c) => L + "." + c), R + ".rowid", ...rcols.map((c) => R + "." + c)].map((name) => ({ name }));
    const matched = query("SELECT " + sel + " FROM " + lq + " l JOIN " + rq + " r ON " + lkc + " = " + rkc + " ORDER BY l.rowid, r.rowid LIMIT 500");
    const lOnly = query("SELECT l.rowid, " + lcols.map((c) => "l." + q(c)).join(", ") + " FROM " + lq + " l WHERE " + lkc + " IS NULL OR NOT EXISTS (SELECT 1 FROM " + rq + " r WHERE " + rkc + " = " + lkc + ") ORDER BY l.rowid LIMIT 500");
    const rOnly = query("SELECT r.rowid, " + rcols.map((c) => "r." + q(c)).join(", ") + " FROM " + rq + " r WHERE " + rkc + " IS NULL OR NOT EXISTS (SELECT 1 FROM " + lq + " l WHERE " + lkc + " = " + rkc + ") ORDER BY r.rowid LIMIT 500");
    const plan = query("EXPLAIN QUERY PLAN " + joinSql.replace(/;$/, ""));

    body.replaceChildren();
    const kpi = (k, v, s, warn) => el("div", { className: "kpi" + (warn ? " warn" : "") }, el("div", { className: "k" }, k), el("div", { className: "v" }, v), s ? el("div", { className: "s" }, s) : null);
    body.append(el("div", { className: "kpis" },
      kpi("Left rows", fmtInt(leftRows), L),
      kpi("Right rows", fmtInt(rightRows), R),
      kpi("Matched pairs", fmtInt(matchedPairs), fmtInt(leftMatched) + " left · " + fmtInt(rightMatched) + " right rows"),
      kpi("Left unmatched", fmtInt(leftOnly), leftNull ? fmtInt(leftNull) + " with NULL key" : "no match on the right", leftOnly > 0),
      kpi("Right unmatched", fmtInt(rightOnly), rightNull ? fmtInt(rightNull) + " with NULL key" : "no match on the left", rightOnly > 0),
      kpi(joinKw + " output", fmtInt(outRows), "rows · " + ms.toFixed(1) + " ms")));

    const total = matchedPairs + leftOnly + rightOnly || 1;
    body.append(el("div", { className: "card" },
      el("header", {}, el("h3", {}, "Row breakdown"), el("span", { className: "muted" }, "Cardinality " + card + " · " + cardText)),
      el("div", { className: "bar" },
        el("i", { className: "m", style: "width:" + (matchedPairs / total * 100) + "%" }),
        el("i", { className: "l", style: "width:" + (leftOnly / total * 100) + "%" }),
        el("i", { className: "r", style: "width:" + (rightOnly / total * 100) + "%" })),
      el("div", { className: "legend" },
        el("span", {}, el("i", { className: "m" }), "Matched pairs: " + fmtInt(matchedPairs)),
        el("span", {}, el("i", { className: "l" }), "Left-only rows: " + fmtInt(leftOnly)),
        el("span", {}, el("i", { className: "r" }), "Right-only rows: " + fmtInt(rightOnly)))));

    const findings = [];
    if (matchedPairs > leftMatched || matchedPairs > rightMatched) findings.push(["warn", "Fan-out: " + fmtInt(matchedPairs) + " matched pairs come from " + fmtInt(leftMatched) + " left rows and " + fmtInt(rightMatched) + " right rows. Duplicate keys multiply rows, so aggregates such as SUM over the join can double count."]);
    if (lDup.length) findings.push(["warn", L + "." + lk + " has " + fmtInt(lDup.length) + " duplicated key value" + (lDup.length === 1 ? "" : "s") + " (largest group: " + lDup[0][1] + " rows, key " + cellText(lDup[0][0]) + ")."]);
    if (rDup.length) findings.push(["warn", R + "." + rk + " has " + fmtInt(rDup.length) + " duplicated key value" + (rDup.length === 1 ? "" : "s") + " (largest group: " + rDup[0][1] + " rows, key " + cellText(rDup[0][0]) + ")."]);
    if (leftNull) findings.push(["warn", fmtInt(leftNull) + " row" + (leftNull === 1 ? "" : "s") + " in " + L + " " + (leftNull === 1 ? "has" : "have") + " NULL in " + lk + ". NULL never equals NULL, so these rows never match."]);
    if (rightNull) findings.push(["warn", fmtInt(rightNull) + " row" + (rightNull === 1 ? "" : "s") + " in " + R + " " + (rightNull === 1 ? "has" : "have") + " NULL in " + rk + ". NULL never equals NULL, so these rows never match."]);
    if (leftOnly - leftNull > 0) findings.push(["warn", fmtInt(leftOnly - leftNull) + " row" + (leftOnly - leftNull === 1 ? "" : "s") + " in " + L + " " + (leftOnly - leftNull === 1 ? "has" : "have") + " a " + lk + " value that does not exist in " + R + "." + rk + " (orphan keys)."]);
    if (rightOnly - rightNull > 0) findings.push(["warn", fmtInt(rightOnly - rightNull) + " row" + (rightOnly - rightNull === 1 ? "" : "s") + " in " + R + " " + (rightOnly - rightNull === 1 ? "has" : "have") + " no corresponding row in " + L + "."]);
    findings.push(["ok", "Distinct non-NULL keys: " + fmtInt(lDistinct) + " in " + L + "." + lk + ", " + fmtInt(rDistinct) + " in " + R + "." + rk + "."]);
    if (!findings.some((f) => f[0] === "warn")) findings.unshift(["ok", "No duplicate keys, NULL keys or orphan keys detected for this join."]);
    body.append(el("div", { className: "card" }, el("header", {}, el("h3", {}, "Findings")), el("ul", { className: "findings" }, findings.map(([k, t]) => el("li", { className: k }, t)))));

    const lineCard = (title, sub, cols, rows, sqlText) => {
      const c = el("div", { className: "card" }, el("header", {}, el("h3", {}, title), el("span", { className: "muted" }, sub)));
      const g = el("div", { className: "grid-wrap" });
      renderGrid(g, cols, rows, { empty: "None." });
      c.append(g);
      if (sqlText) c.querySelector("header").append(el("button", { type: "button", className: "small", onclick: () => { newTab(sqlText, title); setView("editor"); runSql(sqlText); } }, "Open as query"));
      return c;
    };
    body.append(lineCard("Matched rows", fmtInt(matchedPairs) + " pairs" + (matchedPairs > 500 ? " · first 500 shown" : ""), head, matched.rows));
    body.append(el("div", { className: "two-col" },
      lineCard("Left-only unmatched rows", L + " · " + fmtInt(leftOnly) + " rows", [L + ".rowid", ...lcols].map((name) => ({ name })), lOnly.rows,
        "SELECT l.*\nFROM " + L + " l\nLEFT JOIN " + R + " r ON l." + lk + " = r." + rk + "\nWHERE r." + rk + " IS NULL;"),
      lineCard("Right-only unmatched rows", R + " · " + fmtInt(rightOnly) + " rows", [R + ".rowid", ...rcols].map((name) => ({ name })), rOnly.rows,
        "SELECT r.*\nFROM " + L + " l\nRIGHT JOIN " + R + " r ON l." + lk + " = r." + rk + "\nWHERE l." + lk + " IS NULL;")));
    const planCard = el("div", { className: "card" }, el("header", {}, el("h3", {}, "Query plan")));
    const pg = el("div", { className: "grid-wrap" });
    renderGrid(pg, plan.columns.map((name) => ({ name })), plan.rows);
    planCard.append(pg);
    body.append(el("div", { className: "two-col" },
      el("div", { className: "card" }, el("header", {}, el("h3", {}, "Join SQL"), el("button", { type: "button", className: "small", onclick: () => { newTab(joinSql, joinKw); setView("editor"); runSql(joinSql); } }, "Run in editor")), el("pre", { className: "sql" }, joinSql)),
      planCard));
    message("Join diagnostics: " + L + " " + joinKw + " " + R + " returned " + fmtInt(outRows) + " rows in " + ms.toFixed(1) + " ms.");
  } catch (e) {
    body.replaceChildren(el("div", { className: "card" }, el("div", { className: "empty-state" }, e.message)));
  }
}

// ---------------------------------------------------------------- query plan
function explain() {
  const sql = selectedText() || editor().value;
  const stmt = sql.trim();
  if (!stmt) return;
  const box = $("#planBody");
  box.replaceChildren();
  selectPanel("plan");
  if (!needPro("Query plan analysis")) {
    box.append(el("div", { className: "empty-state" }, "Query plan analysis is included with Pro."));
    return;
  }
  try {
    const first = splitStatements(stmt)[0];
    const plan = query("EXPLAIN QUERY PLAN " + first);
    const wrap = el("div", { className: "plan" });
    wrap.append(el("h3", {}, "Statement"), el("pre", {}, first));
    wrap.append(el("h3", {}, "EXPLAIN QUERY PLAN"));
    const g = el("div", { className: "grid-wrap" });
    g.style.cssText = "border:1px solid var(--line);border-radius:5px;flex:none";
    renderGrid(g, plan.columns.map((name) => ({ name })), plan.rows);
    wrap.append(g);
    const notes = [];
    for (const r of plan.rows) {
      const d = String(r[3]);
      if (/^SCAN/.test(d) && !/USING/.test(d)) notes.push(d + ": full table scan. An index on the filter or join columns can avoid reading every row.");
      else if (/AUTOMATIC/.test(d)) notes.push(d + ": SQLite builds a temporary index for this lookup at run time.");
      else if (/USING (COVERING )?INDEX/.test(d)) notes.push(d + ": index lookup.");
      if (/TEMP B-TREE/.test(d)) notes.push(d + ": sorting or grouping uses a temporary B-tree.");
    }
    if (notes.length) wrap.append(el("h3", {}, "Observations"), el("ul", { className: "findings" }, notes.map((n) => el("li", {}, n))));
    box.append(wrap);
  } catch (e) {
    box.append(el("div", { className: "empty-state" }, e.message));
  }
}
function selectedText() {
  const ta = editor();
  return ta.selectionStart !== ta.selectionEnd ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : "";
}

// ---------------------------------------------------------------- export
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function csvCell(v) {
  if (v === null || v === undefined) return "";
  let s = v instanceof Uint8Array ? "[blob]" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function exportResult(kind) {
  const labels = { csv: "CSV export", json: "JSON export", md: "Markdown export", sql: "SQL INSERT export" };
  if (!needPro(labels[kind])) return;
  const r = state.result;
  if (!r || !r.columns.length) { message("Run a query that returns rows before exporting.", "err"); return; }
  const rows = sortedRows(r.rows, state.sort);
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === "csv") download("sql-join-studio-results-" + stamp + ".csv", "text/csv", [r.columns.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n") + "\r\n");
  if (kind === "json") download("sql-join-studio-results-" + stamp + ".json", "application/json", JSON.stringify(rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i] instanceof Uint8Array ? null : row[i]]))), null, 2));
  if (kind === "md") {
    const esc = (v) => cellText(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
    download("sql-join-studio-results-" + stamp + ".md", "text/markdown", ["| " + r.columns.join(" | ") + " |", "| " + r.columns.map(() => "---").join(" | ") + " |", ...rows.map((row) => "| " + row.map(esc).join(" | ") + " |")].join("\n") + "\n");
  }
  if (kind === "sql") {
    const name = "query_results";
    download("sql-join-studio-results-" + stamp + ".sql", "application/sql", ["CREATE TABLE " + name + " (" + r.columns.map(q).join(", ") + ");",
      ...rows.map((row) => "INSERT INTO " + name + " (" + r.columns.map(q).join(", ") + ") VALUES (" + row.map((v) => lit(v instanceof Uint8Array ? null : v)).join(", ") + ");")].join("\n") + "\n");
  }
  message("Exported " + fmtInt(rows.length) + " rows as " + kind.toUpperCase() + ".");
}

// ---------------------------------------------------------------- import
function parseCsv(text, delim) {
  const rows = [];
  let row = [], cell = "", i = 0, inQ = false;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  while (i < text.length) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i += 2; continue; } inQ = false; i++; continue; }
      cell += c; i++; continue;
    }
    if (c === '"') { inQ = true; i++; continue; }
    if (c === delim) { row.push(cell); cell = ""; i++; continue; }
    if (c === "\n" || c === "\r") { row.push(cell); rows.push(row); row = []; cell = ""; if (c === "\r" && text[i + 1] === "\n") i++; i++; continue; }
    cell += c; i++;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}
function coerce(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") return typeof v === "object" ? JSON.stringify(v) : v;
  const s = v.trim();
  if (s === "" || /^null$/i.test(s)) return null;
  if (/^-?\d+$/.test(s) && s.replace("-", "").length < 16) return Number(s);
  if (/^-?(\d+\.\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return Number(s);
  return v;
}
function safeName(s) {
  const n = String(s).replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^(\d)/, "_$1").replace(/^_+|_+$/g, "");
  return n || "imported_table";
}
let pendingImport = null;
async function handleFiles(files) {
  if (!needPro("CSV and JSON import")) return;
  for (const file of files) {
    const text = await file.text();
    try {
      let rows, columns;
      if (/\.json$/i.test(file.name) || /^\s*[\[{]/.test(text)) {
        let data = JSON.parse(text);
        if (!Array.isArray(data)) {
          const key = Object.keys(data).find((k) => Array.isArray(data[k]));
          data = key ? data[key] : [data];
        }
        if (data.length && !data.every((r) => r && typeof r === "object" && !Array.isArray(r))) {
          if (data.every(Array.isArray)) { columns = data[0].map((_, i) => "col_" + (i + 1)); rows = data.map((a) => Object.fromEntries(a.map((v, i) => [columns[i], coerce(v)]))); }
          else { columns = ["value"]; rows = data.map((v) => ({ value: coerce(v) })); }
        } else {
          columns = [...data.reduce((s, r) => { Object.keys(r).forEach((k) => s.add(k)); return s; }, new Set())];
          rows = data.map((r) => Object.fromEntries(columns.map((c) => [c, coerce(r[c])])));
        }
      } else {
        const firstLine = text.split(/\r?\n/)[0] || "";
        const delim = /\.tsv$/i.test(file.name) || (firstLine.includes("\t") && !firstLine.includes(",")) ? "\t" : firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
        const grid = parseCsv(text, delim);
        if (!grid.length) throw new Error("The file is empty.");
        const seen = new Map();
        columns = grid[0].map((h, i) => safeName(h.trim() || "col_" + (i + 1))).map((c) => { const n = seen.get(c) || 0; seen.set(c, n + 1); return n ? c + "_" + (n + 1) : c; });
        rows = grid.slice(1).map((r) => Object.fromEntries(columns.map((c, i) => [c, coerce(r[i])])));
      }
      pendingImport = { name: safeName(file.name), columns, rows, file: file.name };
      $("#impName").value = pendingImport.name;
      $("#importInfo").textContent = file.name + " · " + fmtInt(rows.length) + " rows · " + columns.length + " columns. Preview of the first rows:";
      renderGrid($("#impPreview"), columns.map((name) => ({ name })), rows.slice(0, 8).map((r) => columns.map((c) => r[c] === undefined ? null : r[c])));
      $("#importDialog").showModal();
      break;
    } catch (e) {
      message("Import failed for " + file.name + ": " + e.message, "err");
    }
  }
}
function finishImport() {
  if (!pendingImport) return;
  const name = $("#impName").value.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) { message("Table names must start with a letter and use only letters, digits and underscores.", "err"); return; }
  try {
    if ($("#impReplace").checked) state.db.run("DROP TABLE IF EXISTS " + q(name));
    for (const s of tableStatements(name, pendingImport.rows, pendingImport.columns)) state.db.run(s);
    captureCustomTables();
    refreshSchema();
    message("Imported " + fmtInt(pendingImport.rows.length) + " rows into " + name + ".");
    state.dataTable = name; state.page = 0;
    setView("data");
  } catch (e) { message("Import failed: " + e.message, "err"); }
  pendingImport = null;
}

// ---------------------------------------------------------------- table builder
function addColRow(name = "", type = "TEXT") {
  const sel = el("select", { className: "col-type", "aria-label": "Column type" }, ...["INTEGER", "REAL", "TEXT", "NUMERIC", "BLOB"].map((t) => el("option", { value: t }, t)));
  sel.value = type;
  const row = el("div", { className: "col-row" }, el("input", { type: "text", className: "col-name", value: name, placeholder: "column_name", "aria-label": "Column name" }), sel,
    el("button", { type: "button", "aria-label": "Remove column", onclick: (e) => e.currentTarget.parentElement.remove() }, "×"));
  $("#ntCols").append(row);
}
function createTable() {
  const name = $("#ntName").value.trim();
  const cols = $$("#ntCols .col-row").map((r) => ({ name: $(".col-name", r).value.trim(), type: $(".col-type", r).value })).filter((c) => c.name);
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || !cols.length) { message("Give the table a valid name and at least one column.", "err"); return; }
  if (cols.some((c) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(c.name))) { message("Column names must start with a letter and use only letters, digits and underscores.", "err"); return; }
  try {
    state.db.run("CREATE TABLE " + q(name) + " (" + cols.map((c) => q(c.name) + " " + c.type).join(", ") + ")");
    captureCustomTables();
    refreshSchema();
    message("Created table " + name + " with " + cols.length + " columns.");
    newTab("INSERT INTO " + name + " (" + cols.map((c) => c.name).join(", ") + ")\nVALUES (" + cols.map(() => "NULL").join(", ") + ");\n\nSELECT * FROM " + name + ";", name);
    setView("editor");
  } catch (e) { message("Could not create table: " + e.message, "err"); }
}

// ---------------------------------------------------------------- views, panels, theme
function setView(v) {
  if (v === "diagnostics" && !needPro("Join diagnostics and row lineage")) return;
  state.view = v;
  for (const b of $$(".views [data-view]")) b.setAttribute("aria-selected", String(b.dataset.view === v));
  for (const s of $$(".view")) s.hidden = s.id !== "view-" + v;
  if (v === "data") renderDataView();
  if (v === "diagnostics" && !$("#diagBody").children.length) analyzeJoin();
}
function selectPanel(p) {
  for (const b of $$(".result-tabs [data-panel]")) b.setAttribute("aria-selected", String(b.dataset.panel === p));
  for (const s of ["results", "messages", "plan", "history"]) $("#panel-" + s).hidden = s !== p;
  if (p === "history") renderHistory();
}
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  LS.set("sjs.theme", t);
  $("#themeBtn").textContent = t === "dark" ? "Light" : "Dark";
  $("#themeBtn").title = t === "dark" ? "Switch to light theme" : "Switch to dark theme";
  $("meta[name='theme-color']").content = t === "dark" ? "#0f141b" : "#ffffff";
}
function fillDatasets() {
  const sel = $("#dataset");
  sel.replaceChildren(...state.datasets.map((d) => el("option", { value: d.id }, d.name + (!isPro() && d.id !== FREE_DATASET ? " (Pro)" : ""))));
  sel.value = state.datasetId;
}
function fillExamples() {
  const sel = $("#examples");
  sel.replaceChildren(el("option", { value: "" }, "Choose an example"), ...(currentDataset().queries || []).map((x, i) => el("option", { value: String(i) }, x.label)));
}
function applyGate() {
  const locked = !isPro();
  $$("[data-pro-tag]").forEach((t) => { t.hidden = !locked; });
  fillDatasets();
}
function switchDataset(id) {
  if (id !== FREE_DATASET && !needPro("Switching datasets")) { $("#dataset").value = state.datasetId; return; }
  state.datasetId = id;
  buildDatabase();
  $("#diagBody").replaceChildren();
  $("#diagLeft").dataset.touched = ""; $("#diagRight").dataset.touched = "";
  $("#diagLeftKey").dataset.touched = ""; $("#diagRightKey").dataset.touched = "";
  refreshSchema();
  fillExamples();
  persistSession();
  message("Loaded database: " + currentDataset().name + ".");
}

// ---------------------------------------------------------------- init
async function init() {
  applyTheme(LS.get("sjs.theme", "dark"));
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const c = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({ app: c.slug, buyAllUrl: c.buyAllUrl, mount: "#pro-slot" });
    pro.onChange(() => {
      if (!isPro() && state.datasetId !== FREE_DATASET && state.SQL) { state.datasetId = FREE_DATASET; buildDatabase(); refreshSchema(); fillExamples(); }
      applyGate();
    });
  }
  applyGate();

  try {
    const data = await fetch("data/datasets.json").then((r) => r.json());
    state.datasets = data.datasets;
  } catch (e) { showError("Could not load the sample datasets: " + e.message); return; }
  try { await loadEngine(); } catch (e) { $("#stEngine").textContent = "SQLite: failed to load"; showError(e.message); return; }

  state.customTables = LS.get("sjs.customTables", {});
  const session = LS.get("sjs.session", null);
  if (session && state.datasets.some((d) => d.id === session.datasetId) && (session.datasetId === FREE_DATASET || isPro())) state.datasetId = session.datasetId;
  if (session && Array.isArray(session.tabs) && session.tabs.length) {
    state.tabs = session.tabs; state.activeTab = session.tabs.some((t) => t.id === session.activeTab) ? session.activeTab : session.tabs[0].id;
  } else {
    state.tabs = [{ id: uid(), title: "Revenue by category", sql: defaultSql(currentDataset()) }];
    state.activeTab = state.tabs[0].id;
  }
  buildDatabase();
  fillDatasets(); fillExamples();
  editor().value = activeTab().sql;
  renderTabs(); updateGutter(); updateCursor();
  refreshSchema(); renderHistory(); renderSnippets(); renderWorkspaces();
  message("SQLite engine ready. Loaded " + currentDataset().name + ".");
  runSql(editor().value, { record: false });

  $("#themeBtn").onclick = () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  $("#sidebarBtn").onclick = () => $("#sidebar").classList.toggle("open");
  $("#dataset").onchange = (e) => switchDataset(e.target.value);
  $$(".views [data-view]").forEach((b) => { b.onclick = () => setView(b.dataset.view); });
  $$(".result-tabs [data-panel]").forEach((b) => { b.onclick = () => selectPanel(b.dataset.panel); });
  $$("[data-export]").forEach((b) => { b.onclick = () => exportResult(b.dataset.export); });

  $("#runBtn").onclick = () => runSql(editor().value);
  $("#runSelBtn").onclick = () => runSql(selectedText() || editor().value);
  $("#explainBtn").onclick = explain;
  $("#formatBtn").onclick = () => { const t = editor(); t.value = formatSql(t.value); syncTabFromEditor(); updateGutter(); persistSession(); };
  $("#examples").onchange = (e) => {
    const x = currentDataset().queries[Number(e.target.value)];
    if (x && e.target.value !== "") { newTab(x.sql, x.label.length > 30 ? x.label.slice(0, 29) + "…" : x.label); runSql(x.sql); }
    e.target.value = "";
  };
  const ta = editor();
  ta.addEventListener("input", () => { updateGutter(); syncTabFromEditor(); persistSession(); });
  ta.addEventListener("scroll", () => { $("#gutter").scrollTop = ta.scrollTop; });
  for (const ev of ["keyup", "click", "select"]) ta.addEventListener(ev, updateCursor);
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd;
      ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(en);
      ta.selectionStart = ta.selectionEnd = s + 2;
      updateGutter();
    }
  });
  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    if (e.key === "Enter") { e.preventDefault(); if (state.view !== "editor") setView("editor"); runSql(selectedText() || editor().value); }
    else if (e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); $("#formatBtn").click(); }
    else if (e.shiftKey && e.key.toLowerCase() === "e") { e.preventDefault(); explain(); }
    else if (e.altKey && e.key.toLowerCase() === "t") { e.preventDefault(); newTab(); }
    else if (!e.shiftKey && e.key.toLowerCase() === "s") { e.preventDefault(); saveSnippet(); }
  });

  $("#schemaFilter").addEventListener("input", renderTree);
  $("#saveSnippetBtn").onclick = saveSnippet;
  $("#saveWsBtn").onclick = saveWorkspace;
  $("#clearHistory").onclick = () => { state.history = []; LS.set("sjs.history", []); renderHistory(); };
  $("#pageSize").onchange = () => { state.page = 0; renderDataView(); };
  $("#prevPage").onclick = () => { state.page--; renderDataView(); };
  $("#nextPage").onclick = () => { state.page++; renderDataView(); };
  $("#queryTableBtn").onclick = () => { if (state.dataTable) { const s = "SELECT *\nFROM " + state.dataTable + "\nLIMIT 100;"; newTab(s, state.dataTable); setView("editor"); runSql(s); } };

  $("#newTableBtn").onclick = () => { $("#ntCols").replaceChildren(); $("#ntName").value = ""; addColRow("id", "INTEGER"); addColRow("", "TEXT"); $("#tableDialog").showModal(); };
  $("#ntAddCol").onclick = () => addColRow();
  $("#ntCancel").onclick = () => $("#tableDialog").close();
  $("#tableForm").addEventListener("submit", (e) => { e.preventDefault(); $("#tableDialog").close(); createTable(); });

  $("#importBtn").onclick = () => { if (!needPro("CSV and JSON import")) return; $("#importFile").click(); };
  $("#importFile").onchange = (e) => { handleFiles([...e.target.files]); e.target.value = ""; };
  $("#impCancel").onclick = () => { pendingImport = null; $("#importDialog").close(); };
  $("#importForm").addEventListener("submit", (e) => { e.preventDefault(); $("#importDialog").close(); finishImport(); });
  document.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) e.preventDefault(); });
  document.addEventListener("drop", (e) => { if (e.dataTransfer.files.length) { e.preventDefault(); handleFiles([...e.dataTransfer.files]); } });

  for (const id of ["#diagLeft", "#diagRight", "#diagLeftKey", "#diagRightKey"]) $(id).addEventListener("change", (e) => { e.target.dataset.touched = "1"; });
  $("#diagLeft").addEventListener("change", () => { $("#diagLeftKey").dataset.touched = ""; fillDiagKeys(); });
  $("#diagRight").addEventListener("change", () => { $("#diagRightKey").dataset.touched = ""; fillDiagKeys(); });
  $("#diagForm").addEventListener("submit", (e) => { e.preventDefault(); if (!needPro("Join diagnostics and row lineage")) return; analyzeJoin(); });

  const split = $("#splitter");
  split.addEventListener("pointerdown", (e) => {
    const view = $("#view-editor");
    const startY = e.clientY;
    const startH = $(".editor-pane").getBoundingClientRect().height;
    const total = view.getBoundingClientRect().height;
    split.setPointerCapture(e.pointerId);
    const move = (ev) => { const h = Math.min(total - 120, Math.max(120, startH + ev.clientY - startY)); view.style.gridTemplateRows = h + "px 5px minmax(0, 1fr)"; };
    const up = () => { split.removeEventListener("pointermove", move); split.removeEventListener("pointerup", up); };
    split.addEventListener("pointermove", move);
    split.addEventListener("pointerup", up);
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  window.SJS = { state, runSql, formatSql, analyzeJoin, query };
}

init();
