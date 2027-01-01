ALTER TABLE accounts
  DROP CONSTRAINT accounts_kind_check,
  ADD CONSTRAINT accounts_kind_check CHECK (kind IN ('bank', 'cash'));

CREATE TABLE cards (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  statement_day integer NOT NULL CHECK (statement_day BETWEEN 1 AND 31),
  due_day integer NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  opening_date date NOT NULL,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX cards_name_key ON cards (lower(name));

CREATE TABLE card_bills (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  card_id bigint NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
  statement_date date NOT NULL,
  due_date date NOT NULL,
  opening_amount bigint NOT NULL DEFAULT 0 CHECK (opening_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (card_id, statement_date),
  CHECK (due_date >= statement_date)
);

ALTER TABLE transactions
  ALTER COLUMN account_id DROP NOT NULL,
  ADD COLUMN bill_id bigint REFERENCES card_bills (id),
  DROP CONSTRAINT transactions_kind_check,
  DROP CONSTRAINT transactions_transfer_check,
  ADD CONSTRAINT transactions_kind_check
    CHECK (kind IN ('expense', 'income', 'transfer', 'adjustment', 'investment', 'loan', 'card_payment')),
  ADD CONSTRAINT transactions_transfer_check
    CHECK (
      (kind = 'transfer') = (to_account_id IS NOT NULL)
      AND (to_account_id IS NULL OR to_account_id <> account_id)
    ),
  ADD CONSTRAINT transactions_source_check
    CHECK (
      CASE kind
        WHEN 'expense' THEN num_nonnulls(account_id, bill_id) = 1
        WHEN 'card_payment' THEN num_nonnulls(account_id, bill_id) = 2
        ELSE account_id IS NOT NULL AND bill_id IS NULL
      END
    );

CREATE INDEX transactions_bill_idx ON transactions (bill_id);

CREATE OR REPLACE VIEW account_entries AS
SELECT
  id AS transaction_id,
  account_id,
  date,
  CASE WHEN kind IN ('expense', 'transfer', 'card_payment') THEN -amount ELSE amount END AS amount
FROM transactions
WHERE account_id IS NOT NULL
UNION ALL
SELECT id, to_account_id, date, amount
FROM transactions
WHERE kind = 'transfer';
