package service

import (
	"strings"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"

	"fin/server/internal/model"
)

const (
	tradeOrder = "date, CASE side WHEN 'buy' THEN 0 ELSE 1 END, id"

	latestPricesQuery = `
SELECT DISTINCT ON (instrument_id) instrument_id, date, price
FROM (
  SELECT instrument_id, date, price, false AS opening, 1 AS entered, 0 AS id FROM prices
  UNION ALL
  SELECT instrument_id, date, price, opening, 0 AS entered, id FROM trades WHERE price > 0 AND deleted_at IS NULL
) known
ORDER BY instrument_id, opening, date DESC, entered DESC, id DESC`
)

type PriceInput struct {
	Date  model.Date      `json:"date"`
	Price decimal.Decimal `json:"price"`
}

type InstrumentInput struct {
	Name string `json:"name"`
}

type HoldingView struct {
	InstrumentID int64            `json:"instrumentId"`
	Kind         string           `json:"kind"`
	Name         string           `json:"name"`
	Quantity     decimal.Decimal  `json:"quantity"`
	Cost         int64            `json:"cost"`
	Price        *decimal.Decimal `json:"price"`
	PriceDate    *model.Date      `json:"priceDate"`
	Value        int64            `json:"value"`
	Unrealised   int64            `json:"unrealised"`
	Realised     int64            `json:"realised"`
}

type position struct {
	quantity decimal.Decimal
	cost     int64
	realised int64
}

type lot struct {
	quantity decimal.Decimal
	cost     int64
}

type latestPrice struct {
	InstrumentID int64
	Date         model.Date
	Price        decimal.Decimal
}

func (s *Service) Instruments() ([]model.Instrument, error) {
	instruments := []model.Instrument{}
	err := s.db.Order("kind, lower(name)").Find(&instruments).Error
	return instruments, err
}

func (s *Service) RenameInstrument(id int64, in InstrumentInput) error {
	name, err := cleanName("Name", in.Name)
	if err != nil {
		return err
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		instrument, err := find[model.Instrument](tx.Clauses(forUpdate), id, "investment")
		if err != nil {
			return err
		}
		instrument.Name = name
		return tx.Save(&instrument).Error
	})
}

func (s *Service) SetPrice(id int64, in PriceInput) error {
	if err := s.checkPastDate("The price date", in.Date); err != nil {
		return err
	}
	if err := checkPrice("The price", in.Price, false); err != nil {
		return err
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		if _, err := find[model.Instrument](tx, id, "investment"); err != nil {
			return err
		}
		return tx.Exec(`
INSERT INTO prices (instrument_id, date, price) VALUES (?, ?, ?)
ON CONFLICT (instrument_id, date) DO UPDATE SET price = EXCLUDED.price`, id, in.Date, in.Price).Error
	})
}

func (s *Service) Holdings() ([]HoldingView, error) {
	instruments, err := s.Instruments()
	if err != nil {
		return nil, err
	}

	var trades []model.Trade
	if err := s.db.Order(tradeOrder).Find(&trades).Error; err != nil {
		return nil, err
	}
	byInstrument := map[int64][]model.Trade{}
	for _, trade := range trades {
		byInstrument[trade.InstrumentID] = append(byInstrument[trade.InstrumentID], trade)
	}

	var latest []latestPrice
	if err := s.db.Raw(latestPricesQuery).Scan(&latest).Error; err != nil {
		return nil, err
	}
	prices := make(map[int64]latestPrice, len(latest))
	for _, price := range latest {
		prices[price.InstrumentID] = price
	}

	holdings := []HoldingView{}
	for _, instrument := range instruments {
		owned := byInstrument[instrument.ID]
		if len(owned) == 0 {
			continue
		}
		current, err := replay(owned)
		if err != nil {
			return nil, err
		}
		view := HoldingView{
			InstrumentID: instrument.ID,
			Kind:         instrument.Kind,
			Name:         instrument.Name,
			Quantity:     current.quantity,
			Cost:         current.cost,
			Realised:     current.realised,
		}
		if price, ok := prices[instrument.ID]; ok {
			view.Price = &price.Price
			view.PriceDate = &price.Date
			view.Value = paise(current.quantity, price.Price)
		}
		view.Unrealised = view.Value - view.Cost
		holdings = append(holdings, view)
	}
	return holdings, nil
}

func replay(trades []model.Trade) (position, error) {
	var lots []lot
	var realised int64

	for _, trade := range trades {
		if trade.Side == model.SideBuy {
			lots = append(lots, lot{quantity: trade.Quantity, cost: trade.Amount})
			continue
		}

		remaining := trade.Quantity
		realised += trade.Amount
		for remaining.IsPositive() {
			if len(lots) == 0 {
				return position{}, invalid("This would mean selling more on %s than you held.", trade.Date)
			}
			first := &lots[0]
			if first.quantity.LessThanOrEqual(remaining) {
				remaining = remaining.Sub(first.quantity)
				realised -= first.cost
				lots = lots[1:]
				continue
			}
			cost := decimal.NewFromInt(first.cost).Mul(remaining).Div(first.quantity).Round(0).IntPart()
			first.quantity = first.quantity.Sub(remaining)
			first.cost -= cost
			realised -= cost
			remaining = decimal.Zero
		}
	}

	result := position{quantity: decimal.Zero, realised: realised}
	for _, open := range lots {
		result.quantity = result.quantity.Add(open.quantity)
		result.cost += open.cost
	}
	return result, nil
}

func checkHoldings(tx *gorm.DB, instrumentID int64) error {
	var trades []model.Trade
	if err := tx.Where("instrument_id = ?", instrumentID).Order(tradeOrder).Find(&trades).Error; err != nil {
		return err
	}
	_, err := replay(trades)
	return err
}

func findOrCreateInstrument(tx *gorm.DB, kind, value string) (model.Instrument, error) {
	name, err := cleanName("Name", value)
	if err != nil {
		return model.Instrument{}, err
	}
	if kind != model.InstrumentStock && kind != model.InstrumentMutualFund {
		return model.Instrument{}, invalid("Choose a stock or a mutual fund.")
	}

	var matches []model.Instrument
	err = tx.Where("kind = ? AND lower(name) = ?", kind, strings.ToLower(name)).Limit(1).Find(&matches).Error
	if err != nil {
		return model.Instrument{}, err
	}
	if len(matches) > 0 {
		return matches[0], nil
	}
	instrument := model.Instrument{Kind: kind, Name: name}
	err = tx.Create(&instrument).Error
	return instrument, err
}

func removeUnusedInstrument(tx *gorm.DB, id int64) error {
	return tx.Exec(`
DELETE FROM instruments i
WHERE i.id = ?
  AND NOT EXISTS (SELECT 1 FROM trades t WHERE t.instrument_id = i.id)
  AND NOT EXISTS (SELECT 1 FROM sips s WHERE s.instrument_id = i.id)`, id).Error
}
