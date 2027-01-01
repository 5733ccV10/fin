package service

import (
	"cmp"
	"errors"
	"slices"

	"gorm.io/gorm"

	"fin/server/internal/model"
)

const maxMonths = 60

const dueUnrecorded =`NOT EXISTS (
  SELECT 1 FROM transactions t WHERE t.id = d.transaction_id AND t.deleted_at IS NULL
)`

type RecurringInput struct {
	Name       string      `json:"name"`
	Amount     int64       `json:"amount"`
	Months     int         `json:"months"`
	Spread     bool        `json:"spread"`
	StartDate model.Date  `json:"startDate"`
	EndDate    *model.Date `json:"endDate"`
	Automatic  bool        `json:"automatic"`
	CategoryID int64       `json:"categoryId"`
	AccountID  *int64      `json:"accountId"`
	WalletID   *int64      `json:"walletId"`
	CardID     *int64      `json:"cardId"`
}

type DueInput struct {
	Date      model.Date `json:"date"`
	Amount    int64      `json:"amount"`
	AccountID *int64     `json:"accountId"`
	WalletID  *int64     `json:"walletId"`
	CardID    *int64     `json:"cardId"`
}

type RecurringView struct {
	model.RecurringBill
	CategoryName string      `json:"categoryName"`
	AccountName  *string     `json:"accountName"`
	WalletName   *string     `json:"walletName"`
	CardName     *string     `json:"cardName"`
	NextDue      *model.Date `json:"nextDue" gorm:"-"`
}

type DueView struct {
	model.RecurringDue
	Name         string `json:"name"`
	CategoryName string `json:"categoryName"`
	Amount       int64  `json:"amount"`
	AccountID    *int64 `json:"accountId"`
	WalletID     *int64 `json:"walletId"`
	CardID       *int64 `json:"cardId"`
}

func (s *Service) RecurringBills() ([]RecurringView, error) {
	bills := []RecurringView{}
	err := s.db.Raw(`
SELECT
  r.*,
  c.name AS category_name,
  a.name AS account_name,
  w.name AS wallet_name,
  card.name AS card_name
FROM recurring_bills r
JOIN categories c ON c.id = r.category_id
LEFT JOIN accounts a ON a.id = r.account_id
LEFT JOIN wallets w ON w.id = r.wallet_id
LEFT JOIN cards card ON card.id = r.card_id
WHERE r.deleted_at IS NULL
ORDER BY lower(r.name)`).Scan(&bills).Error
	if err != nil {
		return nil, err
	}

	today := s.Today()
	for i := range bills {
		bills[i].NextDue = billSchedule(bills[i].RecurringBill).after(today)
	}
	slices.SortStableFunc(bills, func(a, b RecurringView) int {
		if a.NextDue == nil || b.NextDue == nil {
			return cmp.Compare(boolRank(a.NextDue == nil), boolRank(b.NextDue == nil))
		}
		return cmp.Compare(*a.NextDue, *b.NextDue)
	})
	return bills, nil
}

func (s *Service) OpenDues() ([]DueView, error) {
	dues := []DueView{}
	err := s.db.Raw(`
SELECT
  d.*,
  r.name,
  c.name AS category_name,
  r.amount,
  r.account_id,
  r.wallet_id,
  r.card_id
FROM recurring_dues d
JOIN recurring_bills r ON r.id = d.recurring_id
JOIN categories c ON c.id = r.category_id
WHERE r.deleted_at IS NULL AND ` + dueUnrecorded + `
ORDER BY d.skipped, d.due_date, lower(r.name)`).Scan(&dues).Error
	return dues, err
}

func (s *Service) CreateRecurring(in RecurringInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		var bill model.RecurringBill
		if err := fillRecurring(tx, &bill, in, in.StartDate); err != nil {
			return err
		}
		if err := tx.Create(&bill).Error; err != nil {
			return err
		}
		return s.addDues(tx, bill, bill.Automatic)
	})
}

func (s *Service) UpdateRecurring(id int64, in RecurringInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		if err := lockDue(tx); err != nil {
			return err
		}
		bill, err := find[model.RecurringBill](tx.Clauses(forUpdate), id, "recurring bill")
		if err != nil {
			return err
		}
		today := s.Today()
		previous := billSchedule(bill).until(today)
		wasSpread := bill.Spread
		if err := fillRecurring(tx, &bill, in, max(in.StartDate, today)); err != nil {
			return err
		}
		if err := tx.Save(&bill).Error; err != nil {
			return err
		}
		if bill.Months > 1 && bill.Spread != wasSpread {
			if err := spreadRecorded(tx, bill); err != nil {
				return err
			}
		}
		if slices.Equal(previous, billSchedule(bill).until(today)) {
			return nil
		}
		err = tx.Exec("DELETE FROM recurring_dues d WHERE d.recurring_id = ? AND NOT d.skipped AND "+dueUnrecorded, id).Error
		if err != nil {
			return err
		}
		return s.addDues(tx, bill, false)
	})
}

func (s *Service) DeleteRecurring(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		bill, err := find[model.RecurringBill](tx.Clauses(forUpdate), id, "recurring bill")
		if err != nil {
			return model.Deletion{}, err
		}
		return model.Deletion{
			Kind:   model.DeletedRecurring,
			Label:  bill.Name,
			Date:   &bill.StartDate,
			Amount: &bill.Amount,
		}, tx.Delete(&bill).Error
	})
}

func (s *Service) RecordDue(id int64, in DueInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		due, err := openDue(tx, id)
		if err != nil {
			return err
		}
		bill, err := find[model.RecurringBill](tx, due.RecurringID, "recurring bill")
		if err != nil {
			return err
		}
		return s.recordDue(tx, due.ID, bill, in)
	})
}

func (s *Service) SkipDue(id int64, in SkipInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		due, err := openDue(tx, id)
		if err != nil {
			return err
		}
		due.Skipped = in.Skipped
		due.TransactionID = nil
		return tx.Save(&due).Error
	})
}

func (s *Service) postRecurring(tx *gorm.DB) error {
	var bills []model.RecurringBill
	if err := tx.Order("id").Find(&bills).Error; err != nil {
		return err
	}
	for _, bill := range bills {
		if err := s.addDues(tx, bill, bill.Automatic); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) addDues(tx *gorm.DB, bill model.RecurringBill, record bool) error {
	for _, due := range billSchedule(bill).until(s.Today()) {
		var added []int64
		err := tx.Raw(`
INSERT INTO recurring_dues (recurring_id, month, due_date) VALUES (?, ?, ?)
ON CONFLICT (recurring_id, month) DO NOTHING
RETURNING id`, bill.ID, due.month, due.date).Scan(&added).Error
		if err != nil {
			return err
		}
		if len(added) == 0 || !record {
			continue
		}
		err = s.recordDue(tx, added[0], bill, DueInput{
			Date:      due.date,
			Amount:    bill.Amount,
			AccountID: bill.AccountID,
			WalletID:  bill.WalletID,
			CardID:    bill.CardID,
		})
		var refused *Error
		if err != nil && !errors.As(err, &refused) {
			return err
		}
	}
	return nil
}

func (s *Service) recordDue(tx *gorm.DB, id int64, bill model.RecurringBill, in DueInput) error {
	var entry model.Transaction
	err := s.fillTransaction(tx, &entry, TransactionInput{
		Kind:       model.KindExpense,
		Date:       in.Date,
		Amount:     in.Amount,
		AccountID:  in.AccountID,
		WalletID:   in.WalletID,
		CardID:     in.CardID,
		CategoryID: &bill.CategoryID,
		Note:       bill.Name,
	})
	if err != nil {
		return err
	}
	entry.SpreadMonths = spreadMonths(bill)
	if err := tx.Create(&entry).Error; err != nil {
		return err
	}
	return tx.Exec("UPDATE recurring_dues SET transaction_id = ?, skipped = false WHERE id = ?", entry.ID, id).Error
}

func spreadMonths(bill model.RecurringBill) int {
	if bill.Spread {
		return bill.Months
	}
	return 1
}

func spreadRecorded(tx *gorm.DB, bill model.RecurringBill) error {
	return tx.Exec(`
UPDATE transactions t SET spread_months = ?
FROM recurring_dues d
WHERE d.transaction_id = t.id AND d.recurring_id = ? AND t.kind = 'expense'`, spreadMonths(bill), bill.ID).Error
}

func openDue(tx *gorm.DB, id int64) (model.RecurringDue, error) {
	due, err := find[model.RecurringDue](tx.Clauses(forUpdate), id, "bill")
	if err != nil {
		return due, err
	}
	recorded, err := isLive[model.Transaction](tx, due.TransactionID)
	if err == nil && recorded {
		err = conflict("This bill is already recorded.")
	}
	return due, err
}

func fillRecurring(tx *gorm.DB, bill *model.RecurringBill, in RecurringInput, usableOn model.Date) error {
	name, err := cleanName("Name", in.Name)
	if err != nil {
		return err
	}
	if err := checkAmount("The amount", in.Amount); err != nil {
		return err
	}
	if in.Months < 1 || in.Months > maxMonths {
		return invalid("The number of months must be between 1 and %d.", maxMonths)
	}
	if in.StartDate == "" {
		return invalid("Choose the first due date.")
	}
	if in.EndDate != nil && *in.EndDate < in.StartDate {
		return invalid("The end date is before the first due date.")
	}
	err = checkCategory(tx, model.Transaction{CategoryID: &bill.CategoryID}, TransactionInput{
		Kind:       model.KindExpense,
		CategoryID: &in.CategoryID,
	})
	if err != nil {
		return err
	}
	if err := usableSource(tx, place{AccountID: in.AccountID, WalletID: in.WalletID}, in.CardID, usableOn); err != nil {
		return err
	}

	bill.Name = name
	bill.Amount = in.Amount
	bill.Months = in.Months
	bill.Spread = in.Spread && in.Months > 1
	bill.StartDate = in.StartDate
	bill.EndDate = in.EndDate
	bill.Automatic = in.Automatic
	bill.CategoryID = in.CategoryID
	bill.AccountID = in.AccountID
	bill.WalletID = in.WalletID
	bill.CardID = in.CardID
	return nil
}

func usableSource(tx *gorm.DB, from place, cardID *int64, date model.Date) error {
	if cardID == nil {
		return usablePlace(tx, from, date)
	}
	if !from.empty() {
		return invalid("Choose one way to pay: an account, a wallet or a card.")
	}
	_, err := usableCard(tx, *cardID, date)
	return err
}

func boolRank(value bool) int {
	if value {
		return 1
	}
	return 0
}
