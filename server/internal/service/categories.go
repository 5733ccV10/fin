package service

import (
	"gorm.io/gorm"

	"fin/server/internal/model"
)

type CategoryInput struct {
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Archived bool   `json:"archived"`
}

func (s *Service) Categories() ([]model.Category, error) {
	categories := []model.Category{}
	err := s.db.Order("kind, archived, lower(name)").Find(&categories).Error
	return categories, err
}

func (s *Service) CreateCategory(in CategoryInput) error {
	name, err := cleanName("Name", in.Name)
	if err != nil {
		return err
	}
	if in.Kind != model.KindExpense && in.Kind != model.KindIncome {
		return invalid("Choose whether this is for spending or income.")
	}
	return s.db.Create(&model.Category{Name: name, Kind: in.Kind}).Error
}

func (s *Service) UpdateCategory(id int64, in CategoryInput) error {
	name, err := cleanName("Name", in.Name)
	if err != nil {
		return err
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		category, err := find[model.Category](tx.Clauses(forUpdate), id, "category")
		if err != nil {
			return err
		}
		if in.Archived && category.Code != nil {
			return conflict("%s is used by the app and can't be archived.", category.Name)
		}
		category.Name = name
		category.Archived = in.Archived
		return tx.Save(&category).Error
	})
}

func (s *Service) DeleteCategory(id int64) error {
	return s.remove(func(tx *gorm.DB) (model.Deletion, error) {
		category, err := find[model.Category](tx.Clauses(forUpdate), id, "category")
		if err != nil {
			return model.Deletion{}, err
		}
		if category.Code != nil {
			return model.Deletion{}, conflict("%s is used by the app and can't be deleted.", category.Name)
		}
		err = checkUnused(tx, "category_id", id, category.Name, "Change what uses it first, or archive it instead.")
		if err != nil {
			return model.Deletion{}, err
		}
		return model.Deletion{Kind: model.DeletedCategory, Label: category.Name}, tx.Delete(&category).Error
	})
}
