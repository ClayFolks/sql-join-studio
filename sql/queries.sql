-- Made by Farbod Yekta.
-- A short tour of joins. Run it with: python3 backend/cli.py --file sql/queries.sql

-- 1. INNER: only customers who ordered, once per order
SELECT c.name, o.order_id
FROM customers c
INNER JOIN orders o ON o.customer_id = c.id
ORDER BY o.order_id;

-- 2. LEFT: every customer, even those with no orders
SELECT c.name, o.order_id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
ORDER BY c.id, o.order_id;

-- 3. RIGHT: every order, even walk-ins and deleted customers
SELECT c.name, o.order_id
FROM customers c
RIGHT JOIN orders o ON o.customer_id = c.id
ORDER BY o.order_id;

-- 4. FULL: nothing is lost from either side
SELECT c.name, o.order_id
FROM customers c
FULL JOIN orders o ON o.customer_id = c.id
ORDER BY o.order_id, c.id;

-- 5. Anti-join: customers who never ordered
SELECT c.name
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.order_id IS NULL
ORDER BY c.name;

-- 6. The classic trap: a WHERE on the right table turns a LEFT JOIN back into an INNER JOIN
SELECT a.artist, b.title
FROM artists a
LEFT JOIN albums b ON b.artist_id = a.id
WHERE b.year >= 2020
ORDER BY a.artist;

-- 7. The fix: put the filter in ON and every artist stays
SELECT a.artist, b.title
FROM artists a
LEFT JOIN albums b ON b.artist_id = a.id AND b.year >= 2020
ORDER BY a.artist;

-- 8. Join three tables, then total per customer
SELECT c.name, COUNT(o.order_id) AS orders, COALESCE(SUM(o.qty * d.price), 0) AS spent
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
LEFT JOIN drinks d ON d.id = o.drink_id
GROUP BY c.name
ORDER BY spent DESC, c.name;
