// Made by Farbod Yekta.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run, parse, JOINS, joinSql, joinCounts, joinSteps, quizRound, importRows, guessKeys, toCsv, SqlError } from "../web/core.js";

const { datasets } = JSON.parse(readFileSync(new URL("../data/datasets.json", import.meta.url)));
const cafe = datasets[0].tables;
const rows = (sql, t = cafe) => run(sql, t).rows;
const fails = (sql, re) => assert.throws(() => run(sql, cafe), (e) => e instanceof SqlError && re.test(e.message));

test("row counts, SQL and the step-by-step walk agree for every join", () => {
  for (const d of datasets) for (const j of JOINS) {
    const r = run(joinSql(d, j.id), d.tables);
    assert.equal(r.rows.length, joinCounts(d)[j.id], d.id + " " + j.id);
    assert.deepEqual(joinSteps(d, j.id).flatMap((s) => s.emits), r.joined);
  }
});
test("NULL keys never match and NULL logic has three values", () => {
  assert.equal(rows("SELECT * FROM orders WHERE customer_id = NULL").length, 0);
  assert.equal(rows("SELECT * FROM orders WHERE customer_id <> 1").length, 3);
  assert.equal(rows("SELECT * FROM orders WHERE NOT (customer_id = 1)").length, 3);
  assert.equal(rows("SELECT * FROM orders WHERE customer_id NOT IN (1, NULL)").length, 0);
  assert.equal(rows("SELECT * FROM orders WHERE customer_id IS NULL OR qty > 2").length, 2);
});
test("grouping, having, aliases and empty groups", () => {
  assert.deepEqual(rows("SELECT customer_id AS c, SUM(qty) AS n FROM orders GROUP BY c HAVING SUM(qty) > 2 ORDER BY n, c"), [[1, 3], [5, 3]]);
  assert.deepEqual(rows("SELECT COUNT(*), SUM(qty) FROM orders WHERE qty > 99"), [[0, null]]);
  assert.deepEqual(rows("SELECT COUNT(DISTINCT drink_id) FROM orders"), [[3]]);
});
test("result rows remember where they came from", () => {
  const r = run("SELECT drink_id, COUNT(*) FROM orders GROUP BY drink_id ORDER BY 1", cafe);
  assert.deepEqual(r.from, [[0, 3], [2, 4], [1, 5]]);
});
test("errors are specific", () => {
  fails("SELECT id FROM customers JOIN drinks ON customers.id = drinks.id", /more than one table/);
  fails("SELECT * FROM nope", /no table called nope/);
  fails("SELECT c.age FROM customers c", /no column age/);
  fails("SELECT * FROM customers JOIN orders", /needs an ON/);
  fails("SELECT name, COUNT(*) FROM customers GROUP BY city", /GROUP BY/);
  fails("SELECT * FROM orders WHERE COUNT(*) > 1", /HAVING/);
  fails("DELETE FROM orders", /SELECT/);
  fails("SELECT * FROM orders WHERE name = 'x", /closing quote/);
  fails("SELECT * FROM orders LIMIT -1", /whole number/);
  fails("SELECT constructor(1) FROM orders", /Unknown function/);
  assert.throws(() => parse(""), SqlError);
});
test("quiz always has four different options that include the answer", () => {
  for (let a = 0; a < 5; a++) for (let b = 0; b < 6; b++) {
    let n = 0;
    const q = quizRound(datasets, (max) => [a, b][n++] % max || 0);
    assert.equal(new Set(q.options).size, 4);
    assert.ok(q.options.includes(q.answer) && q.options.every((x) => Number.isInteger(x) && x >= 0));
  }
});
test("your own JSON: keys are guessed, odd names are quoted", () => {
  const users = importRows('[{"id":1,"ok":true},{"id":2,"tags":["a"]}]', "Left"), posts = importRows({ data: [{ "user id": 1, order: "x" }, { "user id": 5 }] }, "Right");
  assert.deepEqual(users[1], { id: 2, ok: null, tags: '["a"]' });
  const d = { left: "users", right: "posts", tables: { users, posts }, ...guessKeys("users", users, "posts", posts) };
  assert.equal(d.rightKey, "user id");
  assert.equal(run(joinSql(d, "full"), d.tables).rows.length, 3);
  assert.deepEqual(run('SELECT "order" FROM posts', d.tables).rows, [["x"], [null]]);
  assert.throws(() => importRows("{", "Left"), SqlError);
  assert.throws(() => importRows("[1]", "Left"), SqlError);
});
test("CSV quotes commas and defuses formulas", () => {
  assert.equal(toCsv([{ name: "a" }, { name: "b" }], [["x,y", null], ["=1+1", -2]]), 'a,b\r\n"x,y",\r\n\'=1+1,-2\r\n');
});
test("Pro gate takes this app's keys and All-Access keys only", () => {
  const L = loadLicense();
  assert.equal(L.validate(L.buildKey("SJS", "TESTTEST"), "sql-join-studio").ok, true);
  assert.equal(L.validate(L.buildKey("ALL", "TESTTEST"), "SJS").scope, "all");
  assert.equal(L.validate(L.buildKey("CDX", "TESTTEST"), "SJS").reason, "wrong-app");
  assert.equal(L.validate("CF-SJS-AAAA-AAAA-AAAA", "SJS").ok, false);
});
function loadLicense() {
  const module = { exports: {} };
  new Function("module", readFileSync(new URL("../web/license-core.js", import.meta.url), "utf8"))(module);
  return module.exports;
}
