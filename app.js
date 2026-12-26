// Made by Farbod Yekta.
import { run, JOINS, joinSql, matchRows, joinSteps, quizRound, importRows, guessKeys, toCsv } from "./core.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); n.append(...kids); return n; };
const svg = (tag, attrs) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
const pickInt = (n) => Math.floor(Math.random() * n);
const KEY = "sql-join-studio";
const store = {
  read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
  write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage is optional */ } },
};

let datasets = [], ds = null, type = "left", custom = false, res = null, pair = 0, step = null, steps = [];
let quiz = null, score = { right: 0, total: 0 };

// ---------- ClayFolks Pro gate ----------
// Free: INNER and LEFT joins, the café dataset, the row diagram and the result table. Everything else is Pro.
const FREE_JOINS = ["inner", "left"], FREE_DATASET = "cafe";
let pro = null;
const isPro = () => Boolean(pro && pro.isUnlocked());
const needPro = (name) => (isPro() ? true : pro ? pro.requirePro(name) : false);
function applyGate() {
  const G = window.ClayFolksGate, locked = !isPro();
  if (locked && ds && (ds.id !== FREE_DATASET || !FREE_JOINS.includes(type) || custom || step !== null)) {
    ds = datasets.find((d) => d.id === FREE_DATASET);
    if (!FREE_JOINS.includes(type)) type = "left";
    custom = false; step = null;
    $("sql").value = joinSql(ds, type);
    execute();
  }
  if (!G) return;
  document.querySelectorAll("#joins button").forEach((b) => G.markTab(b, locked && !FREE_JOINS.includes(b.dataset.type)));
  for (const id of ["stepBtn", "csv", "json"]) G.markTab($(id), locked);
  $("sql").readOnly = locked;
  G.markTab($("sqlState"), locked);
  const gates = [[$("quiz"), "Join Quiz", "Read two tables, predict the row count and see the arithmetic behind it."], [$("own"), "Join Your Own JSON", "Paste two API responses and explore how they match."]];
  for (const [node, title, text] of gates) { if (locked) G.overlay(node, title, text); else G.removeOverlay(node); for (const c of node.children) if (!c.classList.contains("cf-lock-overlay")) c.inert = locked; }
  fillDatasets(); renderExamples(); renderSqlState();
}

// ---------- Running ----------
function execute() {
  try {
    res = run($("sql").value, ds.tables);
    pair = Math.min(pair, Math.max(0, res.sources.length - 2));
    $("error").hidden = true;
  } catch (err) {
    if (err.name !== "SqlError") throw err;
    $("error").textContent = err.message + (err.pos === null ? "" : " (line " + $("sql").value.slice(0, err.pos).split("\n").length + ")");
    $("error").hidden = false;
    return false;
  }
  steps = custom ? [] : joinSteps(ds, type);
  render();
  return true;
}
function choose(next) {
  if (!FREE_JOINS.includes(next) && !needPro(JOINS.find((j) => j.id === next).label + " join")) return;
  type = next; custom = false; step = null; pair = 0;
  $("sql").value = joinSql(ds, type);
  execute(); save();
}
function setDataset(d) {
  ds = d; custom = false; step = null; pair = 0;
  $("sql").value = joinSql(ds, type);
  fillDatasets(); renderExamples(); execute(); save();
}
const save = () => store.write({ dataset: ds.own ? FREE_DATASET : ds.id, type });

// ---------- Rendering ----------
function fillDatasets() {
  $("dataset").replaceChildren(...datasets.map((d) => el("option", { value: d.id, textContent: d.name + (!isPro() && d.id !== FREE_DATASET ? " (Pro)" : "") })));
  if (ds) $("dataset").value = ds.id;
}
function venn(id) {
  const s = svg("svg", { viewBox: "0 0 64 38" });
  const L = "M25 19m-16 0a16 16 0 1 0 32 0a16 16 0 1 0-32 0", R = "M39 19m-16 0a16 16 0 1 0 32 0a16 16 0 1 0-32 0", B = "M32 4.6a16 16 0 0 1 0 28.8a16 16 0 0 1 0-28.8z";
  if (["left", "full", "leftonly"].includes(id)) s.append(svg("path", { d: L, class: "v-l" }));
  if (["right", "full", "rightonly"].includes(id)) s.append(svg("path", { d: R, class: "v-r" }));
  const lens = svg("path", { d: B, class: "v-b" });
  if (id.endsWith("only")) lens.setAttribute("style", "fill:var(--lens,#fff)");
  s.append(lens, svg("path", { d: L, class: "v-out" }), svg("path", { d: R, class: "v-out" }));
  return s;
}
function renderJoins() {
  $("joins").replaceChildren(...JOINS.map((j) => { const b = el("button", { type: "button", title: "Keeps " + j.keeps }, venn(j.id), j.label); b.dataset.type = j.id; b.onclick = () => choose(j.id); return b; }));
}
const cell = (v, extra) => el("td", { className: (extra || "") + (v === null ? " null" : ""), textContent: v === null ? "NULL" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : v });

// Which rows of source s the current rows use, and whether they found a partner in the other shown source.
function view() {
  const a = pair, b = pair + 1;
  const rows = step === null ? res.joined : steps.slice(0, step + 1).flatMap((s) => s.emits);
  const links = new Map(), use = [new Map(), new Map()];
  rows.forEach((j) => {
    const x = j[a], y = res.sources.length > 1 ? j[b] : null;
    if (x != null && y != null) links.set(x + ":" + y, [x, y]);
    if (x != null) use[0].set(x, use[0].get(x) || y != null);
    if (y != null) use[1].set(y, use[1].get(y) || x != null);
  });
  return { links: [...links.values()], use };
}
function sideTable(source, side, v, keyCol) {
  const rows = ds.tables[source.table];
  const narrow = matchMedia("(max-width: 560px)").matches;
  let cols = Object.keys(rows[0]).filter((c) => c !== keyCol);
  if (narrow) cols = cols.filter((c) => typeof rows[0][c] === "string").concat(cols.filter((c) => typeof rows[0][c] !== "string")).slice(0, 1);
  else cols = cols.slice(0, 3);
  cols = side === 0 ? [...cols, keyCol] : [keyCol, ...cols];
  const cur = step === null ? null : steps[step];
  const seen = step === null ? null : new Set(steps.slice(0, step + 1).flatMap((s) => (side === 0 ? (s.left === null ? [] : [s.left]) : s.right)));
  const body = rows.map((row, i) => {
    const tr = el("tr", {}, ...cols.map((c) => cell(row[c] === undefined ? null : row[c], c === keyCol ? "is-key" : "")));
    tr.dataset.i = i;
    if (seen && !seen.has(i)) tr.className = "wait";
    else if (!v.use[side].has(i)) tr.className = "drop";
    else if (!v.use[side].get(i)) tr.className = "pad";
    if (cur && (side === 0 ? cur.left === i : cur.right.includes(i))) tr.classList.add("hot");
    tr.onmouseenter = () => heat(res.joined.map((j, n) => (j[pair + side] === i ? n : -1)).filter((n) => n >= 0));
    tr.onmouseleave = () => heat(null);
    return tr;
  });
  const name = source.table + (source.alias !== source.table ? " (" + source.alias + ")" : "");
  return el("table", {}, el("caption", { textContent: name }), el("thead", {}, el("tr", {}, ...cols.map((c) => el("th", { scope: "col", textContent: c, className: c === keyCol ? "is-key" : "" })))), el("tbody", {}, ...body));
}
// The column of each shown table that the join uses, so links can run key to key.
function keyColumns() {
  const [s, t] = [res.sources[pair], res.sources[pair + 1]];
  const first = (x) => Object.keys(ds.tables[x.table][0])[0];
  if (!t) return [first(s), null];
  if (s.table === ds.left && t.table === ds.right) return [ds.leftKey, ds.rightKey];
  if (s.table === ds.right && t.table === ds.left) return [ds.rightKey, ds.leftKey];
  const g = guessKeys(s.table, ds.tables[s.table], t.table, ds.tables[t.table]);
  return [g.leftKey, g.rightKey];
}
let shown = null;
function renderDiagram() {
  const v = view(), [k0, k1] = keyColumns();
  $("leftTable").replaceChildren(sideTable(res.sources[pair], 0, v, k0));
  $("rightTable").replaceChildren(...(k1 === null ? [] : [sideTable(res.sources[pair + 1], 1, v, k1)]));
  $("pairPick").hidden = res.sources.length < 3;
  $("pair").replaceChildren(...res.sources.slice(1).map((s, i) => el("option", { value: i, textContent: res.sources[i].alias + " and " + s.alias })));
  $("pair").value = pair;
  shown = v; drawLinks();
}
function drawLinks() {
  const box = $("diagram").getBoundingClientRect(), g = $("links");
  g.replaceChildren();
  const row = (id, i) => $(id).querySelector('tr[data-i="' + i + '"]').getBoundingClientRect();
  const lx = $("leftTable").getBoundingClientRect().right - box.left, rx = $("rightTable").getBoundingClientRect().left - box.left;
  const mid = (r) => r.top + r.height / 2 - box.top, bend = (rx - lx) / 2;
  for (const [a, b] of shown.links) {
    const y1 = mid(row("leftTable", a)), y2 = mid(row("rightTable", b));
    const p = svg("path", { class: "link", d: "M" + lx + " " + y1 + "C" + (lx + bend) + " " + y1 + " " + (rx - bend) + " " + y2 + " " + rx + " " + y2 });
    p.dataset.a = a; p.dataset.b = b; g.append(p);
  }
  if (res.sources.length < 2) return;
  const len = Math.min(26, (rx - lx) * .3);
  shown.use.forEach((m, side) => m.forEach((matched, i) => {
    if (matched) return;
    const y = mid(row(side ? "rightTable" : "leftTable", i)), x = side ? rx : lx, d = side ? -1 : 1;
    const p = svg("path", { class: "link stub", d: "M" + x + " " + y + "h" + d * len });
    p.dataset[side ? "b" : "a"] = i;
    g.append(p);
    if (rx - lx > 90) { const t = svg("text", { class: "stub-text", x: x + d * (len + 5), y: y + 4, "text-anchor": side ? "end" : "start" }); t.textContent = "NULL"; g.append(t); }
  }));
}
// Highlight the source rows and links behind a set of joined rows.
function heat(list) {
  if (step !== null) return;
  document.querySelectorAll(".hot").forEach((n) => n.classList.remove("hot"));
  $("links").classList.toggle("dim", Boolean(list && list.length));
  if (!list || !list.length) return;
  const on = new Set(list);
  for (const n of list) {
    const j = res.joined[n], a = j[pair], b = res.sources.length > 1 ? j[pair + 1] : null;
    if (a != null) $("leftTable").querySelector('tr[data-i="' + a + '"]').classList.add("hot");
    if (b != null) $("rightTable").querySelector('tr[data-i="' + b + '"]').classList.add("hot");
    $("links").querySelectorAll(".link").forEach((p) => { if (p.dataset.a === (a == null ? undefined : String(a)) && p.dataset.b === (b == null ? undefined : String(b))) p.classList.add("hot"); });
  }
  $("result").querySelectorAll("tbody tr").forEach((tr) => { if (res.from[tr.dataset.n].some((x) => on.has(x))) tr.classList.add("hot"); });
}
const MAX_ROWS = 300;
function renderResult() {
  const done = step === null ? null : steps.slice(0, step + 1).reduce((n, s) => n + s.emits.length, 0);
  const rows = done === null ? res.rows : res.rows.slice(0, done);
  $("count").textContent = done === null ? plural(res.rows.length, "row") : done + " of " + plural(res.rows.length, "row");
  if (!rows.length) { $("result").replaceChildren(el("p", { className: "empty", textContent: done === null ? "No rows matched this query." : "No result rows yet." })); return; }
  const seam = res.columns.map((c) => (c.source === null ? "" : "s" + c.source));
  const body = rows.slice(0, MAX_ROWS).map((r, n) => {
    const tr = el("tr", { tabIndex: 0 }, ...r.map((v) => cell(v)));
    tr.dataset.n = n;
    tr.onmouseenter = tr.onfocus = () => heat(res.from[n]);
    tr.onmouseleave = tr.onblur = () => heat(null);
    return tr;
  });
  $("result").replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, ...res.columns.map((c, i) => el("th", { scope: "col", textContent: c.name, className: seam[i] })))), el("tbody", {}, ...body)));
  if (rows.length > MAX_ROWS) $("result").append(el("p", { className: "empty", textContent: "Showing the first " + MAX_ROWS + " rows. Export for all of them." }));
}
function summary() {
  if (custom) {
    const n = res.sources.length;
    return (n > 1 ? plural(n, "table") + " joined into " + plural(res.joined.length, "row") : plural(res.joined.length, "row") + " read") + (res.rows.length !== res.joined.length || res.grouped ? ", returned as " + res.rows.length : "") + ".";
  }
  const m = matchRows(ds), j = JOINS.find((x) => x.id === type);
  const p = plural(m.pairs.length, "match", "matches"), l = plural(m.leftOver.length, "row") + " from " + ds.left, r = plural(m.rightOver.length, "row") + " from " + ds.right;
  const total = plural(res.rows.length, "result row");
  const start = (j.id.endsWith("only") ? j.keyword + " with IS NULL" : j.keyword) + ": ";
  return start + {
    inner: p + " kept. " + l + " and " + r + " dropped.",
    left: p + ", plus " + l + " padded with NULL, makes " + total + ".",
    right: p + ", plus " + r + " padded with NULL, makes " + total + ".",
    full: p + ", plus " + l + " and " + r + ", makes " + total + ".",
    leftonly: l + " had no match in " + ds.right + ".",
    rightonly: r + " had no match in " + ds.left + ".",
  }[type];
}
function renderSqlState() { const n = $("sqlState").firstChild; const text = isPro() ? (custom ? "Your query" : "Edit it and run") : "Editing "; if (n && n.nodeType === 3) n.textContent = text; else $("sqlState").prepend(text); }
function renderExamples() {
  const G = window.ClayFolksGate;
  $("examples").replaceChildren(...ds.queries.map((q) => { const b = el("button", { type: "button", textContent: q.label }); if (G) G.markTab(b, !isPro()); b.onclick = () => { if (!needPro("Example queries")) return; $("sql").value = q.sql; runCustom(); }; return b; }));
  document.querySelector(".examples").hidden = !ds.queries.length;
}
function render() {
  document.querySelectorAll("#joins button").forEach((b) => b.setAttribute("aria-pressed", String(!custom && b.dataset.type === type)));
  $("summary").textContent = summary();
  renderDiagram(); renderResult(); renderSqlState();
  $("stepBtn").hidden = step !== null || custom;
  $("stepNav").hidden = $("stepText").hidden = step === null;
  if (step !== null) { $("stepText").textContent = "Row " + (step + 1) + " of " + steps.length + ". " + steps[step].text; $("prev").disabled = step === 0; $("next").disabled = step === steps.length - 1; }
}
function runCustom() {
  if (!isPro()) { execute(); return; }
  custom = $("sql").value.trim() !== joinSql(ds, type);
  step = null; pair = 0;
  execute();
}

// ---------- Quiz ----------
function nextQuiz() { quiz = quizRound(datasets.filter((d) => !d.own), pickInt); renderQuiz(null); }
function renderQuiz(answer) {
  const d = datasets.find((x) => x.id === quiz.dataset);
  const mini = (name, key, side) => { const rows = d.tables[name]; const other = Object.keys(rows[0]).filter((c) => c !== key).slice(0, 1); const cols = [key, ...other]; const w = el("div", { className: side }); w.append(el("table", {}, el("caption", { textContent: name }), el("thead", {}, el("tr", {}, ...cols.map((c) => el("th", { textContent: c, scope: "col" })))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...cols.map((c) => cell(r[c]))))))); return w; };
  const opts = quiz.options.map((n) => { const b = el("button", { type: "button", textContent: n, disabled: answer !== null }); if (answer !== null && n === quiz.answer) b.className = "right-one"; else if (n === answer) b.className = "wrong-one"; b.onclick = () => { score.total++; if (n === quiz.answer) score.right++; renderQuiz(n); $("quizNext").focus(); }; return b; });
  const left = el("div", {}, el("pre", { className: "quiz-sql", textContent: joinSql(d, quiz.type) }), el("div", { className: "options", role: "group", ariaLabel: "Row count" }, ...opts));
  if (answer !== null) {
    const next = el("button", { type: "button", id: "quizNext", className: "primary", textContent: "Next question", onclick: nextQuiz });
    const open = el("button", { type: "button", textContent: "Show in the diagram", onclick: () => { type = quiz.type; setDataset(d); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } });
    left.append(el("p", { role: "status", textContent: (answer === quiz.answer ? "Correct. " : "Not quite. ") + quiz.why }), el("div", { className: "actions" }, next, open));
  }
  $("quizBody").replaceChildren(el("div", { className: "quiz-grid" }, left, mini(d.left, d.leftKey, "left"), mini(d.right, d.rightKey, "right")));
  $("score").textContent = score.total ? score.right + " of " + score.total + " correct" : "";
}

// ---------- Your own tables ----------
const tableName = (s, fallback) => s.trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/^(\d)/, "_$1") || fallback;
function joinOwn(keys) {
  if (!needPro("Join your own JSON")) return;
  const say = (m) => { $("ownError").textContent = m; $("ownError").hidden = !m; };
  try {
    const l = tableName($("lName").value, "left_table"); let r = tableName($("rName").value, "right_table");
    if (l.toLowerCase() === r.toLowerCase()) r += "_2";
    const left = importRows($("lRows").value, "Left table"), right = importRows($("rRows").value, "Right table");
    const k = keys || guessKeys(l, left, r, right);
    const own = { id: "own", own: true, name: l + " and " + r, left: l, right: r, leftKey: k.leftKey, rightKey: k.rightKey, tables: { [l]: left, [r]: right }, queries: [] };
    for (const [id, rows, val] of [["lKey", left, k.leftKey], ["rKey", right, k.rightKey]]) { $(id).replaceChildren(...Object.keys(rows[0]).map((c) => el("option", { value: c, textContent: c }))); $(id).value = val; }
    $("keyPick").hidden = false; say("");
    datasets = [...datasets.filter((d) => !d.own), own];
    setDataset(own);
    if (!keys) scrollTo({ top: 0 });
  } catch (err) { if (err.name !== "SqlError") throw err; say(err.message); }
}

function note(text) { $("note").textContent = text; clearTimeout(note.t); note.t = setTimeout(() => { $("note").textContent = ""; }, 4000); }
function download(name, mime, text) { const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

async function start() {
  datasets = (await (await fetch("data/datasets.json")).json()).datasets;
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const c = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({ app: c.slug, buyAllUrl: c.buyAllUrl, mount: "#pro-slot" });
  }
  const s = store.read();
  ds = datasets.find((d) => d.id === (isPro() && s.dataset)) || datasets[0];
  if (JOINS.some((j) => j.id === s.type) && (isPro() || FREE_JOINS.includes(s.type))) type = s.type;
  $("sql").value = joinSql(ds, type);
  renderJoins(); execute(); nextQuiz(); applyGate();
  if (pro) pro.onChange(applyGate);

  $("dataset").onchange = (e) => { const d = datasets.find((x) => x.id === e.target.value); if (d.id !== FREE_DATASET && !needPro("The " + d.name + " dataset")) { e.target.value = ds.id; return; } setDataset(d); };
  $("run").onclick = runCustom;
  $("sql").onkeydown = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); runCustom(); } };
  $("sql").onclick = () => { if (!isPro()) needPro("Writing your own SQL"); };
  $("copy").onclick = async () => { try { await navigator.clipboard.writeText($("sql").value); $("copy").textContent = "Copied"; } catch { $("copy").textContent = "Copying blocked"; } setTimeout(() => { $("copy").textContent = "Copy SQL"; }, 2000); };
  $("csv").onclick = () => { if (needPro("Export CSV")) download("join-result.csv", "text/csv", toCsv(res.columns, res.rows)); };
  $("json").onclick = () => {
    if (!needPro("Export JSON")) return;
    // Repeated column names (id, id) get the table name in front so no value is lost.
    const names = res.columns.map((c, i) => (res.columns.some((o, k) => k !== i && o.name === c.name) ? (c.source === null ? "col" + (i + 1) : res.sources[c.source].alias) + "." + c.name : c.name));
    download("join-result.json", "application/json", JSON.stringify(res.rows.map((r) => Object.fromEntries(r.map((v, i) => [names[i], v]))), null, 2));
  };
  $("pair").onchange = (e) => { pair = Number(e.target.value); renderDiagram(); };
  $("stepBtn").onclick = () => { if (!needPro("Step through rows")) return; step = 0; $("sql").value = joinSql(ds, type); execute(); $("next").focus(); };
  $("prev").onclick = () => { step--; render(); };
  $("next").onclick = () => { step++; render(); };
  $("done").onclick = () => { step = null; render(); };
  $("ownForm").onsubmit = (e) => { e.preventDefault(); joinOwn(null); };
  $("lKey").onchange = $("rKey").onchange = () => joinOwn({ leftKey: $("lKey").value, rightKey: $("rKey").value });
  let w = innerWidth;
  addEventListener("resize", () => { if (w !== innerWidth) { w = innerWidth; renderDiagram(); } });
}
start();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
