package prices

import (
	"testing"
	"time"

	"fin/server/internal/model"
)

const fundsFile = `Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date

Open Ended Schemes(Children’s Fund - Childrens' Fund)

Axis Mutual Fund

135762;INF846K01WO1;-;Axis Children's Fund;Direct Plan;Growth Option;31.3995;31-Dec-2026
130947;INF109KA1I84;-;ICICI Prudential Corporate Bond Fund;;;14.9782;24-Apr-2020
148304;INF090I01VZ8;-;Franklin India Credit Risk Fund;Direct Plan;Growth;0.0000;31-Dec-2026
`

const stocksFile = `TradDt,ISIN,TckrSymb,SctySrs,FinInstrmNm,ClsPric
2026-12-31,INE002A01018,RELIANCE,EQ,RELIANCE INDUSTRIES LTD,1500.50
2026-12-31,INE002A01018,RELIANCE,BL,RELIANCE INDUSTRIES LTD,1499.00
2026-12-31,IN0020200000,GOVBOND,GS,GOVERNMENT BOND,101.00
2026-12-31,INE467B01029,TCS,EQ,,3200.00
`

func checkListing(t *testing.T, got model.Listing, code, name, date, price string) {
	t.Helper()
	if got.Code != code || got.Name != name || string(got.Date) != date || got.Price.String() != price {
		t.Fatalf("got %+v", got)
	}
}

func TestParseFunds(t *testing.T) {
	listings, err := parseFunds(fundsFile)
	if err != nil {
		t.Fatal(err)
	}
	if len(listings) != 2 {
		t.Fatalf("got %d funds, want 2", len(listings))
	}
	checkListing(t, listings[0], "135762", "Axis Children's Fund - Direct Plan - Growth Option", "2026-12-31", "31.3995")
	checkListing(t, listings[1], "130947", "ICICI Prudential Corporate Bond Fund", "2020-04-24", "14.9782")
}

func TestParseFundsRejectsOtherFiles(t *testing.T) {
	for _, text := range []string{"", "<html></html>", "a;b;c\n1;2;3\n"} {
		if _, err := parseFunds(text); err == nil {
			t.Errorf("%q: expected an error", text)
		}
	}
}

func TestParseStocks(t *testing.T) {
	listings, err := parseStocks([]byte(stocksFile))
	if err != nil {
		t.Fatal(err)
	}
	if len(listings) != 2 {
		t.Fatalf("got %d stocks, want 2", len(listings))
	}
	checkListing(t, listings[0], "INE002A01018", "RELIANCE INDUSTRIES LTD (RELIANCE)", "2026-12-31", "1500.5")
	checkListing(t, listings[1], "INE467B01029", "TCS", "2026-12-31", "3200")
}

func TestFresh(t *testing.T) {
	source := Source{ReadyHour: 20}
	at := func(day, hour int) time.Time { return time.Date(2027, 1, day, hour, 0, 0, 0, time.UTC) }
	cases := []struct {
		name            string
		downloaded, now time.Time
		want            bool
	}{
		{"again the same morning", at(5, 9), at(5, 11), true},
		{"before the evening file", at(4, 21), at(5, 19), true},
		{"after the evening file", at(5, 9), at(5, 20), false},
		{"the next morning", at(4, 9), at(5, 9), false},
		{"never", time.Time{}, at(5, 9), false},
	}
	for _, test := range cases {
		if got := source.Fresh(test.downloaded, test.now); got != test.want {
			t.Errorf("%s: got %v, want %v", test.name, got, test.want)
		}
	}
}
