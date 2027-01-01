ALTER TABLE trades
  ADD COLUMN opening boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT trades_opening_check
    CHECK (NOT opening OR (side = 'buy' AND num_nonnulls(account_id, wallet_id) = 0));

CREATE TABLE sip_changes (
  sip_id bigint NOT NULL REFERENCES sips (id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  amount bigint NOT NULL CHECK (amount > 0),
  PRIMARY KEY (sip_id, month)
);

CREATE TABLE listings (
  kind text NOT NULL CHECK (kind IN ('stock', 'mutual_fund')),
  code text NOT NULL CHECK (btrim(code) <> ''),
  name text NOT NULL,
  date date NOT NULL,
  price numeric(18, 4) NOT NULL CHECK (price > 0),
  PRIMARY KEY (kind, code)
);

CREATE TABLE price_downloads (
  kind text PRIMARY KEY CHECK (kind IN ('stock', 'mutual_fund')),
  downloaded_at timestamptz NOT NULL
);

ALTER TABLE instruments ADD COLUMN code text CHECK (btrim(code) <> '');
CREATE UNIQUE INDEX instruments_code_key ON instruments (kind, code);

ALTER TABLE prices ADD COLUMN downloaded boolean NOT NULL DEFAULT false;
