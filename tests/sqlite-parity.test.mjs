// Made by Farbod Yekta.
// Runs the same queries through the browser engine and through real SQLite, and expects the same rows.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { run, JOINS, joinSql } from "../web/core.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const { datasets } = JSON.parse(readFileSync(root + "data/datasets.json"));
const all = Object.assign({}, ...datasets.map((d) => d.tables));
const queries = [
  ...datasets.flatMap((d) => [...JOINS.map((j) => joinSql(d, j.id)), ...d.queries.map((q) => q.sql)]),
  ...readFileSync(root + "sql/queries.sql", "utf8").split(";").map((s) => s.trim()).filter(Boolean),
  "SELECT DISTINCT city FROM customers WHERE city LIKE '%o%' ORDER BY city",
  "SELECT name || ' (' || city || ')' AS label FROM customers WHERE id BETWEEN 2 AND 4 AND NOT name = 'Ben'",
  "SELECT o.order_id FROM orders o WHERE o.customer_id NOT IN (1, 3) OR o.customer_id IS NULL",
  "SELECT a.name, b.name FROM customers a JOIN customers b ON a.id < b.id",
  "SELECT c.name, d.drink FROM customers c CROSS JOIN drinks d WHERE d.price > 4.6 ORDER BY 2 DESC, 1 LIMIT 3 OFFSET 1",
  "SELECT customer_id, COUNT(*) AS n, AVG(qty), MIN(order_id), MAX(order_id) FROM orders GROUP BY customer_id HAVING COUNT(*) >= 1",
  "SELECT s.station, d.train FROM stations s FULL JOIN departures d ON d.to_code = s.code AND d.leaves < '08:30'",
  "SELECT c.name, o.qty, d.drink FROM customers c RIGHT JOIN orders o ON o.customer_id = c.id RIGHT JOIN drinks d ON d.id = o.drink_id",
  "SELECT UPPER(tool), LENGTH(kind), ROUND(days * 1.5, 1) FROM tools LEFT JOIN loans ON loans.tool_id = tools.tool_id",
  "SELECT COUNT(DISTINCT drink_id), SUM(qty) FROM orders",
  "SELECT -qty * 2 + 1 AS x FROM orders ORDER BY x, order_id",
];

test("matches SQLite on " + queries.length + " queries", (t) => {
  const py = spawnSync(process.env.PYTHON || "python3", [root + "backend/cli.py", "--json", ...queries.map((q) => q + "\n;")], { encoding: "utf8" });
  if (py.error || /SQLite 3\.39/.test(py.stderr)) return t.skip("needs python3 with SQLite 3.39 or newer");
  assert.equal(py.status, 0, py.stderr);
  const real = JSON.parse(py.stdout);
  assert.equal(real.length, queries.length);
  const tidy = (rows, sql) => { const r = rows.map((x) => JSON.stringify(x.map((v) => (typeof v === "number" ? Math.round(v * 1e9) / 1e9 : v)))); return /ORDER BY/.test(sql) ? r : r.sort(); };
  queries.forEach((sql, i) => assert.deepEqual(tidy(run(sql, all).rows, sql), tidy(real[i].rows, sql), sql));
});
