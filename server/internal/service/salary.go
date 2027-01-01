package service

import (
	"gorm.io/gorm"

	"fin/server/internal/model"
)

type SalaryInput struct {
	EffectiveFrom model.Date `json:"effectiveFrom"`
	Amount        int64      `json:"amount"`
	Payday        int        `json:"payday"`
	AccountID     int64      `json:"accountId"`
}

type SalaryView struct {
	model.Salary
	AccountName string `json:"accountName"`
}

func (s *Service) Salaries() ([]SalaryView, error) {
	salaries := []SalaryView{}
	err := s.db.Raw(`
SELECT s.*, a.name AS account_name
FROM salaries s
JOIN accounts a ON a.id = s.account_id
WHERE s.deleted_at IS NULL
ORDER BY s.effective_from DESC`).Scan(&salaries).Error
	return salaries, err
}

func (s *Service) CreateSalary(in SalaryInput) error {
	if in.EffectiveFrom == "" {
		return invalid("Choose the date this salary starts from.")
	}
	if in.Amount < 0 {
		return invalid("The salary can't be negative.")
	}
	if err := checkRange("The salary", in.Amount); err != nil {
		return err
	}
	if in.Payday < 1 || in.Payday > 31 {
		return invalid("Payday must be between 1 and 31.")
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		account, err := find[model.Account](tx, in.AccountID, "account")
		if err != nil {
			return err
		}
		if account.Archived {
			return conflict("%s is archived.", account.Name)
		}
		err = tx.Create(&model.Salary{
			EffectiveFrom: in.EffectiveFrom,
			Amount:        in.Amount,
			Payday:        in.Payday,
			AccountID:     in.AccountID,
		}).Error
		if err != nil {
			return err
		}
		return s.postDue(tx)
	})
}

func (s *Service) DeleteSalary(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		salary, err := find[model.Salary](tx.Clauses(forUpdate), id, "salary entry")
		if err != nil {
			return model.Deletion{}, err
		}
		return model.Deletion{
			Kind:   model.DeletedSalary,
			Label:  "Monthly salary",
			Date:   &salary.EffectiveFrom,
			Amount: &salary.Amount,
		}, tx.Delete(&salary).Error
	})
}

func (s *Service) postSalaries(tx *gorm.DB) error {
	var salaries []model.Salary
	if err := tx.Order("effective_from").Find(&salaries).Error; err != nil {
		return err
	}
	if len(salaries) == 0 {
		return nil
	}

	var postings []model.SalaryPosting
	if err := tx.Find(&postings).Error; err != nil {
		return err
	}
	posted := make(map[model.Date]bool, len(postings))
	for _, posting := range postings {
		posted[posting.Month] = true
	}

	var accounts []model.Account
	if err := tx.Find(&accounts).Error; err != nil {
		return err
	}
	byID := make(map[int64]model.Account, len(accounts))
	for _, account := range accounts {
		byID[account.ID] = account
	}

	var category model.Category
	if err := tx.Where("code = ?", model.CategorySalary).First(&category).Error; err != nil {
		return err
	}

	for _, due := range dueSalaries(salaries, posted, s.Today()) {
		account := byID[due.salary.AccountID]
		if account.Archived || due.date < account.OpeningDate {
			continue
		}
		entry := model.Transaction{
			Kind:       model.KindIncome,
			Date:       due.date,
			Amount:     due.salary.Amount,
			AccountID:  &account.ID,
			CategoryID: &category.ID,
			Note:       "Salary",
		}
		if err := tx.Create(&entry).Error; err != nil {
			return err
		}
		if err := tx.Create(&model.SalaryPosting{Month: due.month, TransactionID: &entry.ID}).Error; err != nil {
			return err
		}
	}
	return nil
}
