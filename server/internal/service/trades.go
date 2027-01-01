package service

import (
	"fmt"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"

	"fin/server/internal/model"
)

type TradeInput struct {
	Kind      string          `json:"kind"`
	Name      string          `json:"name"`
	Code      *string         `json:"code"`
	Opening   bool            `json:"opening"`
	Side      string          `json:"side"`
	Date      model.Date      `json:"date"`
	Quantity  decimal.Decimal `json:"quantity"`
	Price     decimal.Decimal `json:"price"`
	Charges   int64           `json:"charges"`
	Amount    int64           `json:"amount"`
	AccountID *int64          `json:"accountId"`
	WalletID  *int64          `json:"walletId"`
	Note      string          `json:"note"`
}

type TradeView struct {
	model.Trade
	Kind        string  `json:"kind"`
	Name        string  `json:"name"`
	AccountName *string `json:"accountName"`
	WalletName  *string `json:"walletName"`
	FromIpo     bool    `json:"fromIpo"`
	FromSip     bool    `json:"fromSip"`
}

func (s *Service) Trades() ([]TradeView, error) {
	trades := []TradeView{}
	err := s.db.Raw(`
SELECT
  t.*,
  i.kind,
  i.name,
  a.name AS account_name,
  w.name AS wallet_name,
  EXISTS (SELECT 1 FROM ipos p WHERE p.trade_id = t.id) AS from_ipo,
  EXISTS (
    SELECT 1 FROM sip_instalments n
    JOIN sips s ON s.id = n.sip_id
    WHERE n.trade_id = t.id AND s.deleted_at IS NULL
  ) AS from_sip
FROM trades t
JOIN instruments i ON i.id = t.instrument_id
LEFT JOIN accounts a ON a.id = t.account_id
LEFT JOIN wallets w ON w.id = t.wallet_id
WHERE t.deleted_at IS NULL
ORDER BY t.date DESC, t.id DESC`).Scan(&trades).Error
	return trades, err
}

func (s *Service) CreateTrade(in TradeInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		instrument, err := findOrCreateInstrument(tx, in.Kind, in.Name, in.Code)
		if err != nil {
			return err
		}
		var trade model.Trade
		return s.saveTrade(tx, &trade, instrument, in)
	})
}

func (s *Service) UpdateTrade(id int64, in TradeInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		trade, err := find[model.Trade](tx.Clauses(forUpdate), id, "trade")
		if err != nil {
			return err
		}
		if err := checkNotFromIpo(tx, id); err != nil {
			return err
		}
		instrument, err := find[model.Instrument](tx, trade.InstrumentID, "investment")
		if err != nil {
			return err
		}
		return s.saveTrade(tx, &trade, instrument, in)
	})
}

func (s *Service) DeleteTrade(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		return deleteTrade(tx, id)
	})
}

func deleteTrade(tx *gorm.DB, id int64) (model.Deletion, error) {
	trade, err := find[model.Trade](tx.Clauses(forUpdate), id, "trade")
	if err != nil {
		return model.Deletion{}, err
	}
	if err := checkNotFromIpo(tx, id); err != nil {
		return model.Deletion{}, err
	}
	instrument, err := find[model.Instrument](tx, trade.InstrumentID, "investment")
	if err != nil {
		return model.Deletion{}, err
	}
	return model.Deletion{
		Kind:   model.DeletedTrade,
		Label:  tradeSummary(trade.Side, trade.Quantity, instrument.Name),
		Date:   &trade.Date,
		Amount: &trade.Amount,
	}, removeTrade(tx, trade)
}

func (s *Service) saveTrade(tx *gorm.DB, trade *model.Trade, instrument model.Instrument, in TradeInput) error {
	in, err := readOpening(instrument.Kind, in)
	if err != nil {
		return err
	}
	if in.Side != model.SideBuy && in.Side != model.SideSell {
		return invalid("Choose buy or sell.")
	}
	if err := s.checkPastDate("The date", in.Date); err != nil {
		return err
	}
	note, err := cleanNote(in.Note)
	if err != nil {
		return err
	}
	amount, err := tradeAmount(instrument.Kind, in)
	if err != nil {
		return err
	}

	cash := amount
	if in.Side == model.SideBuy {
		cash = -amount
	}
	from := place{AccountID: in.AccountID, WalletID: in.WalletID}
	if err := checkTradingPlace(tx, from); err != nil {
		return err
	}
	transactionID, err := s.syncCash(
		tx, model.KindInvestment, trade.TransactionID, from,
		in.Date, cash, tradeSummary(in.Side, in.Quantity, instrument.Name))
	if err != nil {
		return err
	}

	trade.InstrumentID = instrument.ID
	trade.Opening = in.Opening
	trade.Side = in.Side
	trade.Date = in.Date
	trade.Quantity = in.Quantity
	trade.Price = in.Price
	trade.Charges = in.Charges
	trade.Amount = amount
	trade.AccountID = in.AccountID
	trade.WalletID = in.WalletID
	trade.TransactionID = transactionID
	trade.Note = note
	if err := tx.Save(trade).Error; err != nil {
		return err
	}
	return checkHoldings(tx, instrument.ID)
}

func readOpening(kind string, in TradeInput) (TradeInput, error) {
	if !in.Opening {
		return in, nil
	}
	in.Side = model.SideBuy
	in.Charges = 0
	in.AccountID = nil
	in.WalletID = nil
	if kind != model.InstrumentMutualFund {
		return in, nil
	}
	if err := checkQuantity("The units you hold", in.Quantity); err != nil {
		return in, err
	}
	if err := checkAmount("The amount invested", in.Amount); err != nil {
		return in, err
	}
	in.Price = decimal.NewFromInt(in.Amount).Shift(-2).Div(in.Quantity).Round(4)
	return in, nil
}

func tradeAmount(kind string, in TradeInput) (int64, error) {
	if err := checkCharges(in.Charges); err != nil {
		return 0, err
	}

	if kind == model.InstrumentMutualFund {
		if err := checkQuantity("Units", in.Quantity); err != nil {
			return 0, err
		}
		if err := checkPrice("The NAV", in.Price, false); err != nil {
			return 0, err
		}
		if err := checkAmount("The amount", in.Amount); err != nil {
			return 0, err
		}
		if in.Charges != 0 {
			return 0, invalid("For a mutual fund, include any charges in the amount.")
		}
		expected := paise(in.Quantity, in.Price)
		difference := max(in.Amount-expected, expected-in.Amount)
		if difference > expected/20+100 {
			return 0, invalid("The units multiplied by the NAV don't match the amount. Check all three.")
		}
		return in.Amount, nil
	}

	if err := checkQuantity("The quantity", in.Quantity); err != nil {
		return 0, err
	}
	if err := checkPrice("The price", in.Price, in.Side == model.SideBuy); err != nil {
		return 0, err
	}
	gross := paise(in.Quantity, in.Price)
	if err := checkRange("The total", gross); err != nil {
		return 0, err
	}
	if in.Side == model.SideBuy {
		return gross + in.Charges, nil
	}
	if in.Charges > gross {
		return 0, invalid("The charges are more than the sale.")
	}
	return gross - in.Charges, nil
}

func removeTrade(tx *gorm.DB, trade model.Trade) error {
	if err := tx.Delete(&model.Trade{}, trade.ID).Error; err != nil {
		return err
	}
	if err := removeCash(tx, trade.TransactionID); err != nil {
		return err
	}
	return checkHoldings(tx, trade.InstrumentID)
}

func tradeSummary(side string, quantity decimal.Decimal, name string) string {
	action := "Sold"
	if side == model.SideBuy {
		action = "Bought"
	}
	return fmt.Sprintf("%s %s %s", action, quantity, name)
}

func checkNotFromIpo(tx *gorm.DB, tradeID int64) error {
	var count int64
	if err := tx.Model(&model.Ipo{}).Where("trade_id = ?", tradeID).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return conflict("These shares came from an IPO. Undo the allotment on the IPOs tab to change them.")
	}
	return nil
}
