package service

import (
	"github.com/shopspring/decimal"
	"gorm.io/gorm"

	"fin/server/internal/model"
)

type IpoInput struct {
	Name      string          `json:"name"`
	AccountID int64           `json:"accountId"`
	AppliedOn model.Date      `json:"appliedOn"`
	Quantity  int64           `json:"quantity"`
	Price     decimal.Decimal `json:"price"`
	Note      string          `json:"note"`
}

type AllotInput struct {
	Date     model.Date      `json:"date"`
	Quantity int64           `json:"quantity"`
	Price    decimal.Decimal `json:"price"`
}

type ReleaseInput struct {
	Date model.Date `json:"date"`
}

type IpoView struct {
	model.Ipo
	AccountName      string           `json:"accountName"`
	AllottedQuantity *decimal.Decimal `json:"allottedQuantity"`
	AllottedAmount   *int64           `json:"allottedAmount"`
}

func (s *Service) Ipos() ([]IpoView, error) {
	ipos := []IpoView{}
	err := s.db.Raw(`
SELECT
  p.*,
  a.name AS account_name,
  t.quantity AS allotted_quantity,
  t.amount AS allotted_amount
FROM ipos p
JOIN accounts a ON a.id = p.account_id
LEFT JOIN trades t ON t.id = p.trade_id
WHERE p.deleted_at IS NULL
ORDER BY p.status <> 'applied', p.applied_on DESC, p.id DESC`).Scan(&ipos).Error
	return ipos, err
}

func (s *Service) CreateIpo(in IpoInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		ipo := model.Ipo{Status: model.IpoApplied}
		if err := s.fillIpo(tx, &ipo, in); err != nil {
			return err
		}
		return tx.Create(&ipo).Error
	})
}

func (s *Service) UpdateIpo(id int64, in IpoInput) error {
	return s.changeIpo(id, func(tx *gorm.DB, ipo *model.Ipo) error {
		if err := s.fillIpo(tx, ipo, in); err != nil {
			return err
		}
		return tx.Save(ipo).Error
	})
}

func (s *Service) DeleteIpo(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		ipo, err := find[model.Ipo](tx.Clauses(forUpdate), id, "IPO application")
		if err != nil {
			return model.Deletion{}, err
		}
		if ipo.Status == model.IpoAllotted {
			return model.Deletion{}, conflict("Undo the allotment before deleting this application.")
		}
		return model.Deletion{
			Kind:   model.DeletedIpo,
			Label:  ipo.Name,
			Date:   &ipo.AppliedOn,
			Amount: &ipo.Amount,
		}, tx.Delete(&ipo).Error
	})
}

func (s *Service) AllotIpo(id int64, in AllotInput) error {
	return s.changeIpo(id, func(tx *gorm.DB, ipo *model.Ipo) error {
		if in.Date < ipo.AppliedOn {
			return invalid("The allotment date is before the application date.")
		}
		if in.Quantity < 1 || in.Quantity > ipo.Quantity {
			return invalid("The allotted quantity must be between 1 and %d.", ipo.Quantity)
		}
		if err := checkPrice("The issue price", in.Price, false); err != nil {
			return err
		}
		if in.Price.GreaterThan(ipo.Price) {
			return invalid("The issue price can't be more than the price you applied at.")
		}

		instrument, err := findOrCreateInstrument(tx, model.InstrumentStock, ipo.Name, nil)
		if err != nil {
			return err
		}
		var trade model.Trade
		err = s.saveTrade(tx, &trade, instrument, TradeInput{
			Side:      model.SideBuy,
			Date:      in.Date,
			Quantity:  decimal.NewFromInt(in.Quantity),
			Price:     in.Price,
			AccountID: &ipo.AccountID,
			Note:      "IPO allotment",
		})
		if err != nil {
			return err
		}

		ipo.Status = model.IpoAllotted
		ipo.ResolvedOn = &in.Date
		ipo.TradeID = &trade.ID
		return tx.Save(ipo).Error
	})
}

func (s *Service) ReleaseIpo(id int64, in ReleaseInput) error {
	return s.changeIpo(id, func(tx *gorm.DB, ipo *model.Ipo) error {
		if err := s.checkPastDate("The release date", in.Date); err != nil {
			return err
		}
		if in.Date < ipo.AppliedOn {
			return invalid("The release date is before the application date.")
		}
		ipo.Status = model.IpoReleased
		ipo.ResolvedOn = &in.Date
		return tx.Save(ipo).Error
	})
}

func (s *Service) ReopenIpo(id int64) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		ipo, err := find[model.Ipo](tx.Clauses(forUpdate), id, "IPO application")
		if err != nil {
			return err
		}
		if ipo.Status == model.IpoApplied {
			return nil
		}
		tradeID := ipo.TradeID
		ipo.Status = model.IpoApplied
		ipo.ResolvedOn = nil
		ipo.TradeID = nil
		if err := tx.Save(&ipo).Error; err != nil {
			return err
		}
		if tradeID == nil {
			return nil
		}
		trade, err := find[model.Trade](tx, *tradeID, "trade")
		if err != nil {
			return err
		}
		return removeTrade(tx, trade)
	})
}

func (s *Service) changeIpo(id int64, change func(tx *gorm.DB, ipo *model.Ipo) error) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		ipo, err := find[model.Ipo](tx.Clauses(forUpdate), id, "IPO application")
		if err != nil {
			return err
		}
		if ipo.Status != model.IpoApplied {
			return conflict("This application is already closed. Undo that first.")
		}
		return change(tx, &ipo)
	})
}

func (s *Service) fillIpo(tx *gorm.DB, ipo *model.Ipo, in IpoInput) error {
	name, err := cleanName("The company name", in.Name)
	if err != nil {
		return err
	}
	note, err := cleanNote(in.Note)
	if err != nil {
		return err
	}
	if err := s.checkPastDate("The application date", in.AppliedOn); err != nil {
		return err
	}
	if in.Quantity < 1 || in.Quantity > maxQuantity {
		return invalid("The quantity isn't valid.")
	}
	if err := checkPrice("The price", in.Price, false); err != nil {
		return err
	}
	amount := paise(decimal.NewFromInt(in.Quantity), in.Price)
	if err := checkAmount("The blocked amount", amount); err != nil {
		return err
	}
	if err := usableAccount(tx, in.AccountID, in.AppliedOn); err != nil {
		return err
	}
	ipo.Name = name
	ipo.AccountID = in.AccountID
	ipo.AppliedOn = in.AppliedOn
	ipo.Quantity = in.Quantity
	ipo.Price = in.Price
	ipo.Amount = amount
	ipo.Note = note
	return nil
}
