-- Made by Farbod Yekta.
-- SQLite schema for the sample data in data/datasets.json.
-- There are no FOREIGN KEY constraints on purpose: some keys are NULL or point at
-- rows that do not exist, so that RIGHT and FULL joins have something to show.

CREATE TABLE customers (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL
);

CREATE TABLE orders (
  order_id    INTEGER PRIMARY KEY,
  customer_id INTEGER,            -- NULL = walk-in, 9 = deleted customer
  drink_id    INTEGER,
  qty         INTEGER NOT NULL CHECK (qty > 0)
);

CREATE TABLE drinks (
  id    INTEGER PRIMARY KEY,
  drink TEXT NOT NULL,
  price REAL NOT NULL
);

CREATE TABLE artists (
  id      INTEGER PRIMARY KEY,
  artist  TEXT NOT NULL,
  country TEXT NOT NULL
);

CREATE TABLE albums (
  album_id  INTEGER PRIMARY KEY,
  artist_id INTEGER,
  title     TEXT NOT NULL,
  year      INTEGER NOT NULL
);

CREATE TABLE tools (
  tool_id TEXT PRIMARY KEY,
  tool    TEXT NOT NULL,
  kind    TEXT NOT NULL
);

CREATE TABLE loans (
  loan     INTEGER PRIMARY KEY,
  tool_id  TEXT,
  borrower TEXT NOT NULL,
  days     INTEGER NOT NULL
);

CREATE TABLE plants (
  id    INTEGER PRIMARY KEY,
  plant TEXT NOT NULL,
  room  TEXT NOT NULL
);

CREATE TABLE waterings (
  day      TEXT NOT NULL,
  plant_id INTEGER,
  ml       INTEGER NOT NULL
);

CREATE TABLE stations (
  code      TEXT PRIMARY KEY,
  station   TEXT NOT NULL,
  platforms INTEGER NOT NULL
);

CREATE TABLE departures (
  train   TEXT PRIMARY KEY,
  leaves  TEXT NOT NULL,
  to_code TEXT
);

-- Joins look rows up by these columns.
CREATE INDEX orders_customer   ON orders (customer_id);
CREATE INDEX orders_drink      ON orders (drink_id);
CREATE INDEX albums_artist     ON albums (artist_id);
CREATE INDEX loans_tool        ON loans (tool_id);
CREATE INDEX waterings_plant   ON waterings (plant_id);
CREATE INDEX departures_target ON departures (to_code);
