package prices

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"

	"fin/server/internal/model"
)

const (
	stocksAddress = "https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_%s_F_0000.csv.zip"
	daysToTry     = 10
)

var stockSeries = []string{"EQ", "BE", "BZ", "SM", "ST", "SZ"}

func loadStocks(ctx context.Context, today, latest model.Date) ([]model.Listing, error) {
	for back := range daysToTry {
		day := model.DateOf(today.Time().AddDate(0, 0, -back))
		if day <= latest {
			return nil, nil
		}
		body, err := download(ctx, fmt.Sprintf(stocksAddress, strings.ReplaceAll(string(day), "-", "")))
		if errors.Is(err, errNotPublished) {
			continue
		}
		if err != nil {
			return nil, err
		}
		file, err := unzip(body)
		if err != nil {
			return nil, err
		}
		return parseStocks(file)
	}
	return nil, fmt.Errorf("NSE has no price file for the last %d days", daysToTry)
}

func unzip(body []byte) ([]byte, error) {
	archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		return nil, errors.New("NSE sent something other than its price file")
	}
	if len(archive.File) == 0 {
		return nil, errors.New("NSE's price file is empty")
	}
	file, err := archive.File[0].Open()
	if err != nil {
		return nil, err
	}
	defer file.Close()
	return readAll(file)
}

func parseStocks(file []byte) ([]model.Listing, error) {
	reader := csv.NewReader(bytes.NewReader(file))
	reader.FieldsPerRecord = -1
	reader.LazyQuotes = true

	first, err := reader.Read()
	if err != nil {
		return nil, fmt.Errorf("NSE's price file can't be read: %w", err)
	}
	header, err := readHeader(first, "TradDt", "ISIN", "TckrSymb", "SctySrs", "ClsPric")
	if err != nil {
		return nil, err
	}

	listings := []model.Listing{}
	seen := map[string]bool{}
	for {
		row, err := reader.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("NSE's price file can't be read: %w", err)
		}
		if !slices.Contains(stockSeries, header.value(row, "SctySrs")) {
			continue
		}

		code := header.value(row, "ISIN")
		price, ok := readPrice(header.value(row, "ClsPric"))
		day, err := model.ParseDate(header.value(row, "TradDt"))
		if code == "" || seen[code] || !ok || err != nil {
			continue
		}
		seen[code] = true
		listings = append(listings, model.Listing{
			Kind:  model.InstrumentStock,
			Code:  code,
			Name:  stockName(header.value(row, "FinInstrmNm"), header.value(row, "TckrSymb")),
			Date:  day,
			Price: price,
		})
	}
	if len(listings) == 0 {
		return nil, errors.New("NSE's price file has no stock prices in it")
	}
	return listings, nil
}

func stockName(company, symbol string) string {
	if company == "" || company == symbol {
		return symbol
	}
	return fmt.Sprintf("%s (%s)", company, symbol)
}
