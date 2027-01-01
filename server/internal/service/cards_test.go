package service

import (
	"testing"

	"fin/server/internal/model"
)

func TestBillDate(t *testing.T) {
	cases := []struct {
		purchase model.Date
		day      int
		want     model.Date
	}{
		{"2027-01-01", 1, "2027-01-01"},
		{"2027-01-02", 1, "2027-02-01"},
		{"2027-12-02", 1, "2028-01-01"},
		{"2027-01-20", 20, "2027-01-20"},
		{"2027-01-21", 20, "2027-02-20"},
		{"2027-02-10", 31, "2027-02-28"},
		{"2027-01-31", 30, "2027-02-28"},
	}
	for _, test := range cases {
		if got := billDate(test.purchase, test.day); got != test.want {
			t.Errorf("billDate(%s, %d) = %s, want %s", test.purchase, test.day, got, test.want)
		}
	}
}

func TestBillDateBefore(t *testing.T) {
	cases := []struct {
		date model.Date
		day  int
		want model.Date
	}{
		{"2027-01-05", 1, "2027-01-01"},
		{"2027-01-01", 1, "2026-12-01"},
		{"2027-03-15", 31, "2027-02-28"},
	}
	for _, test := range cases {
		if got := billDateBefore(test.date, test.day); got != test.want {
			t.Errorf("billDateBefore(%s, %d) = %s, want %s", test.date, test.day, got, test.want)
		}
	}
}

func TestDueDate(t *testing.T) {
	cases := []struct {
		statement model.Date
		day       int
		want      model.Date
	}{
		{"2027-02-01", 15, "2027-02-15"},
		{"2027-01-20", 7, "2027-02-07"},
		{"2027-12-20", 7, "2028-01-07"},
		{"2027-01-31", 31, "2027-02-28"},
	}
	for _, test := range cases {
		if got := dueDate(test.statement, test.day); got != test.want {
			t.Errorf("dueDate(%s, %d) = %s, want %s", test.statement, test.day, got, test.want)
		}
	}
}

func TestBillStatus(t *testing.T) {
	cases := []struct {
		name  string
		total int64
		paid  int64
		today model.Date
		want  string
	}{
		{"still adding up", 500, 0, "2027-01-20", billOpen},
		{"paid early in part", 500, 200, "2027-01-20", billOpen},
		{"generated", 500, 0, "2027-02-01", billUnpaid},
		{"paid in part", 500, 200, "2027-02-15", billPartPaid},
		{"past due", 500, 200, "2027-02-16", billOverdue},
		{"settled", 500, 500, "2027-02-16", billPaid},
		{"expense removed after paying", 300, 500, "2027-02-16", billOverpaid},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			bill := BillView{
				CardBill: model.CardBill{StatementDate: "2027-02-01", DueDate: "2027-02-15"},
				Total:    test.total,
				Paid:     test.paid,
			}
			if got := billStatus(bill, test.today); got != test.want {
				t.Fatalf("got %s, want %s", got, test.want)
			}
		})
	}
}

func TestDescribeCardAddsUpWhatIsOwed(t *testing.T) {
	card := model.Card{Name: "CC-A", StatementDay: 1, DueDay: 15, OpeningDate: "2027-01-02"}
	view := describeCard(card, []BillView{
		{CardBill: model.CardBill{StatementDate: "2027-02-01", DueDate: "2027-02-15"}, Total: 2000, Paid: 500},
		{CardBill: model.CardBill{StatementDate: "2027-01-01", DueDate: "2027-01-15"}, Total: 700},
	}, "2027-01-10")
	if view.Owed != 2200 {
		t.Errorf("got %d owed, want 2200", view.Owed)
	}
	if view.Bills[0].Opening || !view.Bills[1].Opening {
		t.Error("only the January bill should be the one the card started with")
	}
	if view.Bills[0].Left != 1500 {
		t.Errorf("got %d left, want 1500", view.Bills[0].Left)
	}
}
