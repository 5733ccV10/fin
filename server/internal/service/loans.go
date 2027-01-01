package service

import (
	"cmp"
	"slices"
	"strings"

	"gorm.io/gorm"

	"fin/server/internal/model"
)

const loanOrder = "date, kind, id"

type LoanInput struct {
	Name      string     `json:"name"`
	Kind      string     `json:"kind"`
	Date      model.Date `json:"date"`
	Amount    int64      `json:"amount"`
	AccountID *int64     `json:"accountId"`
	WalletID  *int64     `json:"walletId"`
	Note      string     `json:"note"`
}

type BorrowerInput struct {
	Name string `json:"name"`
}

type LoanEntryView struct {
	model.LoanEntry
	AccountName *string `json:"accountName"`
	WalletName  *string `json:"walletName"`
	Outstanding int64   `json:"outstanding" gorm:"-"`
}

type BorrowerView struct {
	model.Borrower
	Lent        int64           `json:"lent"`
	Repaid      int64           `json:"repaid"`
	Outstanding int64           `json:"outstanding"`
	Entries     []LoanEntryView `json:"entries"`
}

func (s *Service) Loans() ([]BorrowerView, error) {
	var borrowers []model.Borrower
	if err := s.db.Order("lower(name)").Find(&borrowers).Error; err != nil {
		return nil, err
	}

	var entries []LoanEntryView
	err := s.db.Raw(`
SELECT
  l.*,
  (SELECT a.name FROM accounts a WHERE a.id = l.account_id) AS account_name,
  (SELECT w.name FROM wallets w WHERE w.id = l.wallet_id) AS wallet_name
FROM loan_entries l
WHERE l.deleted_at IS NULL
ORDER BY ` + loanOrder).Scan(&entries).Error
	if err != nil {
		return nil, err
	}
	byBorrower := map[int64][]LoanEntryView{}
	for _, entry := range entries {
		byBorrower[entry.BorrowerID] = append(byBorrower[entry.BorrowerID], entry)
	}

	views := make([]BorrowerView, 0, len(borrowers))
	for _, borrower := range borrowers {
		if len(byBorrower[borrower.ID]) > 0 {
			views = append(views, describeBorrower(borrower, byBorrower[borrower.ID]))
		}
	}
	slices.SortStableFunc(views, func(a, b BorrowerView) int {
		return cmp.Compare(b.Outstanding, a.Outstanding)
	})
	return views, nil
}

func (s *Service) CreateLoan(in LoanInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		borrower, err := findOrCreateBorrower(tx, in.Name)
		if err != nil {
			return err
		}
		var entry model.LoanEntry
		return s.saveLoan(tx, &entry, borrower, in)
	})
}

func (s *Service) UpdateLoan(id int64, in LoanInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		entry, err := find[model.LoanEntry](tx.Clauses(forUpdate), id, "loan entry")
		if err != nil {
			return err
		}
		borrower, err := find[model.Borrower](tx.Clauses(forUpdate), entry.BorrowerID, "person")
		if err != nil {
			return err
		}
		return s.saveLoan(tx, &entry, borrower, in)
	})
}

func (s *Service) DeleteLoan(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		return removeLoan(tx, id)
	})
}

func removeLoan(tx *gorm.DB, id int64) (model.Deletion, error) {
	entry, err := find[model.LoanEntry](tx.Clauses(forUpdate), id, "loan entry")
	if err != nil {
		return model.Deletion{}, err
	}
	borrower, err := find[model.Borrower](tx.Clauses(forUpdate), entry.BorrowerID, "person")
	if err != nil {
		return model.Deletion{}, err
	}
	if err := tx.Delete(&model.LoanEntry{}, entry.ID).Error; err != nil {
		return model.Deletion{}, err
	}
	if err := removeCash(tx, entry.TransactionID); err != nil {
		return model.Deletion{}, err
	}
	return model.Deletion{
		Kind:   model.DeletedLoan,
		Label:  loanSummary(entry, borrower.Name),
		Date:   &entry.Date,
		Amount: &entry.Amount,
	}, checkLoans(tx, borrower)
}

func (s *Service) RenameBorrower(id int64, in BorrowerInput) error {
	name, err := cleanName("The name", in.Name)
	if err != nil {
		return err
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		borrower, err := find[model.Borrower](tx.Clauses(forUpdate), id, "person")
		if err != nil {
			return err
		}
		borrower.Name = name
		if err := tx.Save(&borrower).Error; err != nil {
			return err
		}

		var entries []model.LoanEntry
		err = tx.Unscoped().Where("borrower_id = ? AND transaction_id IS NOT NULL", id).Find(&entries).Error
		if err != nil {
			return err
		}
		for _, entry := range entries {
			err := tx.Unscoped().Model(&model.Transaction{}).
				Where("id = ?", *entry.TransactionID).
				Update("note", loanSummary(entry, name)).Error
			if err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Service) saveLoan(tx *gorm.DB, entry *model.LoanEntry, borrower model.Borrower, in LoanInput) error {
	if in.Kind != model.LoanLent && in.Kind != model.LoanRepaid {
		return invalid("Choose lent or paid back.")
	}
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

	entry.BorrowerID = borrower.ID
	entry.Kind = in.Kind
	entry.Date = in.Date
	entry.Amount = in.Amount
	entry.AccountID = in.AccountID
	entry.WalletID = in.WalletID
	entry.Note = note

	from := place{AccountID: in.AccountID, WalletID: in.WalletID}
	if err := checkNotBroker(tx, from); err != nil {
		return err
	}
	cash := in.Amount
	if in.Kind == model.LoanLent {
		cash = -in.Amount
	}
	entry.TransactionID, err = s.syncCash(
		tx, model.KindLoan, entry.TransactionID, from,
		in.Date, cash, loanSummary(*entry, borrower.Name))
	if err != nil {
		return err
	}
	if err := tx.Save(entry).Error; err != nil {
		return err
	}
	return checkLoans(tx, borrower)
}

func describeBorrower(borrower model.Borrower, entries []LoanEntryView) BorrowerView {
	view := BorrowerView{Borrower: borrower, Entries: []LoanEntryView{}}
	for _, entry := range entries {
		if entry.Kind == model.LoanLent {
			view.Lent += entry.Amount
		} else {
			view.Repaid += entry.Amount
		}
		view.Outstanding = view.Lent - view.Repaid
		entry.Outstanding = view.Outstanding
		view.Entries = append(view.Entries, entry)
	}
	slices.Reverse(view.Entries)
	return view
}

func checkLoans(tx *gorm.DB, borrower model.Borrower) error {
	var entries []model.LoanEntry
	if err := tx.Where("borrower_id = ?", borrower.ID).Order(loanOrder).Find(&entries).Error; err != nil {
		return err
	}
	return checkRepayments(entries, borrower.Name)
}

func checkRepayments(entries []model.LoanEntry, name string) error {
	var outstanding int64
	for _, entry := range entries {
		if entry.Kind == model.LoanLent {
			outstanding += entry.Amount
			continue
		}
		outstanding -= entry.Amount
		if outstanding < 0 {
			return invalid("On %s, %s would have paid back more than they owed. Record anything extra as income.", entry.Date, name)
		}
	}
	return nil
}

func loanSummary(entry model.LoanEntry, name string) string {
	summary := "Lent to " + name
	if entry.Kind == model.LoanRepaid {
		summary = "Paid back by " + name
	}
	if entry.Note != "" {
		summary += ": " + entry.Note
	}
	return summary
}

func findOrCreateBorrower(tx *gorm.DB, value string) (model.Borrower, error) {
	name, err := cleanName("The name", value)
	if err != nil {
		return model.Borrower{}, err
	}
	var matches []model.Borrower
	err = tx.Clauses(forUpdate).Where("lower(name) = ?", strings.ToLower(name)).Limit(1).Find(&matches).Error
	if err != nil {
		return model.Borrower{}, err
	}
	if len(matches) > 0 {
		return matches[0], nil
	}
	borrower := model.Borrower{Name: name}
	err = tx.Create(&borrower).Error
	return borrower, err
}
