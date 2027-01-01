package service

import (
	"gorm.io/gorm"

	"fin/server/internal/model"
)

const walletsQuery = `
SELECT
  w.*,
  (w.opening_balance + COALESCE(e.total, 0))::bigint AS balance
FROM wallets w
LEFT JOIN (
  SELECT wallet_id, sum(amount) AS total FROM wallet_entries GROUP BY wallet_id
) e ON e.wallet_id = w.id`

type WalletInput struct {
	Name           string     `json:"name"`
	OpeningBalance int64      `json:"openingBalance"`
	OpeningDate    model.Date `json:"openingDate"`
}

type WalletView struct {
	model.Wallet
	Balance int64 `json:"balance"`
}

func (s *Service) Wallets() ([]WalletView, error) {
	wallets := []WalletView{}
	err := s.db.Raw(walletsQuery + " WHERE w.deleted_at IS NULL ORDER BY lower(w.name)").Scan(&wallets).Error
	return wallets, err
}

func (s *Service) CreateWallet(in WalletInput) error {
	var wallet model.Wallet
	if err := s.fillWallet(&wallet, in); err != nil {
		return err
	}
	return s.db.Create(&wallet).Error
}

func (s *Service) UpdateWallet(id int64, in WalletInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		wallet, err := find[model.Wallet](tx.Clauses(forUpdate), id, "wallet")
		if err != nil {
			return err
		}
		if err := s.fillWallet(&wallet, in); err != nil {
			return err
		}

		var earlier int64
		err = tx.Raw("SELECT count(*) FROM wallet_entries WHERE wallet_id = ? AND date < ?", id, in.OpeningDate).Scan(&earlier).Error
		if err != nil {
			return err
		}
		if earlier > 0 {
			return conflict("%s has transactions before %s, so it can't start on that date.", wallet.Name, in.OpeningDate)
		}
		return tx.Save(&wallet).Error
	})
}

func (s *Service) DeleteWallet(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		wallet, err := find[model.Wallet](tx.Clauses(forUpdate), id, "wallet")
		if err != nil {
			return model.Deletion{}, err
		}
		if err := checkUnused(tx, "wallet_id", id, wallet.Name, "Delete what uses it first."); err != nil {
			return model.Deletion{}, err
		}
		return model.Deletion{Kind: model.DeletedWallet, Label: wallet.Name}, tx.Delete(&wallet).Error
	})
}

func (s *Service) ReconcileWallet(id int64, in ReconcileInput) error {
	if err := checkCash("The balance", in.Balance); err != nil {
		return err
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		if _, err := find[model.Wallet](tx.Clauses(forUpdate), id, "wallet"); err != nil {
			return err
		}
		var view WalletView
		if err := tx.Raw(walletsQuery+" WHERE w.id = ?", id).Scan(&view).Error; err != nil {
			return err
		}
		return s.adjustBalance(tx, place{WalletID: &id}, in.Balance-view.Balance)
	})
}

func (s *Service) fillWallet(wallet *model.Wallet, in WalletInput) error {
	name, err := cleanName("Name", in.Name)
	if err != nil {
		return err
	}
	if err := checkCash("The opening balance", in.OpeningBalance); err != nil {
		return err
	}
	if err := s.checkPastDate("The opening date", in.OpeningDate); err != nil {
		return err
	}
	wallet.Name = name
	wallet.OpeningBalance = in.OpeningBalance
	wallet.OpeningDate = in.OpeningDate
	return nil
}

func checkCash(label string, amount int64) error {
	if amount < 0 {
		return invalid("%s can't be negative.", label)
	}
	return checkRange(label, amount)
}

func usableWallet(tx *gorm.DB, id int64, date model.Date) error {
	wallet, err := find[model.Wallet](tx, id, "wallet")
	if err != nil {
		return err
	}
	if date < wallet.OpeningDate {
		return invalid("%s starts on %s, so it can't have anything dated before that.", wallet.Name, wallet.OpeningDate)
	}
	return nil
}
