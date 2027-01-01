ALTER TABLE wallets
  ADD COLUMN kind text NOT NULL DEFAULT 'cash' CHECK (kind IN ('cash', 'broker'));

ALTER TABLE trades
  ADD COLUMN wallet_id bigint REFERENCES wallets (id),
  ADD CONSTRAINT trades_source_check CHECK (num_nonnulls(account_id, wallet_id) <= 1);

ALTER TABLE option_positions
  ADD COLUMN wallet_id bigint REFERENCES wallets (id),
  ADD CONSTRAINT option_positions_source_check CHECK (num_nonnulls(account_id, wallet_id) <= 1);

ALTER TABLE transactions
  DROP CONSTRAINT transactions_source_check,
  ADD CONSTRAINT transactions_source_check
    CHECK (
      CASE kind
        WHEN 'expense' THEN num_nonnulls(account_id, wallet_id, bill_id) = 1
        WHEN 'card_payment' THEN num_nonnulls(account_id, wallet_id) = 1 AND bill_id IS NOT NULL
        ELSE num_nonnulls(account_id, wallet_id) = 1 AND bill_id IS NULL
      END
    );

CREATE INDEX trades_wallet_idx ON trades (wallet_id);
CREATE INDEX option_positions_wallet_idx ON option_positions (wallet_id);
