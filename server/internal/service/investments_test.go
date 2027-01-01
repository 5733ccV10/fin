package service

import (
	"testing"

	"github.com/shopspring/decimal"

	"fin/server/internal/model"
)

func number(text string) decimal.Decimal {
	return decimal.RequireFromString(text)
}

func TestReplaySellsOldestSharesFirst(t *testing.T) {
	got, err := replay([]model.Trade{
		{Side: model.SideBuy, Date: "2027-01-01", Quantity: number("10"), Amount: 100000},
		{Side: model.SideBuy, Date: "2027-01-02", Quantity: number("10"), Amount: 200000},
		{Side: model.SideSell, Date: "2027-01-03", Quantity: number("15"), Amount: 300000},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !got.quantity.Equal(number("5")) || got.cost != 100000 || got.realised != 100000 {
		t.Fatalf("got quantity %s, cost %d, realised %d", got.quantity, got.cost, got.realised)
	}
}

func TestReplayLeavesNoCostWhenEverythingIsSold(t *testing.T) {
	got, err := replay([]model.Trade{
		{Side: model.SideBuy, Quantity: number("3"), Amount: 10000},
		{Side: model.SideSell, Quantity: number("1"), Amount: 4000},
		{Side: model.SideSell, Quantity: number("1"), Amount: 4000},
		{Side: model.SideSell, Quantity: number("1"), Amount: 4000},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !got.quantity.IsZero() || got.cost != 0 || got.realised != 2000 {
		t.Fatalf("got quantity %s, cost %d, realised %d", got.quantity, got.cost, got.realised)
	}
}

func TestReplayRejectsSellingMoreThanHeld(t *testing.T) {
	_, err := replay([]model.Trade{
		{Side: model.SideBuy, Quantity: number("1"), Amount: 100},
		{Side: model.SideSell, Quantity: number("2"), Amount: 200},
	})
	if err == nil {
		t.Fatal("expected an error")
	}
}

func TestTradeAmount(t *testing.T) {
	cases := []struct {
		name string
		kind string
		in   TradeInput
		want int64
		fail bool
	}{
		{"stock bought", model.InstrumentStock, TradeInput{Side: model.SideBuy, Quantity: number("10"), Price: number("100.05"), Charges: 250}, 100300, false},
		{"stock sold", model.InstrumentStock, TradeInput{Side: model.SideSell, Quantity: number("10"), Price: number("100.05"), Charges: 250}, 99800, false},
		{"bonus shares", model.InstrumentStock, TradeInput{Side: model.SideBuy, Quantity: number("10"), Price: number("0")}, 0, false},
		{"fund bought", model.InstrumentMutualFund, TradeInput{Side: model.SideBuy, Quantity: number("95.921"), Price: number("52.1234"), Amount: 500000}, 500000, false},
		{"fund with mistyped units", model.InstrumentMutualFund, TradeInput{Side: model.SideBuy, Quantity: number("959.21"), Price: number("52.1234"), Amount: 500000}, 0, true},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			got, err := tradeAmount(test.kind, test.in)
			if (err != nil) != test.fail || got != test.want {
				t.Fatalf("got %d and error %v, want %d", got, err, test.want)
			}
		})
	}
}

func TestReadOpening(t *testing.T) {
	account := int64(1)
	fund, err := readOpening(model.InstrumentMutualFund, TradeInput{
		Opening:   true,
		Quantity:  number("300"),
		Amount:    1000000,
		AccountID: &account,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !fund.Price.Equal(number("33.3333")) || fund.Side != model.SideBuy || fund.AccountID != nil {
		t.Errorf("fund: got price %s, side %q, account %v", fund.Price, fund.Side, fund.AccountID)
	}
	if amount, err := tradeAmount(model.InstrumentMutualFund, fund); err != nil || amount != 1000000 {
		t.Errorf("fund: got amount %d and error %v", amount, err)
	}

	stock, err := readOpening(model.InstrumentStock, TradeInput{
		Opening:  true,
		Quantity: number("10"),
		Price:    number("250.5"),
		Charges:  500,
	})
	if err != nil {
		t.Fatal(err)
	}
	if amount, err := tradeAmount(model.InstrumentStock, stock); err != nil || amount != 250500 {
		t.Errorf("stock: got amount %d and error %v", amount, err)
	}

	if _, err := readOpening(model.InstrumentMutualFund, TradeInput{Opening: true, Amount: 1000}); err == nil {
		t.Error("expected an error for a fund without units")
	}
}

func TestOptionProfit(t *testing.T) {
	closing := number("20")
	closed := model.Date("2027-01-20")
	position := model.OptionPosition{
		LotSize:      75,
		Lots:         2,
		OpenPremium:  number("50"),
		OpenCharges:  1000,
		ClosedOn:     &closed,
		ClosePremium: &closing,
		CloseCharges: 1000,
	}

	position.Side = model.OptionBought
	bought := OptionView{OptionPosition: position}
	describeOption(&bought)
	if bought.Profit != -452000 || bought.Value != 0 {
		t.Errorf("bought: got profit %d, value %d", bought.Profit, bought.Value)
	}

	position.Side = model.OptionWritten
	written := OptionView{OptionPosition: position}
	describeOption(&written)
	if written.Profit != 448000 {
		t.Errorf("written: got profit %d", written.Profit)
	}

	position.ClosedOn = nil
	position.ClosePremium = nil
	open := OptionView{OptionPosition: position, Price: &closing}
	describeOption(&open)
	if open.Value != -300000 || open.Profit != 449000 {
		t.Errorf("open: got value %d, profit %d", open.Value, open.Profit)
	}
}
