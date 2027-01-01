package service

import (
	"context"
	"log"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"fin/server/internal/model"
	"fin/server/internal/prices"
)

const (
	listingLimit   = 40
	listingBatch   = 1000
	listingMaxDays = 90
)

type MatchInput struct {
	Code *string `json:"code"`
}

type PriceSource struct {
	Kind         string     `json:"kind"`
	DownloadedAt *time.Time `json:"downloadedAt"`
	Problem      string     `json:"problem"`
}

func (s *Service) Listings(kind, text string) ([]model.Listing, error) {
	listings := []model.Listing{}
	words := strings.Fields(text)
	if len(words) == 0 {
		return listings, nil
	}
	query := s.db.Where("kind = ?", kind)
	for _, word := range words {
		query = query.Where("name ILIKE ?", "%"+escapeLike(word)+"%")
	}
	phrase := escapeLike(strings.Join(words, " "))
	err := query.
		Order(clause.OrderBy{Expression: clause.Expr{
			SQL:  "name ILIKE ? DESC, name ILIKE ? DESC, length(name), name",
			Vars: []any{"%(" + phrase + ")", phrase + "%"},
		}}).
		Limit(listingLimit).
		Find(&listings).Error
	return listings, err
}

func (s *Service) PriceSources() ([]PriceSource, error) {
	var downloads []model.PriceDownload
	if err := s.db.Find(&downloads).Error; err != nil {
		return nil, err
	}
	sources := []PriceSource{}
	for _, source := range prices.Sources {
		view := PriceSource{Kind: source.Kind}
		for _, done := range downloads {
			if done.Kind == source.Kind {
				view.DownloadedAt = &done.DownloadedAt
			}
		}
		if problem, ok := s.priceProblems.Load(source.Kind); ok {
			view.Problem = problem.(string)
		}
		sources = append(sources, view)
	}
	return sources, nil
}

func (s *Service) RefreshPrices(ctx context.Context) {
	for _, source := range prices.Sources {
		err := s.refreshSource(ctx, source)
		if ctx.Err() != nil {
			return
		}
		if err != nil {
			log.Printf("Couldn't update the %s prices: %v", source.Kind, err)
			s.priceProblems.Store(source.Kind, err.Error())
			continue
		}
		s.priceProblems.Delete(source.Kind)
	}
}

func (s *Service) refreshSource(ctx context.Context, source prices.Source) error {
	var downloads []model.PriceDownload
	if err := s.db.Where("kind = ?", source.Kind).Find(&downloads).Error; err != nil {
		return err
	}
	if len(downloads) > 0 && source.Fresh(downloads[0].DownloadedAt, s.now()) {
		return nil
	}

	var latest model.Date
	err := s.db.Raw("SELECT max(date) FROM listings WHERE kind = ?", source.Kind).Row().Scan(&latest)
	if err != nil {
		return err
	}
	listings, err := source.Load(ctx, s.Today(), latest)
	if err != nil {
		return err
	}
	return s.saveListings(source.Kind, listings)
}

func (s *Service) saveListings(kind string, listings []model.Listing) error {
	oldest := model.DateOf(s.now().AddDate(0, 0, -listingMaxDays))
	recent := []model.Listing{}
	for _, listing := range listings {
		if listing.Date >= oldest {
			recent = append(recent, listing)
		}
	}

	return s.db.Transaction(func(tx *gorm.DB) error {
		if len(recent) > 0 {
			err := tx.Clauses(clause.OnConflict{
				Columns:   []clause.Column{{Name: "kind"}, {Name: "code"}},
				DoUpdates: clause.AssignmentColumns([]string{"name", "date", "price"}),
			}).CreateInBatches(&recent, listingBatch).Error
			if err != nil {
				return err
			}
			if err := copyPrices(tx, "i.kind = ?", kind); err != nil {
				return err
			}
			log.Printf("Downloaded %d %s prices", len(recent), kind)
		}
		err := tx.Exec(`
DELETE FROM listings l
WHERE l.kind = ? AND l.date < ?
  AND NOT EXISTS (SELECT 1 FROM instruments i WHERE i.kind = l.kind AND i.code = l.code)`, kind, oldest).Error
		if err != nil {
			return err
		}
		return tx.Exec(`
INSERT INTO price_downloads (kind, downloaded_at) VALUES (?, ?)
ON CONFLICT (kind) DO UPDATE SET downloaded_at = EXCLUDED.downloaded_at`, kind, s.now()).Error
	})
}

func (s *Service) MatchInstrument(id int64, in MatchInput) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		instrument, err := find[model.Instrument](tx.Clauses(forUpdate), id, "investment")
		if err != nil {
			return err
		}
		return matchInstrument(tx, &instrument, in.Code)
	})
}

func matchInstrument(tx *gorm.DB, instrument *model.Instrument, code *string) error {
	if sameCode(instrument.Code, code) {
		return nil
	}
	if code != nil {
		var listed int64
		err := tx.Model(&model.Listing{}).Where("kind = ? AND code = ?", instrument.Kind, *code).Count(&listed).Error
		if err != nil {
			return err
		}
		if listed == 0 {
			return invalid("That daily price isn't in the list any more. Search for it again.")
		}
		var others []model.Instrument
		err = tx.Where("kind = ? AND code = ? AND id <> ?", instrument.Kind, *code, instrument.ID).Limit(1).Find(&others).Error
		if err != nil {
			return err
		}
		if len(others) > 0 {
			return conflict("%s already uses that daily price. Use that name instead.", others[0].Name)
		}
	}

	instrument.Code = code
	if err := tx.Save(instrument).Error; err != nil {
		return err
	}
	if err := tx.Exec("DELETE FROM prices WHERE instrument_id = ? AND downloaded", instrument.ID).Error; err != nil {
		return err
	}
	return copyPrices(tx, "i.id = ?", instrument.ID)
}

func copyPrices(tx *gorm.DB, condition string, value any) error {
	return tx.Exec(`
INSERT INTO prices (instrument_id, date, price, downloaded)
SELECT i.id, l.date, l.price, true
FROM instruments i
JOIN listings l ON l.kind = i.kind AND l.code = i.code
WHERE `+condition+`
ON CONFLICT (instrument_id, date) DO UPDATE SET price = EXCLUDED.price WHERE prices.downloaded`, value).Error
}

func sameCode(a, b *string) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func escapeLike(text string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(text)
}
