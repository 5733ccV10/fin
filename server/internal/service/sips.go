package service

import (
	"github.com/shopspring/decimal"
	"gorm.io/gorm"

	"fin/server/internal/model"
)

const instalmentUnrecorded = `NOT EXISTS (
  SELECT 1 FROM trades t WHERE t.id = n.trade_id AND t.deleted_at IS NULL
)`

type SipInput struct {
	Name      string      `json:"name"`
	Code      *string     `json:"code"`
	AccountID int64       `json:"accountId"`
	Amount    int64       `json:"amount"`
	Day       int         `json:"day"`
	StartDate model.Date  `json:"startDate"`
	EndDate   *model.Date `json:"endDate"`
}

type NewSipInput struct {
	SipInput
	HeldUnits *decimal.Decimal `json:"heldUnits"`
	HeldCost  int64            `json:"heldCost"`
}

type SipAmountInput struct {
	Month  model.Date `json:"month"`
	Amount int64      `json:"amount"`
}

type SipView struct {
	model.Sip
	Name          string            `json:"name"`
	AccountName   string            `json:"accountName"`
	CurrentAmount int64             `json:"currentAmount"`
	Changes       []model.SipChange `json:"changes" gorm:"-"`
}

type InstalmentView struct {
	model.SipInstalment
	Name        string `json:"name"`
	AccountName string `json:"accountName"`
	Amount      int64  `json:"amount"`
}

type InstalmentInput struct {
	Date     model.Date      `json:"date"`
	Quantity decimal.Decimal `json:"quantity"`
	Price    decimal.Decimal `json:"price"`
	Amount   int64           `json:"amount"`
}

type SkipInput struct {
	Skipped bool `json:"skipped"`
}

func (s *Service) Sips() ([]SipView, error) {
	sips := []SipView{}
	err := s.db.Raw(`
SELECT s.*, i.name, a.name AS account_name, `+sipAmountBy("?")+` AS current_amount
FROM sips s
JOIN instruments i ON i.id = s.instrument_id
JOIN accounts a ON a.id = s.account_id
WHERE s.deleted_at IS NULL
ORDER BY lower(i.name), s.id`, monthStart(s.Today())).Scan(&sips).Error
	if err != nil {
		return nil, err
	}

	var changes []model.SipChange
	if err := s.db.Order("month").Find(&changes).Error; err != nil {
		return nil, err
	}
	bySip := map[int64][]model.SipChange{}
	for _, change := range changes {
		bySip[change.SipID] = append(bySip[change.SipID], change)
	}
	for i := range sips {
		sips[i].Changes = append([]model.SipChange{}, bySip[sips[i].ID]...)
	}
	return sips, nil
}

func sipAmountBy(month string) string {
	return `COALESCE(
  (SELECT c.amount FROM sip_changes c WHERE c.sip_id = s.id AND c.month <= ` + month + ` ORDER BY c.month DESC LIMIT 1),
  s.amount
)`
}

func (s *Service) OpenInstalments() ([]InstalmentView, error) {
	instalments := []InstalmentView{}
	err := s.db.Raw(`
SELECT n.*, i.name, a.name AS account_name, ` + sipAmountBy("n.month") + ` AS amount
FROM sip_instalments n
JOIN sips s ON s.id = n.sip_id
JOIN instruments i ON i.id = s.instrument_id
JOIN accounts a ON a.id = s.account_id
WHERE s.deleted_at IS NULL AND ` + instalmentUnrecorded + `
ORDER BY n.skipped, n.due_date, lower(i.name)`).Scan(&instalments).Error
	return instalments, err
}

func (s *Service) CreateSip(in NewSipInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		var sip model.Sip
		if err := fillSip(tx, &sip, in.SipInput); err != nil {
			return err
		}
		if err := tx.Create(&sip).Error; err != nil {
			return err
		}
		if err := s.addHeldUnits(tx, sip, in); err != nil {
			return err
		}
		return s.postDue(tx)
	})
}

func (s *Service) addHeldUnits(tx *gorm.DB, sip model.Sip, in NewSipInput) error {
	if in.HeldUnits == nil {
		if in.HeldCost != 0 {
			return invalid("Enter the units you already hold too.")
		}
		return nil
	}
	instrument, err := find[model.Instrument](tx, sip.InstrumentID, "investment")
	if err != nil {
		return err
	}
	var trade model.Trade
	return s.saveTrade(tx, &trade, instrument, TradeInput{
		Opening:  true,
		Date:     min(sip.StartDate, s.Today()),
		Quantity: *in.HeldUnits,
		Amount:   in.HeldCost,
		Note:     "Held before adding the SIP",
	})
}

func (s *Service) ChangeSipAmount(id int64, in SipAmountInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		sip, err := find[model.Sip](tx.Clauses(forUpdate), id, "SIP")
		if err != nil {
			return err
		}
		if in.Month == "" {
			return invalid("Choose the month.")
		}
		month := monthStart(in.Month)
		if month <= monthStart(sip.StartDate) {
			return invalid("To change the amount from the start, edit the SIP instead.")
		}
		if sip.EndDate != nil && month > *sip.EndDate {
			return invalid("The SIP ends before that month.")
		}
		if err := checkAmount("The amount", in.Amount); err != nil {
			return err
		}

		var before int64
		err = tx.Raw("SELECT "+sipAmountBy("?")+" FROM sips s WHERE s.id = ?", addMonths(month, -1), id).Scan(&before).Error
		if err != nil {
			return err
		}
		if in.Amount == before {
			return tx.Exec("DELETE FROM sip_changes WHERE sip_id = ? AND month = ?", id, month).Error
		}
		return tx.Exec(`
INSERT INTO sip_changes (sip_id, month, amount) VALUES (?, ?, ?)
ON CONFLICT (sip_id, month) DO UPDATE SET amount = EXCLUDED.amount`, id, month, in.Amount).Error
	})
}

func (s *Service) UpdateSip(id int64, in SipInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		sip, err := find[model.Sip](tx.Clauses(forUpdate), id, "SIP")
		if err != nil {
			return err
		}
		previous := sip.InstrumentID
		if err := fillSip(tx, &sip, in); err != nil {
			return err
		}
		if err := tx.Save(&sip).Error; err != nil {
			return err
		}
		err = tx.Exec("DELETE FROM sip_changes WHERE sip_id = ? AND month <= ?", id, monthStart(sip.StartDate)).Error
		if err != nil {
			return err
		}
		err = tx.Exec("DELETE FROM sip_instalments n WHERE n.sip_id = ? AND NOT n.skipped AND "+instalmentUnrecorded, id).Error
		if err != nil {
			return err
		}
		if previous != sip.InstrumentID {
			if err := removeUnusedInstrument(tx, previous); err != nil {
				return err
			}
		}
		return s.postDue(tx)
	})
}

func (s *Service) DeleteSip(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		sip, err := find[model.Sip](tx.Clauses(forUpdate), id, "SIP")
		if err != nil {
			return model.Deletion{}, err
		}
		instrument, err := find[model.Instrument](tx, sip.InstrumentID, "investment")
		if err != nil {
			return model.Deletion{}, err
		}
		return model.Deletion{
			Kind:   model.DeletedSip,
			Label:  instrument.Name,
			Date:   &sip.StartDate,
			Amount: &sip.Amount,
		}, tx.Delete(&sip).Error
	})
}

func openInstalment(tx *gorm.DB, id int64) (model.SipInstalment, error) {
	instalment, err := find[model.SipInstalment](tx.Clauses(forUpdate), id, "instalment")
	if err != nil {
		return instalment, err
	}
	recorded, err := isLive[model.Trade](tx, instalment.TradeID)
	if err == nil && recorded {
		err = conflict("This instalment is already recorded.")
	}
	return instalment, err
}

func (s *Service) RecordInstalment(id int64, in InstalmentInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		instalment, err := openInstalment(tx, id)
		if err != nil {
			return err
		}
		sip, err := find[model.Sip](tx, instalment.SipID, "SIP")
		if err != nil {
			return err
		}
		instrument, err := find[model.Instrument](tx, sip.InstrumentID, "investment")
		if err != nil {
			return err
		}

		var trade model.Trade
		err = s.saveTrade(tx, &trade, instrument, TradeInput{
			Side:      model.SideBuy,
			Date:      in.Date,
			Quantity:  in.Quantity,
			Price:     in.Price,
			Amount:    in.Amount,
			AccountID: &sip.AccountID,
			Note:      "SIP instalment",
		})
		if err != nil {
			return err
		}
		instalment.TradeID = &trade.ID
		instalment.Skipped = false
		return tx.Save(&instalment).Error
	})
}

func (s *Service) SkipInstalment(id int64, in SkipInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		instalment, err := openInstalment(tx, id)
		if err != nil {
			return err
		}
		instalment.Skipped = in.Skipped
		instalment.TradeID = nil
		return tx.Save(&instalment).Error
	})
}

func (s *Service) addInstalments(tx *gorm.DB) error {
	var sips []model.Sip
	if err := tx.Find(&sips).Error; err != nil {
		return err
	}
	for _, sip := range sips {
		for _, due := range dueInstalments(sip, s.Today()) {
			err := tx.Exec(`
INSERT INTO sip_instalments (sip_id, month, due_date) VALUES (?, ?, ?)
ON CONFLICT (sip_id, month) DO NOTHING`, sip.ID, due.month, due.date).Error
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func fillSip(tx *gorm.DB, sip *model.Sip, in SipInput) error {
	if in.StartDate == "" {
		return invalid("Choose the start date.")
	}
	if in.EndDate != nil && *in.EndDate < in.StartDate {
		return invalid("The end date is before the start date.")
	}
	if in.Day < 1 || in.Day > 31 {
		return invalid("The day must be between 1 and 31.")
	}
	if err := checkAmount("The amount", in.Amount); err != nil {
		return err
	}
	if err := usableAccount(tx, in.AccountID, in.StartDate); err != nil {
		return err
	}
	instrument, err := findOrCreateInstrument(tx, model.InstrumentMutualFund, in.Name, in.Code)
	if err != nil {
		return err
	}
	sip.InstrumentID = instrument.ID
	sip.AccountID = in.AccountID
	sip.Amount = in.Amount
	sip.Day = in.Day
	sip.StartDate = in.StartDate
	sip.EndDate = in.EndDate
	return nil
}
