#!/usr/bin/env python3
# Made by Farbod Yekta.
"""Run SQL on the sample tables from the terminal. Standard library only.

  python3 backend/cli.py "SELECT * FROM products"
  python3 backend/cli.py --file sql/queries.sql
"""
import argparse
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.store import QueryError, Store  # noqa: E402


def statements(text: str) -> list[str]:
    """Split a script on the semicolons that really end a statement."""
    out, current = [], ""
    for piece in text.split(";"):
        current += piece + ";"
        if sqlite3.complete_statement(current):
            if any(line.strip(" ;") and not line.strip().startswith("--") for line in current.splitlines()):
                out.append(current.strip())
            current = ""
    rest = current.rstrip(";").strip()
    if any(line.strip() and not line.strip().startswith("--") for line in rest.splitlines()):
        out.append(rest)
    return out


def table(result: dict) -> str:
    rows = [["NULL" if v is None else str(v) for v in row] for row in result["rows"]]
    widths = [max([len(c)] + [len(r[i]) for r in rows]) for i, c in enumerate(result["columns"])]
    line = lambda cells: "  ".join(c.ljust(w) for c, w in zip(cells, widths)).rstrip()
    return "\n".join([line(result["columns"]), line(["-" * w for w in widths]), *map(line, rows), f"({len(rows)} rows)"])


def main() -> int:
    parser = argparse.ArgumentParser(description="Run SQL on the SQL Join Studio sample tables.")
    parser.add_argument("sql", nargs="*", help="one or more SELECT statements")
    parser.add_argument("--file", type=Path, help="run every statement in a .sql file")
    parser.add_argument("--json", action="store_true", help="print results as JSON")
    args = parser.parse_args()
    queries = [s for text in args.sql for s in statements(text)]
    if args.file:
        queries += statements(args.file.read_text("utf-8"))
    if not queries:
        parser.error("give a query or --file")
    store = Store()
    try:
        results = [{"sql": q, **store.query(q)} for q in queries]
    except QueryError as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(results, ensure_ascii=False))
    else:
        print("\n\n".join(r["sql"] + "\n\n" + table(r) for r in results))
    return 0


if __name__ == "__main__":
    sys.exit(main())
