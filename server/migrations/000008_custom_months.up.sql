ALTER TABLE recurring_bills
  DROP CONSTRAINT recurring_bills_months_check,
  ADD CONSTRAINT recurring_bills_months_check CHECK (months BETWEEN 1 AND 60);

ALTER TABLE transactions
  DROP CONSTRAINT transactions_spread_check,
  ADD CONSTRAINT transactions_spread_check CHECK (
    spread_months BETWEEN 1 AND 60 AND (spread_months = 1 OR kind = 'expense')
  );
