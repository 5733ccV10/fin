package service

import (
	"testing"

	"fin/server/internal/model"
)

func TestDescribeBorrowerKeepsARunningBalance(t *testing.T) {
	view := describeBorrower(model.Borrower{Name: "Jon"}, []LoanEntryView{
		{LoanEntry: model.LoanEntry{Kind: model.LoanLent, Date: "2026-10-10", Amount: 500000}},
		{LoanEntry: model.LoanEntry{Kind: model.LoanLent, Date: "2026-11-03", Amount: 1200000}},
		{LoanEntry: model.LoanEntry{Kind: model.LoanRepaid, Date: "2026-12-02", Amount: 800000}},
	})
	if view.Lent != 1700000 || view.Repaid != 800000 || view.Outstanding != 900000 {
		t.Fatalf("got lent %d, repaid %d, outstanding %d", view.Lent, view.Repaid, view.Outstanding)
	}
	for i, want := range []int64{900000, 1700000, 500000} {
		if view.Entries[i].Outstanding != want {
			t.Errorf("entry %d: got %d outstanding, want %d", i, view.Entries[i].Outstanding, want)
		}
	}
}

func TestCheckRepayments(t *testing.T) {
	cases := []struct {
		name    string
		entries []model.LoanEntry
		fail    bool
	}{
		{"settled exactly", []model.LoanEntry{
			{Kind: model.LoanLent, Amount: 500},
			{Kind: model.LoanRepaid, Amount: 500},
		}, false},
		{"paid back too much", []model.LoanEntry{
			{Kind: model.LoanLent, Amount: 500},
			{Kind: model.LoanRepaid, Amount: 501},
		}, true},
		{"paid back before borrowing", []model.LoanEntry{
			{Kind: model.LoanRepaid, Amount: 500},
			{Kind: model.LoanLent, Amount: 500},
		}, true},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			if err := checkRepayments(test.entries, "Jon"); (err != nil) != test.fail {
				t.Fatalf("got error %v", err)
			}
		})
	}
}
