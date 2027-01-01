package service

import (
	"strings"

	"gorm.io/gorm"

	"fin/server/internal/model"
)

const (
	methodBank = "bank"
	methodCash = "cash"
	methodCard = "card"
)

const transactionColumns = `
t.*,
a.name AS account_name,
w.name AS wallet_name,
b.name AS to_account_name,
v.name AS to_wallet_name,
c.name AS category_name,
card.id AS card_id,
card.name AS card_name,
bill.statement_date AS statement_date`

type TransactionInput struct {
	Kind        string     `json:"kind"`
	Date        model.Date `json:"date"`
	Amount      int64      `json:"amount"`
	AccountID   *int64     `json:"accountId"`
	WalletID    *int64     `json:"walletId"`
	ToAccountID *int64     `json:"toAccountId"`
	ToWalletID  *int64     `json:"toWalletId"`
	CardID      *int64     `json:"cardId"`
	BillID      *int64     `json:"billId"`
	CategoryID  *int64     `json:"categoryId"`
	Note        string     `json:"note"`
}

type TransactionFilter struct {
	From       model.Date
	To         model.Date
	AccountID  int64
	WalletID   int64
	CardID     int64
	BillID     int64
	CategoryID int64
	Kind       string
	Method     string
	Text       string
	Limit      int
	Offset     int
}

type TransactionView struct {
	model.Transaction
	AccountName   *string     `json:"accountName"`
	WalletName    *string     `json:"walletName"`
	ToAccountName *string     `json:"toAccountName"`
	ToWalletName  *string     `json:"toWalletName"`
	CategoryName  *string     `json:"categoryName"`
	CardID        *int64      `json:"cardId"`
	CardName      *string     `json:"cardName"`
	StatementDate *model.Date `json:"statementDate"`
}

type TransactionPage struct {
	Items []TransactionView `json:"items"`
	Total int64             `json:"total"`
}

func (s *Service) Transactions(filter TransactionFilter) (TransactionPage, error) {
	page := TransactionPage{Items: []TransactionView{}}

	query := s.db.Table("transactions AS t").
		Joins("LEFT JOIN accounts a ON a.id = t.account_id").
		Joins("LEFT JOIN accounts b ON b.id = t.to_account_id").
		Joins("LEFT JOIN wallets w ON w.id = t.wallet_id").
		Joins("LEFT JOIN wallets v ON v.id = t.to_wallet_id").
		Joins("LEFT JOIN categories c ON c.id = t.category_id").
		Joins("LEFT JOIN card_bills bill ON bill.id = t.bill_id").
		Joins("LEFT JOIN cards card ON card.id = bill.card_id")
	if filter.From != "" {
		query = query.Where("t.date >= ?", filter.From)
	}
	if filter.To != "" {
		query = query.Where("t.date <= ?", filter.To)
	}
	if filter.AccountID != 0 {
		query = query.Where("(t.account_id = ? OR t.to_account_id = ?)", filter.AccountID, filter.AccountID)
	}
	if filter.WalletID != 0 {
		query = query.Where("(t.wallet_id = ? OR t.to_wallet_id = ?)", filter.WalletID, filter.WalletID)
	}
	if filter.CardID != 0 {
		query = query.Where("card.id = ?", filter.CardID)
	}
	if filter.BillID != 0 {
		query = query.Where("t.bill_id = ?", filter.BillID)
	}
	switch filter.Method {
	case "":
	case methodBank:
		query = query.Where("t.kind IN (?, ?) AND t.account_id IS NOT NULL", model.KindExpense, model.KindCardPayment)
	case methodCash:
		query = query.Where("t.kind IN (?, ?) AND t.wallet_id IS NOT NULL", model.KindExpense, model.KindCardPayment)
	case methodCard:
		query = query.Where("t.kind = ? AND t.bill_id IS NOT NULL", model.KindExpense)
	default:
		return page, invalid("Choose bank transfer, cash or credit card.")
	}
	if filter.CategoryID != 0 {
		query = query.Where("t.category_id = ?", filter.CategoryID)
	}
	if filter.Kind != "" {
		query = query.Where("t.kind = ?", filter.Kind)
	}
	if text := strings.TrimSpace(filter.Text); text != "" {
		pattern := "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(text) + "%"
		query = query.Where("(t.note ILIKE ? OR c.name ILIKE ?)", pattern, pattern)
	}

	if err := query.Session(&gorm.Session{}).Count(&page.Total).Error; err != nil {
		return page, err
	}
	err := query.Session(&gorm.Session{}).
		Select(transactionColumns).
		Order("t.date DESC, t.id DESC").
		Limit(filter.Limit).
		Offset(filter.Offset).
		Scan(&page.Items).Error
	return page, err
}

func (s *Service) CreateTransaction(in TransactionInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		var entry model.Transaction
		if err := s.fillTransaction(tx, &entry, in); err != nil {
			return err
		}
		return tx.Create(&entry).Error
	})
}

func (s *Service) UpdateTransaction(id int64, in TransactionInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		entry, err := find[model.Transaction](tx.Clauses(forUpdate), id, "transaction")
		if err != nil {
			return err
		}
		if err := checkEditable(entry); err != nil {
			return err
		}
		if entry.Kind == model.KindAdjustment {
			return conflict("An adjustment can't be edited. Delete it and reconcile the balance again.")
		}
		if err := s.fillTransaction(tx, &entry, in); err != nil {
			return err
		}
		return tx.Save(&entry).Error
	})
}

func (s *Service) DeleteTransaction(id int64) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		entry, err := find[model.Transaction](tx.Clauses(forUpdate), id, "transaction")
		if err != nil {
			return err
		}
		if err := checkEditable(entry); err != nil {
			return err
		}
		return tx.Delete(&entry).Error
	})
}

func (s *Service) fillTransaction(tx *gorm.DB, entry *model.Transaction, in TransactionInput) error {
	if err := s.checkPastDate("The date", in.Date); err != nil {
		return err
	}
	if err := checkAmount("The amount", in.Amount); err != nil {
		return err
	}
	note, err := cleanNote(in.Note)
	if err != nil {
		return err
	}

	from := place{AccountID: in.AccountID, WalletID: in.WalletID}
	byCard := in.Kind == model.KindExpense && in.CardID != nil
	if byCard && !from.empty() {
		return invalid("Choose one way to pay: an account, a wallet or a card.")
	}
	if !byCard {
		if err := usablePlace(tx, from, in.Date); err != nil {
			return err
		}
	}

	var to place
	var category, bill *int64
	switch in.Kind {
	case model.KindTransfer:
		to = place{AccountID: in.ToAccountID, WalletID: in.ToWalletID}
		if to.same(from) {
			return invalid("From and To can't be the same.")
		}
		if err := usablePlace(tx, to, in.Date); err != nil {
			return err
		}
	case model.KindExpense, model.KindIncome:
		if err := checkCategory(tx, *entry, in); err != nil {
			return err
		}
		category = in.CategoryID
		if byCard {
			bill, err = billForExpense(tx, *entry, *in.CardID, in.Date)
			if err != nil {
				return err
			}
		}
	case model.KindCardPayment:
		if err := checkBillPayment(tx, *entry, idOrZero(in.BillID), in.Amount); err != nil {
			return err
		}
		bill = in.BillID
	default:
		return invalid("Choose expense, income, transfer or card payment.")
	}

	entry.Kind = in.Kind
	entry.Date = in.Date
	entry.Amount = in.Amount
	entry.AccountID = from.AccountID
	entry.WalletID = from.WalletID
	entry.ToAccountID = to.AccountID
	entry.ToWalletID = to.WalletID
	entry.CategoryID = category
	entry.BillID = bill
	entry.Note = note
	return nil
}

func checkCategory(tx *gorm.DB, entry model.Transaction, in TransactionInput) error {
	if in.CategoryID == nil {
		return invalid("Choose a category.")
	}
	chosen, err := find[model.Category](tx, *in.CategoryID, "category")
	if err != nil {
		return err
	}
	if chosen.Kind != in.Kind {
		return invalid("%s isn't a category for this type of transaction.", chosen.Name)
	}
	unchanged := entry.CategoryID != nil && *entry.CategoryID == chosen.ID
	if chosen.Archived && !unchanged {
		return conflict("%s is archived.", chosen.Name)
	}
	return nil
}

func idOrZero(id *int64) int64 {
	if id == nil {
		return 0
	}
	return *id
}

func checkEditable(entry model.Transaction) error {
	switch entry.Kind {
	case model.KindInvestment:
		return conflict("This belongs to an investment. Change it from the Investments page.")
	case model.KindLoan:
		return conflict("This belongs to a loan. Change it from the Loans page.")
	}
	return nil
}
