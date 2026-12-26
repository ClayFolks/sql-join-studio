# Made by Farbod Yekta.
"""Loads the sample JSON into an in-memory SQLite database and runs read-only queries on it."""
import json
import sqlite3
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_ROWS = 500
MAX_STEPS = 2_000_000  # SQLite virtual machine steps before a query is stopped
ALLOWED = {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE}


class QueryError(ValueError):
    """The query is not allowed or SQLite could not run it."""


def load_datasets() -> list[dict]:
    return json.loads((ROOT / "data" / "datasets.json").read_text("utf-8"))["datasets"]


class Store:
    def __init__(self) -> None:
        if sqlite3.sqlite_version_info < (3, 39):
            raise RuntimeError(f"SQLite 3.39 or newer is needed for RIGHT and FULL JOIN (found {sqlite3.sqlite_version}).")
        self.datasets = load_datasets()
        self._lock = threading.Lock()
        self._db = sqlite3.connect(":memory:", check_same_thread=False)
        self._db.executescript((ROOT / "sql" / "schema.sql").read_text("utf-8"))
        for dataset in self.datasets:
            for table, rows in dataset["tables"].items():
                columns = list(rows[0])
                marks = ", ".join("?" for _ in columns)
                self._db.executemany(
                    f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({marks})",
                    [tuple(row[c] for c in columns) for row in rows],
                )
        self._db.commit()
        # From here on the connection can only read.
        self._db.set_authorizer(lambda action, *_: sqlite3.SQLITE_OK if action in ALLOWED else sqlite3.SQLITE_DENY)

    def dataset(self, dataset_id: str) -> dict:
        for dataset in self.datasets:
            if dataset["id"] == dataset_id:
                return dataset
        raise QueryError("dataset must be one of: " + ", ".join(d["id"] for d in self.datasets) + ".")

    def query(self, sql: str) -> dict:
        steps = 0

        def tick() -> int:
            nonlocal steps
            steps += 10_000
            return int(steps > MAX_STEPS)

        with self._lock:
            self._db.set_progress_handler(tick, 10_000)
            try:
                cursor = self._db.execute(sql)
                if cursor.description is None:
                    raise QueryError("Write a SELECT query.")
                rows = cursor.fetchmany(MAX_ROWS + 1)
                columns = [c[0] for c in cursor.description]
            except (sqlite3.Error, sqlite3.Warning) as err:
                raise QueryError(str(err)) from err
            finally:
                self._db.set_progress_handler(None, 0)
        return {"columns": columns, "rows": [list(r) for r in rows[:MAX_ROWS]], "truncated": len(rows) > MAX_ROWS}

    def join(self, dataset_id: str, kind: str) -> dict:
        d = self.dataset(dataset_id)
        keywords = {"inner": "INNER", "left": "LEFT", "right": "RIGHT", "full": "FULL", "leftonly": "LEFT", "rightonly": "RIGHT"}
        if kind not in keywords:
            raise QueryError("type must be one of: " + ", ".join(keywords) + ".")
        left, right = f"{d['left']}.{d['leftKey']}", f"{d['right']}.{d['rightKey']}"
        sql = f"SELECT * FROM {d['left']} {keywords[kind]} JOIN {d['right']} ON {left} = {right}"
        if kind == "leftonly":
            sql += f" WHERE {right} IS NULL"
        elif kind == "rightonly":
            sql += f" WHERE {left} IS NULL"
        return {"sql": sql, **self.query(sql)}
