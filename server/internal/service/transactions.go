package service

import (
	"strings"

	"gorm.io/gorm"

	"fin/server/internal/model"
)

const transactionColumns = "t.*, a.name AS account_name, b.name AS to_account_name, c.name AS category_name"

type TransactionInput struct {
	Kind        string     `json:"kind"`
	Date        model.Date `json:"date"`
	Amount      int64      `json:"amount"`
	AccountID   int64      `json:"accountId"`
	ToAccountID *int64     `json:"toAccountId"`
	CategoryID  *int64     `json:"categoryId"`
	Note        string     `json:"note"`
}

type TransactionFilter struct {
	From       model.Date
	To         model.Date
	AccountID  int64
	CategoryID int64
	Kind       string
	Text       string
	Limit      int
	Offset     int
}

type TransactionView struct {
	model.Transaction
	AccountName   string  `json:"accountName"`
	ToAccountName *string `json:"toAccountName"`
	CategoryName  *string `json:"categoryName"`
}

type TransactionPage struct {
	Items []TransactionView `json:"items"`
	Total int64             `json:"total"`
}

func (s *Service) Transactions(filter TransactionFilter) (TransactionPage, error) {
	page := TransactionPage{Items: []TransactionView{}}

	query := s.db.Table("transactions AS t").
		Joins("JOIN accounts a ON a.id = t.account_id").
		Joins("LEFT JOIN accounts b ON b.id = t.to_account_id").
		Joins("LEFT JOIN categories c ON c.id = t.category_id")
	if filter.From != "" {
		query = query.Where("t.date >= ?", filter.From)
	}
	if filter.To != "" {
		query = query.Where("t.date <= ?", filter.To)
	}
	if filter.AccountID != 0 {
		query = query.Where("(t.account_id = ? OR t.to_account_id = ?)", filter.AccountID, filter.AccountID)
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
			return conflict("An adjustment can't be edited. Delete it and reconcile the account again.")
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
	if err := usableAccount(tx, in.AccountID, in.Date); err != nil {
		return err
	}

	var toAccount, category *int64
	switch in.Kind {
	case model.KindTransfer:
		if in.ToAccountID == nil {
			return invalid("Choose the account the money went to.")
		}
		if *in.ToAccountID == in.AccountID {
			return invalid("Choose two different accounts.")
		}
		if err := usableAccount(tx, *in.ToAccountID, in.Date); err != nil {
			return err
		}
		toAccount = in.ToAccountID
	case model.KindExpense, model.KindIncome:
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
		category = in.CategoryID
	default:
		return invalid("Choose expense, income or transfer.")
	}

	entry.Kind = in.Kind
	entry.Date = in.Date
	entry.Amount = in.Amount
	entry.AccountID = in.AccountID
	entry.ToAccountID = toAccount
	entry.CategoryID = category
	entry.Note = note
	return nil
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

func (s *Service) syncCash(tx *gorm.DB, kind string, current, accountID *int64, date model.Date, amount int64, note string) (*int64, error) {
	if accountID != nil {
		if err := usableAccount(tx, *accountID, date); err != nil {
			return nil, err
		}
	}
	if accountID == nil || amount == 0 {
		return nil, removeCash(tx, current)
	}

	entry := model.Transaction{Kind: kind}
	if current != nil {
		existing, err := find[model.Transaction](tx, *current, "transaction")
		if err != nil {
			return nil, err
		}
		entry = existing
	}
	entry.Date = date
	entry.Amount = amount
	entry.AccountID = *accountID
	entry.Note = note
	if err := tx.Save(&entry).Error; err != nil {
		return nil, err
	}
	return &entry.ID, nil
}

func removeCash(tx *gorm.DB, id *int64) error {
	if id == nil {
		return nil
	}
	return tx.Delete(&model.Transaction{}, *id).Error
}
