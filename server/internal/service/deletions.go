package service

import (
	"errors"
	"net/http"
	"time"

	"gorm.io/gorm"

	"fin/server/internal/model"
)

const usesQuery = `
SELECT * FROM (
  SELECT t.account_id, t.wallet_id, b.card_id, t.category_id, t.date, t.deleted_at
  FROM transactions t
  LEFT JOIN card_bills b ON b.id = t.bill_id
  UNION ALL
  SELECT to_account_id, to_wallet_id, NULL, NULL, date, deleted_at FROM transactions WHERE kind = 'transfer'
  UNION ALL
  SELECT account_id, wallet_id, NULL, NULL, date, deleted_at FROM loan_entries
  UNION ALL
  SELECT account_id, wallet_id, NULL, NULL, date, deleted_at FROM trades
  UNION ALL
  SELECT account_id, NULL, NULL, NULL, start_date, deleted_at FROM sips
  UNION ALL
  SELECT account_id, NULL, NULL, NULL, applied_on, deleted_at FROM ipos
  UNION ALL
  SELECT account_id, wallet_id, NULL, NULL, opened_on, deleted_at FROM option_positions
  UNION ALL
  SELECT account_id, NULL, NULL, NULL, NULL, deleted_at FROM salaries
  UNION ALL
  SELECT account_id, wallet_id, card_id, category_id, NULL, deleted_at FROM recurring_bills
) uses`

var deletableTables = []string{
	"accounts",
	"wallets",
	"cards",
	"categories",
	"transactions",
	"salaries",
	"recurring_bills",
	"loan_entries",
	"trades",
	"sips",
	"ipos",
	"option_positions",
}

type use struct {
	AccountID  *int64
	WalletID   *int64
	CardID     *int64
	CategoryID *int64
	Date       *model.Date
}

func (s *Service) Deletions() ([]model.Deletion, error) {
	deletions := []model.Deletion{}
	err := s.db.Order("deleted_at DESC").Find(&deletions).Error
	return deletions, err
}

func (s *Service) RestoreDeletion(id int64) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		if err := lockDue(tx); err != nil {
			return err
		}
		deletion, err := find[model.Deletion](tx.Clauses(forUpdate), id, "deleted item")
		if err != nil {
			return err
		}
		if err := s.checkRestorable(tx, deletion.DeletedAt); err != nil {
			return err
		}

		var borrowers, instruments []int64
		err = tx.Raw("SELECT DISTINCT borrower_id FROM loan_entries WHERE deleted_at = ?", deletion.DeletedAt).Scan(&borrowers).Error
		if err != nil {
			return err
		}
		err = tx.Raw("SELECT DISTINCT instrument_id FROM trades WHERE deleted_at = ?", deletion.DeletedAt).Scan(&instruments).Error
		if err != nil {
			return err
		}

		for _, table := range deletableTables {
			err := tx.Exec("UPDATE "+table+" SET deleted_at = NULL WHERE deleted_at = ?", deletion.DeletedAt).Error
			if err != nil {
				return err
			}
		}
		if err := tx.Delete(&deletion).Error; err != nil {
			return err
		}

		for _, borrowerID := range borrowers {
			borrower, err := find[model.Borrower](tx, borrowerID, "person")
			if err != nil {
				return err
			}
			if err := checkLoans(tx, borrower); err != nil {
				return err
			}
		}
		for _, instrumentID := range instruments {
			if err := checkHoldings(tx, instrumentID); err != nil {
				return err
			}
		}
		return s.postDue(tx)
	})
}

func (s *Service) remove(run func(tx *gorm.DB) (model.Deletion, error)) error {
	at := s.now().Truncate(time.Microsecond)
	db := s.db.Session(&gorm.Session{NewDB: true, NowFunc: func() time.Time { return at }})
	return db.Transaction(func(tx *gorm.DB) error {
		deletion, err := run(tx)
		if err != nil {
			return err
		}
		deletion.DeletedAt = at
		return tx.Create(&deletion).Error
	})
}

func (s *Service) checkRestorable(tx *gorm.DB, at time.Time) error {
	var uses []use
	if err := tx.Raw(usesQuery+" WHERE deleted_at = ?", at).Scan(&uses).Error; err != nil {
		return err
	}
	for _, needed := range uses {
		err := s.checkUse(tx, needed)
		var missing *Error
		if errors.As(err, &missing) && missing.Status == http.StatusNotFound {
			return conflict("%s Restore it first.", missing.Message)
		}
		if err != nil {
			return err
		}
	}

	var payments []model.Transaction
	err := tx.Unscoped().Where("deleted_at = ? AND kind = ?", at, model.KindCardPayment).Find(&payments).Error
	if err != nil {
		return err
	}
	for _, payment := range payments {
		err := checkBillPayment(tx, model.Transaction{}, idOrZero(payment.BillID), payment.Amount)
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) checkUse(tx *gorm.DB, needed use) error {
	date := s.Today()
	if needed.Date != nil {
		date = *needed.Date
	}
	if needed.AccountID != nil {
		if err := usableAccount(tx, *needed.AccountID, date); err != nil {
			return err
		}
	}
	if needed.WalletID != nil {
		if err := usableWallet(tx, *needed.WalletID, date); err != nil {
			return err
		}
	}
	if needed.CardID != nil {
		card, err := find[model.Card](tx, *needed.CardID, "card")
		if err != nil {
			return err
		}
		if card.Archived {
			return conflict("%s is archived.", card.Name)
		}
	}
	if needed.CategoryID != nil {
		if _, err := find[model.Category](tx, *needed.CategoryID, "category"); err != nil {
			return err
		}
	}
	return nil
}

func checkUnused(tx *gorm.DB, column string, id int64, name, advice string) error {
	var uses []use
	err := tx.Raw(usesQuery+" WHERE deleted_at IS NULL AND "+column+" = ? LIMIT 1", id).Scan(&uses).Error
	if err != nil {
		return err
	}
	if len(uses) > 0 {
		return conflict("%s is still in use. %s", name, advice)
	}
	return nil
}

func isLive[T any](tx *gorm.DB, id *int64) (bool, error) {
	if id == nil {
		return false, nil
	}
	var count int64
	err := tx.Model(new(T)).Where("id = ?", *id).Count(&count).Error
	return count > 0, err
}
