ALTER TABLE recurring_bills
  ADD COLUMN spread boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT recurring_bills_spread_check CHECK (NOT spread OR months > 1);

ALTER TABLE transactions
  ADD COLUMN spread_months integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT transactions_spread_check CHECK (
    spread_months BETWEEN 1 AND 12 AND (spread_months = 1 OR kind = 'expense')
  );

CREATE VIEW spending_entries AS
SELECT
  t.id AS transaction_id,
  t.category_id,
  t.date AS paid_on,
  GREATEST(
    t.date,
    (date_trunc('month', t.date::timestamp) + part.number * interval '1 month')::date
  ) AS date,
  (
    t.amount * (part.number + 1) / t.spread_months - t.amount * part.number / t.spread_months
  )::bigint AS amount
FROM transactions t
CROSS JOIN LATERAL generate_series(0, t.spread_months - 1) AS part(number)
WHERE t.kind = 'expense' AND t.deleted_at IS NULL;
