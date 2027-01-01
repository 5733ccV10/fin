package service

import "fin/server/internal/model"

type salaryDue struct {
	month  model.Date
	date   model.Date
	salary model.Salary
}

type instalmentDue struct {
	month model.Date
	date  model.Date
}

func monthStart(date model.Date) model.Date {
	return date[:8] + "01"
}

func nextMonth(month model.Date) model.Date {
	return model.DateOf(month.Time().AddDate(0, 1, 0))
}

func dayInMonth(month model.Date, day int) model.Date {
	first := month.Time()
	last := first.AddDate(0, 1, -1).Day()
	return model.DateOf(first.AddDate(0, 0, min(day, last)-1))
}

func dueSalaries(salaries []model.Salary, posted map[model.Date]bool, today model.Date) []salaryDue {
	due := []salaryDue{}
	if len(salaries) == 0 {
		return due
	}
	for month := monthStart(salaries[0].EffectiveFrom); month <= today; month = nextMonth(month) {
		if posted[month] {
			continue
		}
		for i := len(salaries) - 1; i >= 0; i-- {
			date := dayInMonth(month, salaries[i].Payday)
			if salaries[i].EffectiveFrom > date {
				continue
			}
			if date <= today && salaries[i].Amount > 0 {
				due = append(due, salaryDue{month: month, date: date, salary: salaries[i]})
			}
			break
		}
	}
	return due
}

func dueInstalments(sip model.Sip, today model.Date) []instalmentDue {
	due := []instalmentDue{}
	for month := monthStart(sip.StartDate); month <= today; month = nextMonth(month) {
		date := dayInMonth(month, sip.Day)
		if date > today || (sip.EndDate != nil && date > *sip.EndDate) {
			break
		}
		if date >= sip.StartDate {
			due = append(due, instalmentDue{month: month, date: date})
		}
	}
	return due
}
