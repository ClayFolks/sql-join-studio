# SQL Join Studio

A professional SQLite workspace that runs in the browser. Write and run real SQL against enterprise sample databases, browse schemas and tables, import your own CSV or JSON files, and inspect exactly how a join matches, drops or multiplies rows.

**Live app:** https://clayfolks.github.io/sql-join-studio/

## Languages and tech stack

| Part | Built with |
| --- | --- |
| Web app (PWA) | HTML5, CSS3, JavaScript (ES modules), no build step |
| In-browser database | SQLite compiled to WebAssembly (sql.js, bundled in `web/vendor`) |
| Mobile app | TypeScript, React Native (Expo) |
| Database scripts | SQL, SQLite |
| SQLite API and CLI | Python, FastAPI |
| REST API | Node.js |
| Sample data | JSON |

## What it does

- Runs real SQLite in the browser, fully offline: `SELECT`, `INNER`, `LEFT`, `RIGHT`, `FULL OUTER`, `CROSS` and self joins, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY`, `LIMIT`, `DISTINCT`, `CASE WHEN`, aggregates, window functions, CTEs (`WITH`), subqueries, `CREATE TABLE`, `INSERT`, `UPDATE`, `DELETE` and `EXPLAIN QUERY PLAN`
- Multi-tab SQL editor with line numbers, Ctrl/Cmd+Enter to run, run selection, a SQL formatter, query history and saved snippets
- Schema explorer with row counts and columns, plus a table browser with paging, column types and table definitions
- Four enterprise datasets: E-Commerce Orders & Fulfillment, SaaS Subscriptions & Invoices, Clinic Patients & Appointments, HR Employees & Payroll
- Custom table builder and CSV/JSON importer (file picker or drag and drop)
- Join diagnostics and row lineage: matched pairs, left-only and right-only unmatched rows, NULL keys, orphan keys, fan-out and duplicate-key warnings, cardinality, execution time and the query plan
- Query plan panel with observations about full scans, automatic indexes and temporary B-trees
- Exports results as CSV, JSON, Markdown or SQL INSERT statements
- Saves workspaces (tabs, dataset and custom tables) in this browser
- Dark graphite theme by default, with a light theme; keyboard shortcuts throughout
- Installs as an app and works offline

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd + Enter | Run the query (or the selection) |
| Ctrl/Cmd + Shift + F | Format SQL |
| Ctrl/Cmd + Shift + E | Explain query plan |
| Ctrl/Cmd + Alt + T | New query tab |
| Ctrl/Cmd + S | Save the current query as a snippet |

## Run it

```bash
npm start        # web app and REST API on http://localhost:3000
npm test         # needs python3 for the SQLite comparison
npm run sync     # after editing data/ or web/core.js
```

No packages to install for the web app or REST API (Node 20 or newer). The SQLite WebAssembly build is committed under `web/vendor`, so the web app has no CDN dependency.

### REST API (Node.js)

| Method | Path | Input |
| --- | --- | --- |
| GET | `/api/health` | |
| GET | `/api/datasets` | |
| GET | `/api/joins` | `?dataset=ecommerce` |
| GET | `/api/join` | `?dataset=ecommerce&type=full` |
| POST | `/api/query` | `{ "dataset": "ecommerce", "sql": "SELECT ..." }` |

The Node.js API and the mobile app share `web/core.js`, a small SELECT engine that remembers which source rows made each result row. The browser app uses SQLite itself through WebAssembly.

### SQLite in the terminal (Python)

Needs SQLite 3.39 or newer. No packages to install.

```bash
python3 backend/cli.py "SELECT * FROM customers FULL JOIN orders ON orders.customer_id = customers.customer_id"
python3 backend/cli.py --file sql/queries.sql
```

### SQLite API (FastAPI)

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload      # docs at http://localhost:8000/docs
npm run test:python
```

The database is read-only, and long-running queries are stopped.

### Mobile app (Expo)

```bash
cd mobile
npm install
npm start
```

## Layout

```
web/      installable web app, SQLite WebAssembly build and the shared SELECT engine
data/     enterprise sample tables as JSON
sql/      SQLite schema and a tour of joins
backend/  Python: FastAPI service and CLI on real SQLite
api/      Node.js REST API
mobile/   TypeScript and React Native app
tests/    engine, API and SQLite comparison tests
```

## Free vs. Pro

The free preview includes the E-Commerce dataset, the SQL editor, the schema explorer and the table browser. Pro unlocks the other three datasets, CSV and JSON import, CSV, JSON, Markdown and SQL INSERT export, unlimited saved workspaces, query plans, and join diagnostics with row lineage.

- [SQL Join Studio Pro Unlock, $4.99 on Payhip](https://payhip.com/b/FvCoX)
- [SQL Join Studio Pro Unlock, $4.99 on Ko-fi](https://ko-fi.com/s/dd2a431f08)
- [ClayFolks Bundle 3 — 9 Pro Apps & Kits, $24.99 on Payhip](https://payhip.com/b/kYZSI) or [$24.99 on Ko-fi](https://ko-fi.com/s/345e9e7b12): includes SQL Join Studio Pro
- [$29.99 ClayFolks All-Access Pass](https://payhip.com/b/DQT94): unlocks Pro here and in the other ClayFolks Pro apps

To activate, click **Unlock Pro** in the app and paste your license key. The key is checked on your device.

## Third-party software

sql.js (SQLite compiled to WebAssembly) is MIT licensed; see `web/vendor/SQLJS-LICENSE.txt`.

## License

MIT. Copyright (c) 2026 ClayFolks.
