CREATE TABLE recurring_bills (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  amount bigint NOT NULL CHECK (amount > 0),
  months integer NOT NULL CHECK (months IN (1, 3, 6, 12)),
  start_date date NOT NULL,
  end_date date,
  automatic boolean NOT NULL,
  category_id bigint NOT NULL REFERENCES categories (id),
  account_id bigint REFERENCES accounts (id),
  wallet_id bigint REFERENCES wallets (id),
  card_id bigint REFERENCES cards (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CONSTRAINT recurring_bills_source_check CHECK (num_nonnulls(account_id, wallet_id, card_id) = 1)
);

CREATE UNIQUE INDEX recurring_bills_name_key ON recurring_bills (lower(name));
CREATE INDEX recurring_bills_category_idx ON recurring_bills (category_id);
CREATE INDEX recurring_bills_account_idx ON recurring_bills (account_id);
CREATE INDEX recurring_bills_wallet_idx ON recurring_bills (wallet_id);
CREATE INDEX recurring_bills_card_idx ON recurring_bills (card_id);

CREATE TABLE recurring_dues (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recurring_id bigint NOT NULL REFERENCES recurring_bills (id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  due_date date NOT NULL,
  skipped boolean NOT NULL DEFAULT false,
  transaction_id bigint UNIQUE REFERENCES transactions (id) ON DELETE SET NULL,
  UNIQUE (recurring_id, month),
  CHECK (NOT (skipped AND transaction_id IS NOT NULL))
);
