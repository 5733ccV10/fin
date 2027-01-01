ALTER TABLE transactions
  DROP CONSTRAINT transactions_kind_check,
  DROP CONSTRAINT transactions_amount_check,
  ADD CONSTRAINT transactions_kind_check
    CHECK (kind IN ('expense', 'income', 'transfer', 'adjustment', 'investment', 'loan')),
  ADD CONSTRAINT transactions_amount_check
    CHECK (amount > 0 OR (kind IN ('adjustment', 'investment', 'loan') AND amount <> 0));

CREATE TABLE borrowers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX borrowers_name_key ON borrowers (lower(name));

CREATE TABLE loan_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  borrower_id bigint NOT NULL REFERENCES borrowers (id),
  kind text NOT NULL CHECK (kind IN ('lent', 'repaid')),
  date date NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  account_id bigint REFERENCES accounts (id),
  transaction_id bigint UNIQUE REFERENCES transactions (id) DEFERRABLE INITIALLY DEFERRED,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX loan_entries_borrower_idx ON loan_entries (borrower_id, date);
CREATE INDEX loan_entries_account_idx ON loan_entries (account_id);
