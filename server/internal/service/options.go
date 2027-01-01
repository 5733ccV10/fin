package service

import (
	"fmt"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"

	"fin/server/internal/model"
)

type OptionInput struct {
	Underlying  string          `json:"underlying"`
	OptionType  string          `json:"optionType"`
	Side        string          `json:"side"`
	Strike      decimal.Decimal `json:"strike"`
	Expiry      model.Date      `json:"expiry"`
	LotSize     int64           `json:"lotSize"`
	Lots        int64           `json:"lots"`
	OpenedOn    model.Date      `json:"openedOn"`
	OpenPremium decimal.Decimal `json:"openPremium"`
	OpenCharges int64           `json:"openCharges"`
	AccountID   *int64          `json:"accountId"`
	WalletID    *int64          `json:"walletId"`
	Note        string          `json:"note"`
}

type CloseOptionInput struct {
	Outcome string          `json:"outcome"`
	Date    model.Date      `json:"date"`
	Premium decimal.Decimal `json:"premium"`
	Charges int64           `json:"charges"`
}

type OptionView struct {
	model.OptionPosition
	AccountName *string          `json:"accountName"`
	Price       *decimal.Decimal `json:"price"`
	PriceDate   *model.Date      `json:"priceDate"`
	Quantity    int64            `json:"quantity" gorm:"-"`
	Value       int64            `json:"value" gorm:"-"`
	Profit      int64            `json:"profit" gorm:"-"`
}

func (s *Service) Options() ([]OptionView, error) {
	options := []OptionView{}
	err := s.db.Raw(`
SELECT p.*, a.name AS account_name, q.price, q.date AS price_date
FROM option_positions p
LEFT JOIN accounts a ON a.id = p.account_id
LEFT JOIN LATERAL (
  SELECT price, date FROM option_prices WHERE option_id = p.id ORDER BY date DESC LIMIT 1
) q ON true
WHERE p.deleted_at IS NULL
ORDER BY p.closed_on IS NOT NULL, p.closed_on DESC, p.expiry, p.id`).Scan(&options).Error
	if err != nil {
		return nil, err
	}
	for i := range options {
		describeOption(&options[i])
	}
	return options, nil
}

func (s *Service) CreateOption(in OptionInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		var position model.OptionPosition
		if err := s.fillOption(&position, in); err != nil {
			return err
		}
		return s.saveOption(tx, &position)
	})
}

func (s *Service) UpdateOption(id int64, in OptionInput) error {
	return s.changeOption(id, func(tx *gorm.DB, position *model.OptionPosition) error {
		if err := s.fillOption(position, in); err != nil {
			return err
		}
		if position.ClosedOn != nil && *position.ClosedOn < position.OpenedOn {
			return invalid("The opening date is after the closing date.")
		}
		return s.saveOption(tx, position)
	})
}

func (s *Service) CloseOption(id int64, in CloseOptionInput) error {
	return s.changeOption(id, func(tx *gorm.DB, position *model.OptionPosition) error {
		if position.ClosedOn != nil {
			return conflict("This position is already closed.")
		}
		if in.Outcome != model.OutcomeSquaredOff && in.Outcome != model.OutcomeExpired {
			return invalid("Choose how the position ended.")
		}
		if err := s.checkPastDate("The closing date", in.Date); err != nil {
			return err
		}
		if in.Date < position.OpenedOn {
			return invalid("The closing date is before the opening date.")
		}
		if err := checkPrice("The closing premium", in.Premium, true); err != nil {
			return err
		}
		if err := checkCharges(in.Charges); err != nil {
			return err
		}
		position.Outcome = &in.Outcome
		position.ClosedOn = &in.Date
		position.ClosePremium = &in.Premium
		position.CloseCharges = in.Charges
		return s.saveOption(tx, position)
	})
}

func (s *Service) ReopenOption(id int64) error {
	return s.changeOption(id, func(tx *gorm.DB, position *model.OptionPosition) error {
		position.Outcome = nil
		position.ClosedOn = nil
		position.ClosePremium = nil
		position.CloseCharges = 0
		return s.saveOption(tx, position)
	})
}

func (s *Service) DeleteOption(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		return removeOption(tx, id)
	})
}

func removeOption(tx *gorm.DB, id int64) (model.Deletion, error) {
	position, err := find[model.OptionPosition](tx.Clauses(forUpdate), id, "option position")
	if err != nil {
		return model.Deletion{}, err
	}
	if err := tx.Delete(&model.OptionPosition{}, id).Error; err != nil {
		return model.Deletion{}, err
	}
	if err := removeCash(tx, position.OpenTransactionID); err != nil {
		return model.Deletion{}, err
	}
	premium := paise(optionQuantity(position), position.OpenPremium)
	return model.Deletion{
		Kind:   model.DeletedOption,
		Label:  optionLabel(position),
		Date:   &position.OpenedOn,
		Amount: &premium,
	}, removeCash(tx, position.CloseTransactionID)
}

func (s *Service) SetOptionPrice(id int64, in PriceInput) error {
	if err := s.checkPastDate("The price date", in.Date); err != nil {
		return err
	}
	if err := checkPrice("The premium", in.Price, true); err != nil {
		return err
	}
	return s.changeOption(id, func(tx *gorm.DB, _ *model.OptionPosition) error {
		return tx.Exec(`
INSERT INTO option_prices (option_id, date, price) VALUES (?, ?, ?)
ON CONFLICT (option_id, date) DO UPDATE SET price = EXCLUDED.price`, id, in.Date, in.Price).Error
	})
}

func (s *Service) changeOption(id int64, change func(tx *gorm.DB, position *model.OptionPosition) error) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		position, err := find[model.OptionPosition](tx.Clauses(forUpdate), id, "option position")
		if err != nil {
			return err
		}
		return change(tx, &position)
	})
}

func (s *Service) fillOption(position *model.OptionPosition, in OptionInput) error {
	underlying, err := cleanName("The stock or index", in.Underlying)
	if err != nil {
		return err
	}
	note, err := cleanNote(in.Note)
	if err != nil {
		return err
	}
	if in.OptionType != model.OptionCall && in.OptionType != model.OptionPut {
		return invalid("Choose call or put.")
	}
	if in.Side != model.OptionBought && in.Side != model.OptionWritten {
		return invalid("Choose bought or sold.")
	}
	if err := checkPrice("The strike price", in.Strike, false); err != nil {
		return err
	}
	if in.LotSize < 1 || in.LotSize > 1_000_000 || in.Lots < 1 || in.Lots > 10_000 {
		return invalid("The lot size or the number of lots isn't valid.")
	}
	if err := s.checkPastDate("The opening date", in.OpenedOn); err != nil {
		return err
	}
	if in.Expiry == "" {
		return invalid("Choose the expiry date.")
	}
	if in.Expiry < in.OpenedOn {
		return invalid("The expiry is before the opening date.")
	}
	if err := checkPrice("The premium", in.OpenPremium, false); err != nil {
		return err
	}
	if err := checkCharges(in.OpenCharges); err != nil {
		return err
	}

	position.Underlying = underlying
	position.OptionType = in.OptionType
	position.Side = in.Side
	position.Strike = in.Strike
	position.Expiry = in.Expiry
	position.LotSize = in.LotSize
	position.Lots = in.Lots
	position.OpenedOn = in.OpenedOn
	position.OpenPremium = in.OpenPremium
	position.OpenCharges = in.OpenCharges
	position.AccountID = in.AccountID
	position.WalletID = in.WalletID
	position.Note = note
	return nil
}

func (s *Service) saveOption(tx *gorm.DB, position *model.OptionPosition) error {
	opened, closed := openingCash(*position), closingCash(*position)
	if err := checkRange("The total", opened); err != nil {
		return err
	}
	if err := checkRange("The total", closed); err != nil {
		return err
	}

	label := optionLabel(*position)
	from := place{AccountID: position.AccountID, WalletID: position.WalletID}
	err := checkTradingPlace(tx, from)
	if err != nil {
		return err
	}
	position.OpenTransactionID, err = s.syncCash(
		tx, model.KindInvestment, position.OpenTransactionID, from,position.OpenedOn, opened, "Opened "+label)
	if err != nil {
		return err
	}
	closedOn := position.OpenedOn
	if position.ClosedOn != nil {
		closedOn = *position.ClosedOn
	}
	position.CloseTransactionID, err = s.syncCash(
		tx, model.KindInvestment, position.CloseTransactionID, from, closedOn, closed, "Closed "+label)
	if err != nil {
		return err
	}
	return tx.Save(position).Error
}

func optionLabel(position model.OptionPosition) string {
	return fmt.Sprintf("%s %s %s %s", position.Underlying, position.Expiry, position.Strike, position.OptionType)
}

func optionQuantity(position model.OptionPosition) decimal.Decimal {
	return decimal.NewFromInt(position.LotSize).Mul(decimal.NewFromInt(position.Lots))
}

func openingCash(position model.OptionPosition) int64 {
	total := paise(optionQuantity(position), position.OpenPremium)
	if position.Side == model.OptionBought {
		total = -total
	}
	return total - position.OpenCharges
}

func closingCash(position model.OptionPosition) int64 {
	if position.ClosePremium == nil {
		return 0
	}
	total := paise(optionQuantity(position), *position.ClosePremium)
	if position.Side == model.OptionWritten {
		total = -total
	}
	return total - position.CloseCharges
}

func describeOption(view *OptionView) {
	quantity := optionQuantity(view.OptionPosition)
	view.Quantity = quantity.IntPart()
	if view.ClosedOn != nil {
		view.Profit = openingCash(view.OptionPosition) + closingCash(view.OptionPosition)
		return
	}
	premium := view.OpenPremium
	if view.Price != nil {
		premium = *view.Price
	}
	view.Value = paise(quantity, premium)
	if view.Side == model.OptionWritten {
		view.Value = -view.Value
	}
	view.Profit = openingCash(view.OptionPosition) + view.Value
}
