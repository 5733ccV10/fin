package service

import (
	"gorm.io/gorm"

	"fin/server/internal/model"
)

const (
	billOpen     = "open"
	billUnpaid   = "unpaid"
	billPartPaid = "part_paid"
	billOverdue  = "overdue"
	billPaid     = "paid"
	billOverpaid = "overpaid"
)

const billsQuery = `
SELECT
  b.*,
  (b.opening_amount + COALESCE(sum(t.amount) FILTER (WHERE t.kind = 'expense'), 0))::bigint AS total,
  COALESCE(sum(t.amount) FILTER (WHERE t.kind = 'card_payment'), 0)::bigint AS paid
FROM card_bills b
LEFT JOIN transactions t ON t.bill_id = b.id AND t.deleted_at IS NULL
`

type CardInput struct {
	Name         string `json:"name"`
	StatementDay int    `json:"statementDay"`
	DueDay       int    `json:"dueDay"`
	Archived     bool   `json:"archived"`
}

type NewCardInput struct {
	CardInput
	TrackFrom     model.Date `json:"trackFrom"`
	OpeningAmount int64      `json:"openingAmount"`
}

type BillInput struct {
	DueDate       model.Date `json:"dueDate"`
	OpeningAmount int64      `json:"openingAmount"`
}

type BillView struct {
	model.CardBill
	Total   int64  `json:"total"`
	Paid    int64  `json:"paid"`
	Left    int64  `json:"left" gorm:"-"`
	Opening bool   `json:"opening" gorm:"-"`
	Status  string `json:"status" gorm:"-"`
}

type CardView struct {
	model.Card
	Owed  int64      `json:"owed"`
	Bills []BillView `json:"bills"`
}

func (s *Service) Cards() ([]CardView, error) {
	var cards []model.Card
	if err := s.db.Order("archived, lower(name)").Find(&cards).Error; err != nil {
		return nil, err
	}
	bills, err := loadBills(s.db, "")
	if err != nil {
		return nil, err
	}
	byCard := map[int64][]BillView{}
	for _, bill := range bills {
		byCard[bill.CardID] = append(byCard[bill.CardID], bill)
	}

	today := s.Today()
	views := make([]CardView, 0, len(cards))
	for _, card := range cards {
		views = append(views, describeCard(card, byCard[card.ID], today))
	}
	return views, nil
}

func (s *Service) CreateCard(in NewCardInput) error {
	var card model.Card
	if err := fillCard(&card, in.CardInput); err != nil {
		return err
	}
	if err := s.checkPastDate("The date to track from", in.TrackFrom); err != nil {
		return err
	}
	if err := checkOpeningAmount(in.OpeningAmount); err != nil {
		return err
	}

	statement := billDateBefore(in.TrackFrom, card.StatementDay)
	card.OpeningDate = nextDay(statement)
	return s.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&card).Error; err != nil {
			return err
		}
		return tx.Create(&model.CardBill{
			CardID:        card.ID,
			StatementDate: statement,
			DueDate:       dueDate(statement, card.DueDay),
			OpeningAmount: in.OpeningAmount,
		}).Error
	})
}

func (s *Service) UpdateCard(id int64, in CardInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		card, err := find[model.Card](tx.Clauses(forUpdate), id, "card")
		if err != nil {
			return err
		}
		archiving := in.Archived && !card.Archived
		rescheduled := in.StatementDay != card.StatementDay || in.DueDay != card.DueDay
		if err := fillCard(&card, in); err != nil {
			return err
		}
		if err := tx.Save(&card).Error; err != nil {
			return err
		}
		if rescheduled {
			if err := s.rescheduleOpenBill(tx, card); err != nil {
				return err
			}
		}
		if !archiving {
			return nil
		}

		bills, err := loadBills(tx, "WHERE b.card_id = ?", id)
		if err != nil {
			return err
		}
		for _, bill := range bills {
			if bill.Total != bill.Paid {
				return conflict("Settle every bill of %s before archiving it.", card.Name)
			}
		}

		var used int64
		err = tx.Raw(`
SELECT count(*) FROM recurring_bills
WHERE deleted_at IS NULL AND card_id = ? AND (end_date IS NULL OR end_date >= ?)`, id, s.Today()).Scan(&used).Error
		if err != nil {
			return err
		}
		if used > 0 {
			return conflict("A recurring bill still uses %s. Change how it's paid first.", card.Name)
		}
		return nil
	})
}

func (s *Service) DeleteCard(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		card, err := find[model.Card](tx.Clauses(forUpdate), id, "card")
		if err != nil {
			return model.Deletion{}, err
		}
		err = checkUnused(tx, "card_id", id, card.Name, "Delete what uses it first, or archive it instead.")
		if err != nil {
			return model.Deletion{}, err
		}
		return model.Deletion{Kind: model.DeletedCard, Label: card.Name}, tx.Delete(&card).Error
	})
}

func (s *Service) UpdateBill(id int64, in BillInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		bill, err := find[model.CardBill](tx.Clauses(forUpdate), id, "bill")
		if err != nil {
			return err
		}
		card, err := find[model.Card](tx, bill.CardID, "card")
		if err != nil {
			return err
		}
		if in.DueDate == "" {
			return invalid("The due date is missing.")
		}
		if in.DueDate < bill.StatementDate {
			return invalid("The due date can't be before the bill is generated on %s.", bill.StatementDate)
		}
		if err := checkOpeningAmount(in.OpeningAmount); err != nil {
			return err
		}
		if in.OpeningAmount != 0 && !isOpeningBill(card, bill) {
			return invalid("This bill is added up from its expenses, so change those instead.")
		}
		bill.DueDate = in.DueDate
		bill.OpeningAmount = in.OpeningAmount
		return tx.Save(&bill).Error
	})
}

func (s *Service) rescheduleOpenBill(tx *gorm.DB, card model.Card) error {
	today := s.Today()
	var open []model.CardBill
	err := tx.Where("card_id = ? AND statement_date > ?", card.ID, today).Find(&open).Error
	if err != nil {
		return err
	}
	for _, bill := range open {
		bill.StatementDate = billDate(today, card.StatementDay)
		bill.DueDate = dueDate(bill.StatementDate, card.DueDay)
		if err := tx.Save(&bill).Error; err != nil {
			return err
		}
	}
	return nil
}

func billForExpense(tx *gorm.DB, entry model.Transaction, cardID int64, date model.Date) (*int64, error) {
	card, err := usableCard(tx, cardID, date)
	if err != nil {
		return nil, err
	}

	if entry.Kind == model.KindExpense && entry.BillID != nil && entry.Date == date {
		current, err := find[model.CardBill](tx, *entry.BillID, "bill")
		if err != nil {
			return nil, err
		}
		if current.CardID == cardID {
			return entry.BillID, nil
		}
	}

	statement := billDate(date, card.StatementDay)
	var matches []model.CardBill
	err = tx.Where("card_id = ? AND statement_date = ?", cardID, statement).Limit(1).Find(&matches).Error
	if err != nil {
		return nil, err
	}
	if len(matches) > 0 {
		return &matches[0].ID, nil
	}
	bill := model.CardBill{
		CardID:        cardID,
		StatementDate: statement,
		DueDate:       dueDate(statement, card.DueDay),
	}
	if err := tx.Create(&bill).Error; err != nil {
		return nil, err
	}
	return &bill.ID, nil
}

func usableCard(tx *gorm.DB, id int64, date model.Date) (model.Card, error) {
	if id == 0 {
		return model.Card{}, invalid("Choose a card.")
	}
	card, err := find[model.Card](tx.Clauses(forUpdate), id, "card")
	if err != nil {
		return card, err
	}
	if card.Archived {
		return card, conflict("%s is archived.", card.Name)
	}
	if date < card.OpeningDate {
		return card, invalid("%s is tracked from %s. Anything earlier belongs to the bill you started with.", card.Name, card.OpeningDate)
	}
	return card, nil
}

func checkBillPayment(tx *gorm.DB, entry model.Transaction, billID, amount int64) error {
	if billID == 0 {
		return invalid("Choose the bill you're paying.")
	}
	if _, err := find[model.CardBill](tx.Clauses(forUpdate), billID, "bill"); err != nil {
		return err
	}
	bills, err := loadBills(tx, "WHERE b.id = ?", billID)
	if err != nil {
		return err
	}
	var left int64
	for _, bill := range bills {
		left = bill.Total - bill.Paid
	}
	if entry.Kind == model.KindCardPayment && entry.BillID != nil && *entry.BillID == billID {
		left += entry.Amount
	}
	if amount > left {
		return invalid("That's more than what's left to pay on this bill.")
	}
	return nil
}

func loadBills(tx *gorm.DB, where string, args ...any) ([]BillView, error) {
	var bills []BillView
	err := tx.Raw(billsQuery+where+" GROUP BY b.id ORDER BY b.statement_date DESC", args...).Scan(&bills).Error
	return bills, err
}

func describeCard(card model.Card, bills []BillView, today model.Date) CardView {
	view := CardView{Card: card, Bills: []BillView{}}
	for _, bill := range bills {
		bill.Left = bill.Total - bill.Paid
		bill.Opening = isOpeningBill(card, bill.CardBill)
		bill.Status = billStatus(bill, today)
		view.Owed += bill.Left
		view.Bills = append(view.Bills, bill)
	}
	return view
}

func billStatus(bill BillView, today model.Date) string {
	left := bill.Total - bill.Paid
	switch {
	case left < 0:
		return billOverpaid
	case bill.StatementDate > today:
		return billOpen
	case left == 0:
		return billPaid
	case bill.DueDate < today:
		return billOverdue
	case bill.Paid > 0:
		return billPartPaid
	default:
		return billUnpaid
	}
}

func isOpeningBill(card model.Card, bill model.CardBill) bool {
	return bill.StatementDate < card.OpeningDate
}

func fillCard(card *model.Card, in CardInput) error {
	name, err := cleanName("Name", in.Name)
	if err != nil {
		return err
	}
	if in.StatementDay < 1 || in.StatementDay > 31 {
		return invalid("The day the bill is generated must be between 1 and 31.")
	}
	if in.DueDay < 1 || in.DueDay > 31 {
		return invalid("The due day must be between 1 and 31.")
	}
	card.Name = name
	card.StatementDay = in.StatementDay
	card.DueDay = in.DueDay
	card.Archived = in.Archived
	return nil
}

func checkOpeningAmount(amount int64) error {
	if amount < 0 {
		return invalid("The unpaid amount can't be negative.")
	}
	return checkRange("The unpaid amount", amount)
}
