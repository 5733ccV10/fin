package service

import "fin/server/internal/model"

const trendsQuery = `
WITH clock AS (
  SELECT ?::date AS today
),
started AS (
  SELECT LEAST(
    (SELECT min(opening_date) FROM accounts WHERE deleted_at IS NULL),
    (SELECT min(opening_date) FROM wallets WHERE deleted_at IS NULL),
    (SELECT min(opening_date) FROM cards WHERE deleted_at IS NULL),
    (SELECT min(date) FROM loan_entries WHERE deleted_at IS NULL),
    (SELECT min(date) FROM trades WHERE deleted_at IS NULL),
    (SELECT min(opened_on) FROM option_positions WHERE deleted_at IS NULL)
  ) AS day
),
months AS (
  SELECT
    starts.at::date AS month,
    LEAST((starts.at + interval '1 month' - interval '1 day')::date, clock.today) AS day
  FROM clock
  CROSS JOIN started
  CROSS JOIN LATERAL generate_series(
    date_trunc('month', started.day::timestamp), clock.today::timestamp, interval '1 month'
  ) AS starts(at)
)
SELECT
  m.month,
  (
    EXISTS (SELECT 1 FROM accounts WHERE deleted_at IS NULL AND opening_date <= m.day)
    OR EXISTS (SELECT 1 FROM wallets WHERE deleted_at IS NULL AND opening_date <= m.day)
  ) AS tracked,
  (
    (SELECT COALESCE(sum(opening_balance), 0) FROM accounts WHERE deleted_at IS NULL AND opening_date <= m.day)
    + (SELECT COALESCE(sum(amount), 0) FROM account_entries WHERE date <= m.day)
  )::bigint AS accounts,
  (
    (SELECT COALESCE(sum(opening_balance), 0) FROM wallets WHERE deleted_at IS NULL AND opening_date <= m.day)
    + (SELECT COALESCE(sum(amount), 0) FROM wallet_entries WHERE date <= m.day)
  )::bigint AS wallets,
  held.stocks,
  held.mutual_funds,
  (
    SELECT COALESCE(sum(
      round(p.lot_size * p.lots * COALESCE(q.price, p.open_premium) * 100)
      * CASE p.side WHEN 'written' THEN -1 ELSE 1 END
    ), 0)
    FROM option_positions p
    LEFT JOIN LATERAL (
      SELECT price FROM option_prices
      WHERE option_id = p.id AND date <= m.day
      ORDER BY date DESC LIMIT 1
    ) q ON true
    WHERE p.deleted_at IS NULL AND p.opened_on <= m.day AND (p.closed_on IS NULL OR p.closed_on > m.day)
  )::bigint AS options,
  (
    SELECT COALESCE(sum(CASE kind WHEN 'lent' THEN amount ELSE -amount END), 0)
    FROM loan_entries WHERE deleted_at IS NULL AND date <= m.day
  )::bigint AS loans,
  (
    (
      SELECT COALESCE(sum(b.opening_amount), 0)
      FROM card_bills b
      JOIN cards c ON c.id = b.card_id
      WHERE c.deleted_at IS NULL AND c.opening_date <= m.day
    )
    + (
      SELECT COALESCE(sum(CASE kind WHEN 'expense' THEN amount ELSE -amount END), 0)
      FROM transactions WHERE deleted_at IS NULL AND bill_id IS NOT NULL AND date <= m.day
    )
  )::bigint AS cards,
  flow.income,
  flow.spending
FROM months m
CROSS JOIN LATERAL (
  SELECT
    COALESCE(sum(round(owned.quantity * latest.price * 100)) FILTER (WHERE i.kind = 'stock'), 0)::bigint AS stocks,
    COALESCE(sum(round(owned.quantity * latest.price * 100)) FILTER (WHERE i.kind = 'mutual_fund'), 0)::bigint AS mutual_funds
  FROM (
    SELECT instrument_id, sum(CASE side WHEN 'buy' THEN quantity ELSE -quantity END) AS quantity
    FROM trades
    WHERE deleted_at IS NULL AND date <= m.day
    GROUP BY instrument_id
  ) owned
  JOIN instruments i ON i.id = owned.instrument_id
  CROSS JOIN LATERAL (
    SELECT price FROM (
      SELECT date, price, false AS opening, 1 AS entered, 0 AS id FROM prices
      WHERE instrument_id = owned.instrument_id AND date <= m.day
      UNION ALL
      SELECT date, price, opening, 0 AS entered, id FROM trades
      WHERE instrument_id = owned.instrument_id AND date <= m.day AND price > 0 AND deleted_at IS NULL
    ) known
    ORDER BY opening, date DESC, entered DESC, id DESC
    LIMIT 1
  ) latest
) held
CROSS JOIN LATERAL (
  SELECT
    (
      SELECT COALESCE(sum(amount), 0) FROM transactions
      WHERE deleted_at IS NULL AND kind = 'income' AND date BETWEEN m.month AND m.day
    )::bigint AS income,
    (
      SELECT COALESCE(sum(amount), 0) FROM spending_entries
      WHERE date BETWEEN m.month AND m.day
    )::bigint AS spending
) flow
ORDER BY m.month`

type TrendMonth struct {
	Month       model.Date `json:"month"`
	Tracked     bool       `json:"tracked"`
	Accounts    int64      `json:"accounts"`
	Wallets     int64      `json:"wallets"`
	Stocks      int64      `json:"stocks"`
	MutualFunds int64      `json:"mutualFunds"`
	Options     int64      `json:"options"`
	Loans       int64      `json:"loans"`
	Cards       int64      `json:"cards"`
	NetWorth    int64      `json:"netWorth" gorm:"-"`
	Income      int64      `json:"income"`
	Spending    int64      `json:"spending"`
}

func (s *Service) Trends() ([]TrendMonth, error) {
	months := []TrendMonth{}
	if err := s.db.Raw(trendsQuery, s.Today()).Scan(&months).Error; err != nil {
		return nil, err
	}
	for i := range months {
		month := &months[i]
		month.NetWorth = month.Accounts + month.Wallets + month.Stocks + month.MutualFunds +
			month.Options + month.Loans - month.Cards
	}
	return months, nil
}
