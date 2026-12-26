# Made by Farbod Yekta.
"""Run from the repo root: python3 -m unittest backend.test_api"""
import unittest

from fastapi.testclient import TestClient

from .main import app

client = TestClient(app)


class ApiTest(unittest.TestCase):
    def rows(self, kind: str) -> int:
        return len(client.get("/join", params={"dataset": "ecommerce", "type": kind}).json()["rows"])

    def test_join_counts(self):
        self.assertEqual([self.rows(k) for k in ("inner", "left", "right", "full", "leftonly", "rightonly")], [37, 57, 40, 60, 20, 3])

    def test_query(self):
        body = client.post("/query", json={"sql": "SELECT COUNT(*) AS n FROM orders"}).json()
        self.assertEqual((body["columns"], body["rows"]), (["n"], [[40]]))

    def test_only_reads(self):
        for sql in ("DROP TABLE orders", "DELETE FROM orders", "INSERT INTO patients VALUES (9, 'x', 'y')", "ATTACH 'x.db' AS x", "PRAGMA writable_schema = 1", "SELECT 1; SELECT 2"):
            self.assertEqual(client.post("/query", json={"sql": sql}).status_code, 400, sql)
        self.assertEqual(client.post("/query", json={"sql": "SELECT COUNT(*) FROM orders"}).json()["rows"], [[40]])

    def test_runaway_query_is_stopped(self):
        sql = "WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t) SELECT MAX(n) FROM t"
        self.assertEqual(client.post("/query", json={"sql": sql}).status_code, 400)

    def test_bad_input(self):
        self.assertEqual(client.get("/join", params={"type": "sideways"}).status_code, 400)
        self.assertEqual(client.get("/join", params={"dataset": "nope"}).status_code, 400)
        self.assertEqual(client.post("/query", json={"sql": ""}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
