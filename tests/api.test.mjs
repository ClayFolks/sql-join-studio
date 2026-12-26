// Made by Farbod Yekta.
import test from "node:test";
import assert from "node:assert/strict";
import { server } from "../api/server.js";

let base;
test.before(() => new Promise((done) => server.listen(0, () => { base = "http://localhost:" + server.address().port; done(); })));
test.after(() => { server.close(); server.closeAllConnections(); });
const get = async (path) => { const r = await fetch(base + path); return [r.status, await r.json()]; };
const post = async (path, body) => { const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }); return [r.status, await r.json()]; };

test("joins and queries", async () => {
  assert.equal((await get("/api/datasets"))[1].length, 4);
  assert.equal((await get("/api/joins?dataset=ecommerce"))[1].counts.full, 60);
  const [status, join] = await get("/api/join?dataset=saas&type=right");
  assert.deepEqual([status, join.rows.length], [200, 17]);
  assert.deepEqual((await post("/api/query", { dataset: "clinic", sql: "SELECT COUNT(*) AS n FROM appointments" }))[1].rows, [[46]]);
});
test("bad requests get a 400 and a reason", async () => {
  for (const [status, body] of [await get("/api/join?type=sideways"), await get("/api/join?dataset=x"), await post("/api/query", { sql: "DROP TABLE patients" }), await post("/api/query", "{x"), await post("/api/query", {})]) { assert.equal(status, 400); assert.ok(body.error); }
});

test("serves the web app and nothing outside it", async () => {
  assert.equal((await fetch(base + "/")).status, 200);
  assert.equal((await get("/api/nope"))[0], 404);
  assert.equal((await get("/..%2fpackage.json"))[0], 404);
});
