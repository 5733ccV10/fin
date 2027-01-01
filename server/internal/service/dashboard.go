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
	SpendingFromBefore int64             `json:"spendingFromBefore"`
	SpendingByCategory []CategoryTotal   `json:"spendingByCategory"`
	Accounts           []AccountView     `json:"accounts"`
	Wallets            []WalletView      `json:"wallets"`
	Recent             []TransactionView `json:"recent"`
	PendingDues        int64             `json:"pendingDues"`
	PendingInstalments int64             `json:"pendingInstalments"`
	OpenIpos           int64             `json:"openIpos"`
	ExpiredOptions     int64             `json:"expiredOptions"`
}

type monthTotals struct {
	Income     int64
	Spending   int64
	FromBefore int64
}

type pendingCounts struct {
	Dues        int64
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
SELECT earned.income, spent.spending, spent.from_before
FROM (
  SELECT COALESCE(sum(amount), 0)::bigint AS income
  FROM transactions
  WHERE deleted_at IS NULL AND kind = 'income' AND date BETWEEN ? AND ?
) earned
CROSS JOIN (
  SELECT
    COALESCE(sum(amount), 0)::bigint AS spending,
    COALESCE(sum(amount) FILTER (WHERE paid_on < ?), 0)::bigint AS from_before
  FROM spending_entries
  WHERE date BETWEEN ? AND ?
) spent`, start, today, start, start, today).Scan(&totals).Error
	if err != nil {
		return dashboard, err
	}
	dashboard.Income = totals.Income
	dashboard.Spending = totals.Spending
	dashboard.SpendingFromBefore = totals.FromBefore

	err = s.db.Raw(`
SELECT c.id AS category_id, c.name, sum(e.amount)::bigint AS amount
FROM spending_entries e
JOIN categories c ON c.id = e.category_id
WHERE e.date BETWEEN ? AND ?
GROUP BY c.id, c.name
ORDER BY sum(e.amount) DESC, c.name`, start, today).Scan(&dashboard.SpendingByCategory).Error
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
  (
    SELECT count(*) FROM recurring_dues d
    JOIN recurring_bills r ON r.id = d.recurring_id
    WHERE r.deleted_at IS NULL AND NOT d.skipped AND `+dueUnrecorded+`
  ) AS dues,
  (
    SELECT count(*) FROM sip_instalments n
    JOIN sips s ON s.id = n.sip_id
    WHERE s.deleted_at IS NULL AND NOT n.skipped AND `+instalmentUnrecorded+`
  ) AS instalments,
  (SELECT count(*) FROM ipos WHERE deleted_at IS NULL AND status = 'applied') AS ipos,
  (
    SELECT count(*) FROM option_positions
    WHERE deleted_at IS NULL AND closed_on IS NULL AND expiry <= ?
  ) AS options`, today).Scan(&pending).Error
	dashboard.PendingDues = pending.Dues
	dashboard.PendingInstalments = pending.Instalments
	dashboard.OpenIpos = pending.Ipos
	dashboard.ExpiredOptions = pending.Options
	return dashboard, err
}
