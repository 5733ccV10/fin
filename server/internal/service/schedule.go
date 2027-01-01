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

func nextDay(date model.Date) model.Date {
	return model.DateOf(date.Time().AddDate(0, 0, 1))
}

func billDate(purchase model.Date, day int) model.Date {
	month := monthStart(purchase)
	if date := dayInMonth(month, day); date >= purchase {
		return date
	}
	return dayInMonth(nextMonth(month), day)
}

func billDateBefore(date model.Date, day int) model.Date {
	month := monthStart(date)
	if earlier := dayInMonth(month, day); earlier < date {
		return earlier
	}
	return dayInMonth(model.DateOf(month.Time().AddDate(0, -1, 0)), day)
}

func dueDate(statement model.Date, day int) model.Date {
	month := monthStart(statement)
	if date := dayInMonth(month, day); date > statement {
		return date
	}
	return dayInMonth(nextMonth(month), day)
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
