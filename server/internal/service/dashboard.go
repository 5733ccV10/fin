package service

type CategoryTotal struct {
	CategoryID int64  `json:"categoryId"`
	Name       string `json:"name"`
	Amount     int64  `json:"amount"`
}

type Dashboard struct {
	NetWorth           int64             `json:"netWorth"`
	AccountsTotal      int64             `json:"accountsTotal"`
	WalletsTotal       int64             `json:"walletsTotal"`
	InvestmentsTotal   int64             `json:"investmentsTotal"`
	LoansTotal         int64             `json:"loansTotal"`
	Borrowers          int               `json:"borrowers"`
	CardsTotal         int64             `json:"cardsTotal"`
	Income             int64             `json:"income"`
	Spending           int64             `json:"spending"`
	SpendingByCategory []CategoryTotal   `json:"spendingByCategory"`
	Accounts           []AccountView     `json:"accounts"`
	Wallets            []WalletView      `json:"wallets"`
	Recent             []TransactionView `json:"recent"`
	PendingInstalments int64             `json:"pendingInstalments"`
	OpenIpos           int64             `json:"openIpos"`
	ExpiredOptions     int64             `json:"expiredOptions"`
}

type monthTotals struct {
	Income   int64
	Spending int64
}

type pendingCounts struct {
	Instalments int64
	Ipos        int64
	Options     int64
}

func (s *Service) Dashboard() (Dashboard, error) {
	today := s.Today()
	start := monthStart(today)
	dashboard := Dashboard{SpendingByCategory: []CategoryTotal{}}

	accounts, err := s.Accounts()
	if err != nil {
		return dashboard, err
	}
	dashboard.Accounts = accounts
	for _, account := range accounts {
		dashboard.AccountsTotal += account.Balance
	}
	wallets, err := s.Wallets()
	if err != nil {
		return dashboard, err
	}
	dashboard.Wallets = wallets
	for _, wallet := range wallets {
		dashboard.WalletsTotal += wallet.Balance
	}

	holdings, err := s.Holdings()
	if err != nil {
		return dashboard, err
	}
	for _, holding := range holdings {
		dashboard.InvestmentsTotal += holding.Value
	}
	options, err := s.Options()
	if err != nil {
		return dashboard, err
	}
	for _, option := range options {
		dashboard.InvestmentsTotal += option.Value
	}
	loans, err := s.Loans()
	if err != nil {
		return dashboard, err
	}
	for _, borrower := range loans {
		dashboard.LoansTotal += borrower.Outstanding
		if borrower.Outstanding > 0 {
			dashboard.Borrowers++
		}
	}
	cards, err := s.Cards()
	if err != nil {
		return dashboard, err
	}
	for _, card := range cards {
		dashboard.CardsTotal += card.Owed
	}
	dashboard.NetWorth = dashboard.AccountsTotal + dashboard.WalletsTotal +
		dashboard.InvestmentsTotal + dashboard.LoansTotal - dashboard.CardsTotal

	var totals monthTotals
	err = s.db.Raw(`
SELECT
  COALESCE(sum(amount) FILTER (WHERE kind = 'income'), 0)::bigint AS income,
  COALESCE(sum(amount) FILTER (WHERE kind = 'expense'), 0)::bigint AS spending
FROM transactions
WHERE date BETWEEN ? AND ?`, start, today).Scan(&totals).Error
	if err != nil {
		return dashboard, err
	}
	dashboard.Income = totals.Income
	dashboard.Spending = totals.Spending

	err = s.db.Raw(`
SELECT c.id AS category_id, c.name, sum(t.amount)::bigint AS amount
FROM transactions t
JOIN categories c ON c.id = t.category_id
WHERE t.kind = 'expense' AND t.date BETWEEN ? AND ?
GROUP BY c.id, c.name
ORDER BY sum(t.amount) DESC, c.name`, start, today).Scan(&dashboard.SpendingByCategory).Error
	if err != nil {
		return dashboard, err
	}

	recent, err := s.Transactions(TransactionFilter{Limit: 8})
	if err != nil {
		return dashboard, err
	}
	dashboard.Recent = recent.Items

	var pending pendingCounts
	err = s.db.Raw(`
SELECT
  (SELECT count(*) FROM sip_instalments WHERE trade_id IS NULL AND NOT skipped) AS instalments,
  (SELECT count(*) FROM ipos WHERE status = 'applied') AS ipos,
  (SELECT count(*) FROM option_positions WHERE closed_on IS NULL AND expiry <= ?) AS options`, today).Scan(&pending).Error
	dashboard.PendingInstalments = pending.Instalments
	dashboard.OpenIpos = pending.Ipos
	dashboard.ExpiredOptions = pending.Options
	return dashboard, err
}
