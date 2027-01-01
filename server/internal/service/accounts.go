package service

import (
	"gorm.io/gorm"

	"fin/server/internal/model"
)

const accountsQuery = `
SELECT
  a.*,
  (a.opening_balance + COALESCE(e.total, 0))::bigint AS balance,
  COALESCE(i.total, 0)::bigint AS blocked
FROM accounts a
LEFT JOIN (
  SELECT account_id, sum(amount) AS total FROM account_entries GROUP BY account_id
) e ON e.account_id = a.id
LEFT JOIN (
  SELECT account_id, sum(amount) AS total FROM ipos WHERE status = 'applied' GROUP BY account_id
) i ON i.account_id = a.id`

type AccountInput struct {
	Name           string     `json:"name"`
	Kind           string     `json:"kind"`
	OpeningBalance int64      `json:"openingBalance"`
	OpeningDate    model.Date `json:"openingDate"`
	Archived       bool       `json:"archived"`
}

type ReconcileInput struct {
	Balance int64 `json:"balance"`
}

type AccountView struct {
	model.Account
	Balance int64 `json:"balance"`
	Blocked int64 `json:"blocked"`
}

func (s *Service) Accounts() ([]AccountView, error) {
	accounts := []AccountView{}
	err := s.db.Raw(accountsQuery + " ORDER BY a.archived, lower(a.name)").Scan(&accounts).Error
	return accounts, err
}

func (s *Service) CreateAccount(in AccountInput) error {
	var account model.Account
	if err := s.fillAccount(&account, in); err != nil {
		return err
	}
	return s.db.Create(&account).Error
}

func (s *Service) UpdateAccount(id int64, in AccountInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		account, err := find[model.Account](tx.Clauses(forUpdate), id, "account")
		if err != nil {
			return err
		}
		archiving := in.Archived && !account.Archived
		if err := s.fillAccount(&account, in); err != nil {
			return err
		}

		var earlier int64
		err = tx.Raw("SELECT count(*) FROM account_entries WHERE account_id = ? AND date < ?", id, in.OpeningDate).Scan(&earlier).Error
		if err != nil {
			return err
		}
		if earlier > 0 {
			return conflict("%s has transactions before %s, so it can't open on that date.", account.Name, in.OpeningDate)
		}

		if err := tx.Save(&account).Error; err != nil {
			return err
		}
		if archiving {
			return s.checkArchivable(tx, id)
		}
		return nil
	})
}

func (s *Service) DeleteAccount(id int64) error {
	return s.db.Delete(&model.Account{}, id).Error
}

func (s *Service) ReconcileAccount(id int64, in ReconcileInput) error {
	if err := checkRange("The balance", in.Balance); err != nil {
		return err
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		account, err := find[model.Account](tx.Clauses(forUpdate), id, "account")
		if err != nil {
			return err
		}
		if account.Archived {
			return conflict("%s is archived.", account.Name)
		}
		view, err := accountView(tx, id)
		if err != nil {
			return err
		}
		difference := in.Balance - view.Balance
		if difference == 0 {
			return nil
		}
		return tx.Create(&model.Transaction{
			Kind:      model.KindAdjustment,
			Date:      s.Today(),
			Amount:    difference,
			AccountID: id,
			Note:      "Reconciled",
		}).Error
	})
}

func (s *Service) fillAccount(account *model.Account, in AccountInput) error {
	name, err := cleanName("Name", in.Name)
	if err != nil {
		return err
	}
	switch in.Kind {
	case model.AccountBank, model.AccountCash, model.AccountCreditCard:
	default:
		return invalid("Choose an account type.")
	}
	if err := checkRange("The opening balance", in.OpeningBalance); err != nil {
		return err
	}
	if err := s.checkPastDate("The opening date", in.OpeningDate); err != nil {
		return err
	}
	account.Name = name
	account.Kind = in.Kind
	account.OpeningBalance = in.OpeningBalance
	account.OpeningDate = in.OpeningDate
	account.Archived = in.Archived
	return nil
}

func (s *Service) checkArchivable(tx *gorm.DB, id int64) error {
	view, err := accountView(tx, id)
	if err != nil {
		return err
	}
	if view.Balance != 0 || view.Blocked != 0 {
		return conflict("Bring the balance of %s to zero before archiving it.", view.Name)
	}

	today := s.Today()
	var used int64
	err = tx.Raw(`
SELECT count(*) FROM (
  SELECT account_id FROM salaries
  WHERE amount > 0 AND effective_from >= COALESCE(
    (SELECT max(effective_from) FROM salaries WHERE effective_from <= ?), '0001-01-01'
  )
  UNION ALL
  SELECT account_id FROM sips WHERE end_date IS NULL OR end_date >= ?
) uses WHERE account_id = ?`, today, today, id).Scan(&used).Error
	if err != nil {
		return err
	}
	if used > 0 {
		return conflict("Your salary or a SIP still uses %s. Move it to another account first.", view.Name)
	}
	return nil
}

func accountView(tx *gorm.DB, id int64) (AccountView, error) {
	var view AccountView
	err := tx.Raw(accountsQuery+" WHERE a.id = ?", id).Scan(&view).Error
	return view, err
}

func usableAccount(tx *gorm.DB, id int64, date model.Date) error {
	if id == 0 {
		return invalid("Choose an account.")
	}
	account, err := find[model.Account](tx, id, "account")
	if err != nil {
		return err
	}
	if account.Archived {
		return conflict("%s is archived.", account.Name)
	}
	if date < account.OpeningDate {
		return invalid("%s opens on %s, so it can't have anything dated before that.", account.Name, account.OpeningDate)
	}
	return nil
}
