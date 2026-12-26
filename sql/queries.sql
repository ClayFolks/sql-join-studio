-- Made by Farbod Yekta.
-- A tour of joins and reporting queries on the enterprise sample data.

-- E-Commerce Orders & Fulfillment
-- Revenue by product category
SELECT p.category,
       COUNT(DISTINCT oi.order_id) AS orders,
       SUM(oi.quantity) AS units,
       ROUND(SUM(oi.quantity * oi.unit_price), 2) AS revenue
FROM order_items oi
JOIN products p ON p.product_id = oi.product_id
JOIN orders o ON o.order_id = oi.order_id
WHERE o.status <> 'cancelled'
GROUP BY p.category
HAVING SUM(oi.quantity * oi.unit_price) > 0
ORDER BY revenue DESC;

-- Customers with no orders (LEFT anti-join)
SELECT c.customer_id, c.full_name, c.segment, c.signup_date
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.order_id IS NULL
ORDER BY c.customer_id;

-- Orders with no matching customer (RIGHT anti-join)
SELECT o.order_id, o.customer_id, o.order_date, o.status, o.channel
FROM customers c
RIGHT JOIN orders o ON o.customer_id = c.customer_id
WHERE c.customer_id IS NULL
ORDER BY o.order_id;

-- Customer lifetime value (CTE)
SELECT c.full_name,
       c.segment,
       COUNT(DISTINCT o.order_id) AS orders,
       ROUND(COALESCE(SUM(oi.quantity * oi.unit_price), 0), 2) AS lifetime_value
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id AND o.status <> 'cancelled'
LEFT JOIN order_items oi ON oi.order_id = o.order_id
GROUP BY c.customer_id, c.full_name, c.segment
ORDER BY lifetime_value DESC
LIMIT 10;

-- Fulfillment status by carrier (FULL OUTER JOIN)
SELECT o.order_id, o.status, s.carrier, s.shipped_date, s.delivered_date
FROM orders o
FULL OUTER JOIN shipments s ON s.order_id = o.order_id
ORDER BY o.order_id, s.shipment_id;

-- Orders by status and channel
SELECT status,
       channel,
       COUNT(*) AS orders
FROM orders
GROUP BY status, channel
ORDER BY status, channel;

-- Line items whose order no longer exists
SELECT oi.item_id, oi.order_id, oi.product_id, oi.quantity
FROM order_items oi
LEFT JOIN orders o ON o.order_id = oi.order_id
WHERE o.order_id IS NULL;

-- SaaS Subscriptions & Invoices
-- MRR by plan
SELECT p.plan_name,
       COUNT(s.subscription_id) AS subscriptions,
       SUM(s.seats) AS seats,
       ROUND(SUM(s.mrr), 2) AS mrr
FROM plans p
LEFT JOIN subscriptions s ON s.plan_id = p.plan_id AND s.status IN ('active', 'past_due')
GROUP BY p.plan_id, p.plan_name
ORDER BY mrr DESC;

-- Accounts without a subscription
SELECT a.account_id, a.company, a.owner, a.created_at
FROM accounts a
LEFT JOIN subscriptions s ON s.account_id = a.account_id
WHERE s.subscription_id IS NULL
ORDER BY a.account_id;

-- Outstanding invoice balances
SELECT i.invoice_id,
       a.company,
       i.issued_on,
       i.amount,
       ROUND(COALESCE(SUM(p.amount), 0), 2) AS paid,
       ROUND(i.amount - COALESCE(SUM(p.amount), 0), 2) AS balance_due
FROM invoices i
LEFT JOIN payments p ON p.invoice_id = i.invoice_id
LEFT JOIN subscriptions s ON s.subscription_id = i.subscription_id
LEFT JOIN accounts a ON a.account_id = s.account_id
WHERE i.status = 'open'
GROUP BY i.invoice_id, a.company, i.issued_on, i.amount
ORDER BY balance_due DESC;

-- Subscriptions for deleted accounts
SELECT s.subscription_id, s.account_id, s.plan_id, s.status, s.mrr
FROM accounts a
RIGHT JOIN subscriptions s ON s.account_id = a.account_id
WHERE a.account_id IS NULL;

-- Collected revenue by month
SELECT paid_on AS month,
       COUNT(*) AS payments,
       ROUND(SUM(amount), 2) AS collected
FROM payments
GROUP BY month
ORDER BY month;

-- Invoice reconciliation (FULL OUTER JOIN)
SELECT i.invoice_id, i.status, i.amount AS invoiced, p.payment_id, p.amount AS received
FROM invoices i
FULL OUTER JOIN payments p ON p.invoice_id = i.invoice_id
WHERE i.status IS NULL OR i.status <> 'paid' OR p.payment_id IS NULL
ORDER BY i.invoice_id;

-- Clinic Patients & Appointments
-- Appointments and no-shows per provider
SELECT pr.provider_name,
       pr.specialty,
       COUNT(a.appointment_id) AS appointments
FROM providers pr
LEFT JOIN appointments a ON a.provider_id = pr.provider_id
GROUP BY pr.provider_id, pr.provider_name, pr.specialty
ORDER BY appointments DESC;

-- Patients with no appointments
SELECT p.patient_id, p.full_name, p.insurer, p.registered_on
FROM patients p
LEFT JOIN appointments a ON a.patient_id = p.patient_id
WHERE a.appointment_id IS NULL
ORDER BY p.patient_id;

-- Appointments linked to missing patient records
SELECT a.appointment_id, a.patient_id, a.appointment_date, a.status
FROM patients p
RIGHT JOIN appointments a ON a.patient_id = p.patient_id
WHERE p.patient_id IS NULL
ORDER BY a.appointment_id;

-- Billed revenue by insurer
SELECT COALESCE(p.insurer, 'Unknown') AS insurer,
       COUNT(e.encounter_id) AS encounters,
       ROUND(SUM(e.billed_amount), 2) AS billed,
       ROUND(AVG(e.duration_min), 1) AS avg_minutes
FROM encounters e
LEFT JOIN appointments a ON a.appointment_id = e.appointment_id
LEFT JOIN patients p ON p.patient_id = a.patient_id
GROUP BY insurer
ORDER BY billed DESC, insurer;

-- Encounters and appointments (FULL OUTER JOIN)
SELECT a.appointment_id, a.status, e.encounter_id, e.diagnosis_code, e.billed_amount
FROM appointments a
FULL OUTER JOIN encounters e ON e.appointment_id = a.appointment_id
WHERE a.status = 'completed' OR a.appointment_id IS NULL
ORDER BY COALESCE(a.appointment_id, e.appointment_id)
LIMIT 25;

-- Patients without a primary provider (self join on providers)
SELECT p.patient_id, p.full_name, pr.provider_name AS primary_provider
FROM patients p
LEFT JOIN providers pr ON pr.provider_id = p.primary_provider_id
ORDER BY pr.provider_name IS NOT NULL, p.patient_id;

-- HR Employees & Payroll
-- Payroll cost by department (Q3)
SELECT COALESCE(d.department_name, 'Unassigned') AS department,
       COUNT(DISTINCT e.employee_id) AS employees,
       ROUND(SUM(p.gross_pay), 2) AS gross_pay,
       ROUND(SUM(p.net_pay), 2) AS net_pay
FROM payroll p
LEFT JOIN employees e ON e.employee_id = p.employee_id
LEFT JOIN departments d ON d.department_id = e.department_id
GROUP BY department
ORDER BY gross_pay DESC;

-- Employees with no payroll records
SELECT e.employee_id, e.full_name, e.employment_type, e.status
FROM employees e
LEFT JOIN payroll p ON p.employee_id = e.employee_id
WHERE p.payroll_id IS NULL
ORDER BY e.employee_id;

-- Payroll rows for missing employees
SELECT p.payroll_id, p.employee_id, p.pay_period, p.gross_pay
FROM employees e
RIGHT JOIN payroll p ON p.employee_id = e.employee_id
WHERE e.employee_id IS NULL;

-- Reporting lines (SELF JOIN)
SELECT e.full_name AS employee,
       e.job_title,
       COALESCE(m.full_name, '(no manager)') AS manager
FROM employees e
LEFT JOIN employees m ON m.employee_id = e.manager_id
WHERE e.status = 'Active'
ORDER BY manager, employee;

-- Departments and employees (FULL OUTER JOIN)
SELECT d.department_id, d.department_name, e.employee_id, e.full_name
FROM departments d
FULL OUTER JOIN employees e ON e.department_id = d.department_id
WHERE d.department_id IS NULL OR e.employee_id IS NULL OR d.department_id = 60
ORDER BY d.department_id, e.employee_id;

-- Headcount and average salary by department
SELECT d.department_name,
       COUNT(e.employee_id) AS headcount,
       ROUND(AVG(p.gross_pay) * 12, 0) AS avg_annual_salary
FROM departments d
LEFT JOIN employees e ON e.department_id = d.department_id AND e.status = 'Active'
LEFT JOIN payroll p ON p.employee_id = e.employee_id AND p.pay_period = '2026-09'
GROUP BY d.department_id, d.department_name
ORDER BY headcount DESC;
