CREATE TABLE wallets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  opening_balance bigint NOT NULL,
  opening_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX wallets_name_key ON wallets (lower(name));

ALTER TABLE transactions
  ADD COLUMN wallet_id bigint REFERENCES wallets (id),
  ADD COLUMN to_wallet_id bigint REFERENCES wallets (id),
  DROP CONSTRAINT transactions_transfer_check,
  DROP CONSTRAINT transactions_source_check;

ALTER TABLE loan_entries
  ADD COLUMN wallet_id bigint REFERENCES wallets (id);

INSERT INTO wallets (name, opening_balance, opening_date)
SELECT name, opening_balance, opening_date
FROM accounts
WHERE kind = 'cash';

UPDATE transactions t
SET wallet_id = w.id, account_id = NULL
FROM accounts a
JOIN wallets w ON lower(w.name) = lower(a.name)
WHERE a.kind = 'cash' AND t.account_id = a.id;

UPDATE transactions t
SET to_wallet_id = w.id, to_account_id = NULL
FROM accounts a
JOIN wallets w ON lower(w.name) = lower(a.name)
WHERE a.kind = 'cash' AND t.to_account_id = a.id;

UPDATE loan_entries l
SET wallet_id = w.id, account_id = NULL
FROM accounts a
JOIN wallets w ON lower(w.name) = lower(a.name)
WHERE a.kind = 'cash' AND l.account_id = a.id;

DELETE FROM accounts WHERE kind = 'cash';

ALTER TABLE accounts DROP COLUMN kind;

ALTER TABLE transactions
  ADD CONSTRAINT transactions_transfer_check
    CHECK (
      num_nonnulls(to_account_id, to_wallet_id) = CASE kind WHEN 'transfer' THEN 1 ELSE 0 END
      AND (to_account_id = account_id) IS NOT TRUE
      AND (to_wallet_id = wallet_id) IS NOT TRUE
    ),
  ADD CONSTRAINT transactions_source_check
    CHECK (
      CASE kind
        WHEN 'expense' THEN num_nonnulls(account_id, wallet_id, bill_id) = 1
        WHEN 'card_payment' THEN num_nonnulls(account_id, wallet_id) = 1 AND bill_id IS NOT NULL
        WHEN 'investment' THEN account_id IS NOT NULL AND num_nonnulls(wallet_id, bill_id) = 0
        ELSE num_nonnulls(account_id, wallet_id) = 1 AND bill_id IS NULL
      END
    );

ALTER TABLE loan_entries
  ADD CONSTRAINT loan_entries_source_check CHECK (num_nonnulls(account_id, wallet_id) <= 1);

CREATE INDEX transactions_wallet_idx ON transactions (wallet_id);
CREATE INDEX transactions_to_wallet_idx ON transactions (to_wallet_id);
CREATE INDEX loan_entries_wallet_idx ON loan_entries (wallet_id);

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
WHERE to_account_id IS NOT NULL;

CREATE VIEW wallet_entries AS
SELECT
  id AS transaction_id,
  wallet_id,
  date,
  CASE WHEN kind IN ('expense', 'transfer', 'card_payment') THEN -amount ELSE amount END AS amount
FROM transactions
WHERE wallet_id IS NOT NULL
UNION ALL
SELECT id, to_wallet_id, date, amount
FROM transactions
WHERE to_wallet_id IS NOT NULL;
