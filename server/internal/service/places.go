package service

import (
	"gorm.io/gorm"

	"fin/server/internal/model"
)

type place struct {
	AccountID *int64
	WalletID  *int64
}

func (p place) empty() bool {
	return p.AccountID == nil && p.WalletID == nil
}

func (p place) same(other place) bool {
	return idOrZero(p.AccountID) == idOrZero(other.AccountID) &&
		idOrZero(p.WalletID) == idOrZero(other.WalletID)
}

func usablePlace(tx *gorm.DB, at place, date model.Date) error {
	switch {
	case at.empty():
		return invalid("Choose an account or a wallet.")
	case at.AccountID != nil && at.WalletID != nil:
		return invalid("Choose an account or a wallet, not both.")
	case at.WalletID != nil:
		return usableWallet(tx, *at.WalletID, date)
	default:
		return usableAccount(tx, *at.AccountID, date)
	}
}

func checkTradingPlace(tx *gorm.DB, at place) error {
	if at.WalletID == nil {
		return nil
	}
	wallet, err := find[model.Wallet](tx, *at.WalletID, "wallet")
	if err != nil {
		return err
	}
	if wallet.Kind != model.WalletBroker {
		return invalid("%s holds cash. Trade from a bank account or a broker wallet.", wallet.Name)
	}
	return nil
}

func checkNotBroker(tx *gorm.DB, at place) error {
	if at.WalletID == nil {
		return nil
	}
	wallet, err := find[model.Wallet](tx, *at.WalletID, "wallet")
	if err != nil {
		return err
	}
	if wallet.Kind == model.WalletBroker {
		return invalid("%s is with your broker. Transfer the money to a bank account first.", wallet.Name)
	}
	return nil
}

func (s *Service) adjustBalance(tx *gorm.DB, at place, difference int64) error {
	if difference == 0 {
		return nil
	}
	return tx.Create(&model.Transaction{
		Kind:      model.KindAdjustment,
		Date:      s.Today(),
		Amount:    difference,
		AccountID: at.AccountID,
		WalletID:  at.WalletID,
		Note:      "Reconciled",
	}).Error
}

func (s *Service) syncCash(tx *gorm.DB, kind string, current *int64, at place, date model.Date, amount int64, note string) (*int64, error) {
	if at.empty() {
		return nil, removeCash(tx, current)
	}
	if err := usablePlace(tx, at, date); err != nil {
		return nil, err
	}
	if amount == 0 {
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
	entry.AccountID = at.AccountID
	entry.WalletID = at.WalletID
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
