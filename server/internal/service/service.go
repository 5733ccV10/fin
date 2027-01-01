package service

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"fin/server/internal/model"
)

const (
	maxAmount   = int64(10_000_000_000_000)
	maxQuantity = int64(1_000_000_000)
	maxPrice    = int64(10_000_000)
	maxName     = 100
	maxNote     = 500
	dueLock     = int64(70_110)
)

var forUpdate = clause.Locking{Strength: "UPDATE"}

type Service struct {
	db            *gorm.DB
	now           func() time.Time
	priceProblems sync.Map
}

func New(db *gorm.DB) *Service {
	return &Service{db: db, now: time.Now}
}

type Error struct {
	Status  int
	Message string
}

func (e *Error) Error() string {
	return e.Message
}

func invalid(format string, args ...any) error {
	return &Error{Status: http.StatusUnprocessableEntity, Message: fmt.Sprintf(format, args...)}
}

func conflict(format string, args ...any) error {
	return &Error{Status: http.StatusConflict, Message: fmt.Sprintf(format, args...)}
}

func (s *Service) Today() model.Date {
	return model.DateOf(s.now())
}

func (s *Service) PostDue() error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		return s.postDue(tx)
	})
}

func (s *Service) postDue(tx *gorm.DB) error {
	if err := lockDue(tx); err != nil {
		return err
	}
	if err := s.postSalaries(tx); err != nil {
		return err
	}
	if err := s.postRecurring(tx); err != nil {
		return err
	}
	return s.addInstalments(tx)
}

func lockDue(tx *gorm.DB) error {
	return tx.Exec("SELECT pg_advisory_xact_lock(?)", dueLock).Error
}

func find[T any](tx *gorm.DB, id int64, what string) (T, error) {
	var row T
	err := tx.Where("id = ?", id).First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return row, &Error{Status: http.StatusNotFound, Message: fmt.Sprintf("That %s no longer exists.", what)}
	}
	return row, err
}

func (s *Service) checkPastDate(label string, date model.Date) error {
	if date == "" {
		return invalid("%s is missing.", label)
	}
	if date > s.Today() {
		return invalid("%s can't be in the future.", label)
	}
	return nil
}

func cleanName(label, value string) (string, error) {
	name := strings.TrimSpace(value)
	if name == "" {
		return "", invalid("%s is missing.", label)
	}
	if utf8.RuneCountInString(name) > maxName {
		return "", invalid("%s can't be longer than %d characters.", label, maxName)
	}
	return name, nil
}

func cleanNote(value string) (string, error) {
	note := strings.TrimSpace(value)
	if utf8.RuneCountInString(note) > maxNote {
		return "", invalid("The note can't be longer than %d characters.", maxNote)
	}
	return note, nil
}

func checkAmount(label string, amount int64) error {
	if amount <= 0 {
		return invalid("%s must be more than zero.", label)
	}
	return checkRange(label, amount)
}

func checkCharges(amount int64) error {
	if amount < 0 {
		return invalid("Charges can't be negative.")
	}
	return checkRange("Charges", amount)
}

func checkRange(label string, amount int64) error {
	if amount > maxAmount || amount < -maxAmount {
		return invalid("%s is too large.", label)
	}
	return nil
}

func checkQuantity(label string, quantity decimal.Decimal) error {
	if err := checkDecimal(label, quantity, 6, maxQuantity); err != nil {
		return err
	}
	if !quantity.IsPositive() {
		return invalid("%s must be more than zero.", label)
	}
	return nil
}

func checkPrice(label string, price decimal.Decimal, allowZero bool) error {
	if err := checkDecimal(label, price, 4, maxPrice); err != nil {
		return err
	}
	if price.IsNegative() || (price.IsZero() && !allowZero) {
		return invalid("%s must be more than zero.", label)
	}
	return nil
}

func checkDecimal(label string, value decimal.Decimal, places int32, limit int64) error {
	if value.Exponent() < -places {
		return invalid("%s can't have more than %d decimal places.", label, places)
	}
	if value.Exponent() > 12 || value.GreaterThan(decimal.NewFromInt(limit)) {
		return invalid("%s is too large.", label)
	}
	return nil
}

func paise(quantity, price decimal.Decimal) int64 {
	return quantity.Mul(price).Shift(2).Round(0).IntPart()
}
