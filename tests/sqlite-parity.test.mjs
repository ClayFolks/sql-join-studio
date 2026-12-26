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
  "SELECT full_name || ' (' || city || ')' AS label FROM customers WHERE customer_id BETWEEN 1002 AND 1004 AND NOT full_name = 'Liam Nguyen'",
  "SELECT o.order_id FROM orders o WHERE o.customer_id NOT IN (1001, 1003) OR o.customer_id IS NULL",
  "SELECT a.full_name, b.full_name FROM customers a JOIN customers b ON a.customer_id < b.customer_id AND a.city = b.city",
  "SELECT c.full_name, p.product_name FROM customers c CROSS JOIN products p WHERE p.unit_price > 150 ORDER BY 2 DESC, 1 LIMIT 3 OFFSET 1",
  "SELECT order_id, COUNT(*) AS n, AVG(quantity), MIN(item_id), MAX(item_id) FROM order_items GROUP BY order_id HAVING COUNT(*) >= 1",
  "SELECT p.full_name, a.appointment_id FROM patients p FULL JOIN appointments a ON a.patient_id = p.patient_id AND a.status = 'completed'",
  "SELECT c.full_name, oi.quantity, p.product_name FROM customers c RIGHT JOIN orders o ON o.customer_id = c.customer_id RIGHT JOIN order_items oi ON oi.order_id = o.order_id JOIN products p ON p.product_id = oi.product_id",
  "SELECT UPPER(product_name), LENGTH(category), ROUND(products.unit_price * 1.5, 1) FROM products LEFT JOIN order_items ON order_items.product_id = products.product_id",
  "SELECT COUNT(DISTINCT product_id), SUM(quantity) FROM order_items",
  "SELECT -quantity * 2 + 1 AS x FROM order_items ORDER BY x, item_id",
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
