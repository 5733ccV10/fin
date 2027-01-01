package prices

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"fin/server/internal/model"
)

const (
	userAgent   = "Mozilla/5.0 (compatible; personal-finance-tracker)"
	maxDownload = 64 << 20
	maxPrice    = 10_000_000
)

var (
	errNotPublished = errors.New("the file isn't published")
	client          = &http.Client{Timeout: time.Minute}
)

type Source struct {
	Kind      string
	ReadyHour int
	Load      func(ctx context.Context, today, latest model.Date) ([]model.Listing, error)
}

var Sources = []Source{
	{Kind: model.InstrumentMutualFund, ReadyHour: 23, Load: loadFunds},
	{Kind: model.InstrumentStock, ReadyHour: 20, Load: loadStocks},
}

func (s Source) Fresh(downloadedAt, now time.Time) bool {
	ready := time.Date(now.Year(), now.Month(), now.Day(), s.ReadyHour, 0, 0, 0, now.Location())
	if now.Before(ready) {
		ready = ready.AddDate(0, 0, -1)
	}
	return !downloadedAt.Before(ready)
}

func download(ctx context.Context, address string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("User-Agent", userAgent)
	host := request.URL.Host

	response, err := client.Do(request)
	if err != nil {
		var failed *url.Error
		if errors.As(err, &failed) {
			err = failed.Err
		}
		return nil, fmt.Errorf("couldn't reach %s: %w", host, err)
	}
	defer response.Body.Close()

	if response.StatusCode == http.StatusNotFound {
		return nil, errNotPublished
	}
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s answered with status %d", host, response.StatusCode)
	}
	body, err := readAll(response.Body)
	if err != nil {
		return nil, fmt.Errorf("the download from %s stopped: %w", host, err)
	}
	return body, nil
}

func readAll(from io.Reader) ([]byte, error) {
	body, err := io.ReadAll(io.LimitReader(from, maxDownload+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxDownload {
		return nil, errors.New("the file is too large")
	}
	return bytes.TrimPrefix(body, []byte("\uFEFF")), nil
}

type columns map[string]int

func readHeader(fields []string, required ...string) (columns, error) {
	found := columns{}
	for i, field := range fields {
		found[strings.TrimSpace(field)] = i
	}
	for _, name := range required {
		if _, ok := found[name]; !ok {
			return nil, fmt.Errorf("the file's format has changed: it has no %q column", name)
		}
	}
	return found, nil
}

func (c columns) value(row []string, name string) string {
	index, ok := c[name]
	if !ok || index >= len(row) {
		return ""
	}
	return strings.TrimSpace(row[index])
}

func readPrice(text string) (decimal.Decimal, bool) {
	price, err := decimal.NewFromString(text)
	if err != nil {
		return decimal.Zero, false
	}
	price = price.Round(4)
	return price, price.IsPositive() && price.LessThanOrEqual(decimal.NewFromInt(maxPrice))
}
