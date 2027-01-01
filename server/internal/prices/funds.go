package prices

import (
	"context"
	"errors"
	"strings"
	"time"

	"fin/server/internal/model"
)

const fundsAddress = "https://portal.amfiindia.com/spages/NAVAll.txt"

func loadFunds(ctx context.Context, _, _ model.Date) ([]model.Listing, error) {
	body, err := download(ctx, fundsAddress)
	if err != nil {
		return nil, err
	}
	return parseFunds(string(body))
}

func parseFunds(text string) ([]model.Listing, error) {
	var header columns
	var width int
	listings := []model.Listing{}
	seen := map[string]bool{}

	for line := range strings.Lines(text) {
		row := strings.Split(strings.TrimSpace(line), ";")
		if len(row) == 1 {
			continue
		}
		if header == nil {
			var err error
			header, err = readHeader(row, "Scheme Code", "Scheme Name", "Net Asset Value", "Date")
			if err != nil {
				return nil, err
			}
			width = len(row)
			continue
		}
		if len(row) != width {
			continue
		}

		code := header.value(row, "Scheme Code")
		price, ok := readPrice(header.value(row, "Net Asset Value"))
		day, err := time.Parse("02-Jan-2006", header.value(row, "Date"))
		if code == "" || seen[code] || !ok || err != nil {
			continue
		}
		seen[code] = true
		listings = append(listings, model.Listing{
			Kind:  model.InstrumentMutualFund,
			Code:  code,
			Name:  fundName(header, row),
			Date:  model.DateOf(day),
			Price: price,
		})
	}
	if len(listings) == 0 {
		return nil, errors.New("the file has no fund prices in it")
	}
	return listings, nil
}

func fundName(header columns, row []string) string {
	parts := []string{}
	for _, column := range []string{"Scheme Name", "Plan", "Option"} {
		if part := header.value(row, column); part != "" && part != "-" {
			parts = append(parts, part)
		}
	}
	return strings.Join(parts, " - ")
}
