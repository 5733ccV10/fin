CREATE TABLE accounts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  kind text NOT NULL CHECK (kind IN ('bank', 'cash', 'credit_card')),
  opening_balance bigint NOT NULL,
  opening_date date NOT NULL,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX accounts_name_key ON accounts (lower(name));

CREATE TABLE categories (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  kind text NOT NULL CHECK (kind IN ('expense', 'income')),
  code text UNIQUE,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, kind)
);

CREATE UNIQUE INDEX categories_name_key ON categories (kind, lower(name));

INSERT INTO categories (name, kind, code) VALUES
  ('Groceries', 'expense', NULL),
  ('Eating out', 'expense', NULL),
  ('Rent', 'expense', NULL),
  ('Bills and utilities', 'expense', NULL),
  ('Transport', 'expense', NULL),
  ('Shopping', 'expense', NULL),
  ('Health', 'expense', NULL),
  ('Entertainment', 'expense', NULL),
  ('Travel', 'expense', NULL),
  ('Education', 'expense', NULL),
  ('Fees and charges', 'expense', NULL),
  ('Other', 'expense', NULL),
  ('Salary', 'income', 'salary'),
  ('Interest', 'income', NULL),
  ('Dividends', 'income', NULL),
  ('Refunds', 'income', NULL),
  ('Other', 'income', NULL);

CREATE TABLE transactions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('expense', 'income', 'transfer', 'adjustment', 'investment')),
  date date NOT NULL,
  amount bigint NOT NULL,
  account_id bigint NOT NULL REFERENCES accounts (id),
  to_account_id bigint REFERENCES accounts (id),
  category_id bigint,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (category_id, kind) REFERENCES categories (id, kind),
  CONSTRAINT transactions_amount_check
    CHECK (amount > 0 OR (kind IN ('adjustment', 'investment') AND amount <> 0)),
  CONSTRAINT transactions_transfer_check
    CHECK (
      (kind = 'transfer') = (to_account_id IS NOT NULL)
      AND to_account_id IS DISTINCT FROM account_id
    ),
  CONSTRAINT transactions_category_check
    CHECK ((kind IN ('expense', 'income')) = (category_id IS NOT NULL))
);

CREATE INDEX transactions_date_idx ON transactions (date DESC, id DESC);
CREATE INDEX transactions_account_idx ON transactions (account_id);
CREATE INDEX transactions_to_account_idx ON transactions (to_account_id);
CREATE INDEX transactions_category_idx ON transactions (category_id);

CREATE VIEW account_entries AS
SELECT
  id AS transaction_id,
  account_id,
  date,
  CASE WHEN kind IN ('expense', 'transfer') THEN -amount ELSE amount END AS amount
FROM transactions
UNION ALL
SELECT id, to_account_id, date, amount
FROM transactions
WHERE kind = 'transfer';

CREATE TABLE salaries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  effective_from date NOT NULL UNIQUE,
  amount bigint NOT NULL CHECK (amount >= 0),
  payday integer NOT NULL CHECK (payday BETWEEN 1 AND 31),
  account_id bigint NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE salary_postings (
  month date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  transaction_id bigint REFERENCES transactions (id) ON DELETE SET NULL
);

CREATE INDEX salary_postings_transaction_idx ON salary_postings (transaction_id);

CREATE TABLE instruments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('stock', 'mutual_fund')),
  name text NOT NULL CHECK (btrim(name) <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX instruments_name_key ON instruments (kind, lower(name));

CREATE TABLE prices (
  instrument_id bigint NOT NULL REFERENCES instruments (id) ON DELETE CASCADE,
  date date NOT NULL,
  price numeric(18, 4) NOT NULL CHECK (price > 0),
  PRIMARY KEY (instrument_id, date)
);

CREATE TABLE trades (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instrument_id bigint NOT NULL REFERENCES instruments (id),
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  date date NOT NULL,
  quantity numeric(20, 6) NOT NULL CHECK (quantity > 0),
  price numeric(18, 4) NOT NULL CHECK (price >= 0),
  charges bigint NOT NULL DEFAULT 0 CHECK (charges >= 0),
  amount bigint NOT NULL CHECK (amount >= 0),
  account_id bigint REFERENCES accounts (id),
  transaction_id bigint UNIQUE REFERENCES transactions (id) DEFERRABLE INITIALLY DEFERRED,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX trades_instrument_idx ON trades (instrument_id, date);
CREATE INDEX trades_account_idx ON trades (account_id);

CREATE TABLE sips (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  instrument_id bigint NOT NULL REFERENCES instruments (id),
  account_id bigint NOT NULL REFERENCES accounts (id),
  amount bigint NOT NULL CHECK (amount > 0),
  day integer NOT NULL CHECK (day BETWEEN 1 AND 31),
  start_date date NOT NULL,
  end_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

CREATE TABLE sip_instalments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sip_id bigint NOT NULL REFERENCES sips (id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  due_date date NOT NULL,
  skipped boolean NOT NULL DEFAULT false,
  trade_id bigint UNIQUE REFERENCES trades (id) ON DELETE SET NULL,
  UNIQUE (sip_id, month),
  CHECK (NOT (skipped AND trade_id IS NOT NULL))
);

CREATE TABLE ipos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  account_id bigint NOT NULL REFERENCES accounts (id),
  applied_on date NOT NULL,
  quantity bigint NOT NULL CHECK (quantity > 0),
  price numeric(18, 4) NOT NULL CHECK (price > 0),
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'allotted', 'released')),
  resolved_on date,
  trade_id bigint UNIQUE REFERENCES trades (id),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (resolved_on >= applied_on),
  CHECK ((status = 'applied') = (resolved_on IS NULL)),
  CHECK ((status = 'allotted') = (trade_id IS NOT NULL))
);

CREATE INDEX ipos_account_idx ON ipos (account_id);

CREATE TABLE option_positions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  underlying text NOT NULL CHECK (btrim(underlying) <> ''),
  option_type text NOT NULL CHECK (option_type IN ('call', 'put')),
  side text NOT NULL CHECK (side IN ('bought', 'written')),
  strike numeric(18, 4) NOT NULL CHECK (strike > 0),
  expiry date NOT NULL,
  lot_size bigint NOT NULL CHECK (lot_size > 0),
  lots bigint NOT NULL CHECK (lots > 0),
  opened_on date NOT NULL,
  open_premium numeric(18, 4) NOT NULL CHECK (open_premium > 0),
  open_charges bigint NOT NULL DEFAULT 0 CHECK (open_charges >= 0),
  outcome text CHECK (outcome IN ('squared_off', 'expired')),
  closed_on date,
  close_premium numeric(18, 4) CHECK (close_premium >= 0),
  close_charges bigint NOT NULL DEFAULT 0 CHECK (close_charges >= 0),
  account_id bigint REFERENCES accounts (id),
  open_transaction_id bigint UNIQUE REFERENCES transactions (id) DEFERRABLE INITIALLY DEFERRED,
  close_transaction_id bigint UNIQUE REFERENCES transactions (id) DEFERRABLE INITIALLY DEFERRED,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (opened_on <= expiry),
  CHECK (closed_on >= opened_on),
  CHECK (
    (closed_on IS NULL) = (close_premium IS NULL)
    AND (closed_on IS NULL) = (outcome IS NULL)
  )
);

CREATE INDEX option_positions_account_idx ON option_positions (account_id);

CREATE TABLE option_prices (
  option_id bigint NOT NULL REFERENCES option_positions (id) ON DELETE CASCADE,
  date date NOT NULL,
  price numeric(18, 4) NOT NULL CHECK (price >= 0),
  PRIMARY KEY (option_id, date)
);
