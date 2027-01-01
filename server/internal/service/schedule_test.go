package service

import (
	"reflect"
	"testing"

	"fin/server/internal/model"
)

func TestDayInMonth(t *testing.T) {
	cases := []struct {
		month model.Date
		day   int
		want  model.Date
	}{
		{"2027-01-01", 31, "2027-01-31"},
		{"2027-02-01", 31, "2027-02-28"},
		{"2028-02-01", 30, "2028-02-29"},
		{"2027-04-01", 1, "2027-04-01"},
	}
	for _, test := range cases {
		if got := dayInMonth(test.month, test.day); got != test.want {
			t.Errorf("dayInMonth(%s, %d) = %s, want %s", test.month, test.day, got, test.want)
		}
	}
}

func TestDueSalaries(t *testing.T) {
	salaries := []model.Salary{
		{EffectiveFrom: "2026-10-01", Amount: 100, Payday: 31},
		{EffectiveFrom: "2026-12-15", Amount: 150, Payday: 31},
	}
	posted := map[model.Date]bool{"2026-11-01": true}

	got := map[model.Date]int64{}
	for _, due := range dueSalaries(salaries, posted, "2027-01-30") {
		got[due.date] = due.salary.Amount
	}
	want := map[model.Date]int64{"2026-10-31": 100, "2026-12-31": 150}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestDueSalariesStopsAtZero(t *testing.T) {
	salaries := []model.Salary{
		{EffectiveFrom: "2026-11-01", Amount: 100, Payday: 1},
		{EffectiveFrom: "2026-12-01", Amount: 0, Payday: 1},
	}
	due := dueSalaries(salaries, nil, "2027-02-10")
	if len(due) != 1 || due[0].date != "2026-11-01" {
		t.Fatalf("got %v, want only November", due)
	}
}

func TestBillSchedule(t *testing.T) {
	end := model.Date("2027-06-01")
	cases := []struct {
		name string
		bill model.RecurringBill
		want []model.Date
		next model.Date
	}{
		{
			"monthly on the 31st uses the last day of short months",
			model.RecurringBill{StartDate: "2026-12-31", Months: 1},
			[]model.Date{"2026-12-31", "2027-01-31", "2027-02-28"},
			"2027-03-31",
		},
		{
			"every three months",
			model.RecurringBill{StartDate: "2026-09-10", Months: 3},
			[]model.Date{"2026-09-10", "2026-12-10", "2027-03-10"},
			"2027-06-10",
		},
		{
			"yearly and not due yet",
			model.RecurringBill{StartDate: "2027-08-05", Months: 12},
			[]model.Date{},
			"2027-08-05",
		},
		{
			"ends before the next one",
			model.RecurringBill{StartDate: "2026-12-05", Months: 6, EndDate: &end},
			[]model.Date{"2026-12-05"},
			"",
		},
	}
	for _, test := range cases {
		plan := billSchedule(test.bill)
		got := []model.Date{}
		for _, due := range plan.until("2027-03-15") {
			got = append(got, due.date)
		}
		if !reflect.DeepEqual(got, test.want) {
			t.Errorf("%s: got %v, want %v", test.name, got, test.want)
		}
		next := model.Date("")
		if date := plan.after("2027-03-15"); date != nil {
			next = *date
		}
		if next != test.next {
			t.Errorf("%s: next is %q, want %q", test.name, next, test.next)
		}
	}
}

func TestDueInstalments(t *testing.T) {
	end := model.Date("2027-03-10")
	sip := model.Sip{Day: 5, StartDate: "2026-12-10", EndDate: &end}

	got := []model.Date{}
	for _, due := range dueInstalments(sip, "2027-06-01") {
		got = append(got, due.date)
	}
	want := []model.Date{"2027-01-05", "2027-02-05", "2027-03-05"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}
