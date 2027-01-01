CREATE TABLE deletions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL,
  label text NOT NULL,
  date date,
  amount bigint,
  deleted_at timestamptz NOT NULL UNIQUE
);

ALTER TABLE accounts ADD COLUMN deleted_at timestamptz;
ALTER TABLE wallets ADD COLUMN deleted_at timestamptz;
ALTER TABLE cards ADD COLUMN deleted_at timestamptz;
ALTER TABLE categories ADD COLUMN deleted_at timestamptz;
ALTER TABLE transactions ADD COLUMN deleted_at timestamptz;
ALTER TABLE salaries ADD COLUMN deleted_at timestamptz;
ALTER TABLE recurring_bills ADD COLUMN deleted_at timestamptz;
ALTER TABLE loan_entries ADD COLUMN deleted_at timestamptz;
ALTER TABLE trades ADD COLUMN deleted_at timestamptz;
ALTER TABLE sips ADD COLUMN deleted_at timestamptz;
ALTER TABLE ipos ADD COLUMN deleted_at timestamptz;
ALTER TABLE option_positions ADD COLUMN deleted_at timestamptz;

DROP INDEX accounts_name_key;
DROP INDEX wallets_name_key;
DROP INDEX cards_name_key;
DROP INDEX categories_name_key;
DROP INDEX recurring_bills_name_key;
ALTER TABLE salaries DROP CONSTRAINT salaries_effective_from_key;

CREATE UNIQUE INDEX accounts_name_key ON accounts (lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX wallets_name_key ON wallets (lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX cards_name_key ON cards (lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX categories_name_key ON categories (kind, lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX recurring_bills_name_key ON recurring_bills (lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX salaries_effective_from_key ON salaries (effective_from) WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW account_entries AS
SELECT
  id AS transaction_id,
  account_id,
  date,
  CASE WHEN kind IN ('expense', 'transfer', 'card_payment') THEN -amount ELSE amount END AS amount
FROM transactions
WHERE account_id IS NOT NULL AND deleted_at IS NULL
UNION ALL
SELECT id, to_account_id, date, amount
FROM transactions
WHERE to_account_id IS NOT NULL AND deleted_at IS NULL;

CREATE OR REPLACE VIEW wallet_entries AS
SELECT
  id AS transaction_id,
  wallet_id,
  date,
  CASE WHEN kind IN ('expense', 'transfer', 'card_payment') THEN -amount ELSE amount END AS amount
FROM transactions
WHERE wallet_id IS NOT NULL AND deleted_at IS NULL
UNION ALL
SELECT id, to_wallet_id, date, amount
FROM transactions
WHERE to_wallet_id IS NOT NULL AND deleted_at IS NULL;
