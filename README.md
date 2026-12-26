# SQL Join Studio

See what a SQL join keeps, pads and drops. Pick a join, and lines connect the matching rows while the result table fills in beside them.

**Live app:** https://clayfolks.github.io/sql-join-studio/

## Languages and tech stack

| Part | Built with |
| --- | --- |
| Web app (PWA) | HTML5, CSS3, JavaScript, no build step |
| Mobile app | TypeScript, React Native (Expo) |
| Database | SQL, SQLite |
| SQLite API and CLI | Python, FastAPI |
| REST API | Node.js |
| Sample data | JSON |

## What it does

- Draws INNER, LEFT, RIGHT and FULL joins row by row, plus left-only and right-only (anti-joins)
- Shows unmatched rows as padded with NULL or crossed out, so you can see why a row is missing
- Runs your own SELECT queries: several joins, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT and common functions
- Links every result row back to the source rows behind it, even through GROUP BY
- Walks through a join one row at a time and explains each decision
- Quizzes you on row counts and shows the arithmetic
- Joins two JSON arrays you paste in, and exports results as CSV or JSON
- Installs as an app and works offline

## How it works

`web/core.js` is a small SQL engine written for this project. It handles NULL the way a database does, and it remembers where each row came from, which is what the diagram draws. The test suite runs over 60 queries through this engine and through real SQLite and expects the same rows.

Two limits to know about: subqueries and UNION are not supported in the browser engine, and `/` always gives a decimal answer, while SQLite rounds down when both numbers are whole. The Python API runs real SQLite and has neither limit.

## Run it

```bash
npm start        # web app and REST API on http://localhost:3000
npm test         # needs python3 for the SQLite comparison
npm run sync     # after editing data/ or web/core.js
```

No packages to install for the web app or REST API (Node 20 or newer).

### REST API (Node.js)

| Method | Path | Input |
| --- | --- | --- |
| GET | `/api/health` | |
| GET | `/api/datasets` | |
| GET | `/api/joins` | `?dataset=cafe` |
| GET | `/api/join` | `?dataset=cafe&type=full` |
| POST | `/api/query` | `{ "dataset": "cafe", "sql": "SELECT ..." }` |

### SQLite in the terminal (Python)

Needs SQLite 3.39 or newer. No packages to install.

```bash
python3 backend/cli.py "SELECT * FROM customers FULL JOIN orders ON orders.customer_id = customers.id"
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
web/      installable web app and the SQL engine
data/     sample tables as JSON
sql/      SQLite schema and a tour of joins
backend/  Python: FastAPI service and CLI on real SQLite
api/      Node.js REST API
mobile/   TypeScript and React Native app
tests/    engine, API and SQLite comparison tests
```

## Free vs. Pro

The free preview covers about 25% of the features: INNER and LEFT joins on the café dataset, with the row diagram, the generated SQL and the result table. Pro unlocks RIGHT, FULL and anti-joins, four more datasets, your own SQL, the row-by-row walkthrough, the quiz, your own JSON, and exports.

- [$29.99 ClayFolks All-Access Pass](https://payhip.com/b/DQT94): unlocks Pro here and in the other ClayFolks Pro apps

To activate, click **Unlock Pro** in the app and paste your license key. The key is checked on your device.

## License

MIT. Copyright (c) 2026 ClayFolks.
