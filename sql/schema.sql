-- Made by Farbod Yekta.
-- SQLite schema for the sample data in data/datasets.json.
-- There are no FOREIGN KEY constraints on purpose: some keys are NULL or point at
-- rows that do not exist, so that outer and anti-joins have something to show.

-- E-Commerce Orders & Fulfillment
CREATE TABLE customers (
  customer_id            INTEGER,
  full_name              TEXT,
  email                  TEXT,
  city                   TEXT,
  region                 TEXT,
  country                TEXT,
  segment                TEXT,
  signup_date            TEXT
);

CREATE TABLE orders (
  order_id               INTEGER,
  customer_id            INTEGER,
  order_date             TEXT,
  status                 TEXT,
  channel                TEXT
);

CREATE TABLE order_items (
  item_id                INTEGER,
  order_id               INTEGER,
  product_id             TEXT,
  quantity               INTEGER,
  unit_price             REAL
);

CREATE TABLE products (
  product_id             TEXT,
  product_name           TEXT,
  category               TEXT,
  unit_price             REAL,
  stock_qty              INTEGER
);

CREATE TABLE shipments (
  shipment_id            INTEGER,
  order_id               INTEGER,
  carrier                TEXT,
  shipped_date           TEXT,
  delivered_date         TEXT,
  shipping_cost          REAL
);


-- SaaS Subscriptions & Invoices
CREATE TABLE accounts (
  account_id             INTEGER,
  company                TEXT,
  industry               TEXT,
  country                TEXT,
  owner                  TEXT,
  created_at             TEXT
);

CREATE TABLE plans (
  plan_id                TEXT,
  plan_name              TEXT,
  billing_cycle          TEXT,
  list_price             REAL,
  seat_limit             INTEGER
);

CREATE TABLE subscriptions (
  subscription_id        INTEGER,
  account_id             INTEGER,
  plan_id                TEXT,
  status                 TEXT,
  seats                  INTEGER,
  mrr                    REAL,
  started_on             TEXT,
  canceled_on            TEXT
);

CREATE TABLE invoices (
  invoice_id             INTEGER,
  subscription_id        INTEGER,
  issued_on              TEXT,
  amount                 REAL,
  status                 TEXT,
  paid_on                TEXT
);

CREATE TABLE payments (
  payment_id             INTEGER,
  invoice_id             INTEGER,
  paid_on                TEXT,
  amount                 REAL,
  method                 TEXT
);


-- Clinic Patients & Appointments
CREATE TABLE patients (
  patient_id             INTEGER,
  full_name              TEXT,
  birth_year             INTEGER,
  sex                    TEXT,
  insurer                TEXT,
  primary_provider_id    INTEGER,
  registered_on          TEXT
);

CREATE TABLE providers (
  provider_id            INTEGER,
  provider_name          TEXT,
  specialty              TEXT,
  department             TEXT
);

CREATE TABLE appointments (
  appointment_id         INTEGER,
  patient_id             INTEGER,
  provider_id            INTEGER,
  appointment_date       TEXT,
  start_time             TEXT,
  reason                 TEXT,
  status                 TEXT
);

CREATE TABLE encounters (
  encounter_id           INTEGER,
  appointment_id         INTEGER,
  diagnosis_code         TEXT,
  duration_min           INTEGER,
  billed_amount          REAL
);


-- HR Employees & Payroll
CREATE TABLE departments (
  department_id          INTEGER,
  department_name        TEXT,
  location               TEXT,
  cost_center            TEXT
);

CREATE TABLE employees (
  employee_id            INTEGER,
  full_name              TEXT,
  department_id          INTEGER,
  job_title              TEXT,
  manager_id             INTEGER,
  hire_date              TEXT,
  employment_type        TEXT,
  status                 TEXT
);

CREATE TABLE payroll (
  payroll_id             INTEGER,
  employee_id            INTEGER,
  pay_period             TEXT,
  gross_pay              REAL,
  tax_withheld           REAL,
  benefits               REAL,
  net_pay                REAL
);

