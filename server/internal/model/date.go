package model

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"
)

type Date string

func ParseDate(text string) (Date, error) {
	parsed, err := time.Parse(time.DateOnly, text)
	if err != nil {
		return "", fmt.Errorf("%q is not a date in the form YYYY-MM-DD", text)
	}
	return DateOf(parsed), nil
}

func DateOf(t time.Time) Date {
	return Date(t.Format(time.DateOnly))
}

func (d Date) Time() time.Time {
	parsed, _ := time.Parse(time.DateOnly, string(d))
	return parsed
}

func (d *Date) Scan(source any) error {
	switch value := source.(type) {
	case nil:
		*d = ""
		return nil
	case time.Time:
		*d = DateOf(value)
		return nil
	case string:
		parsed, err := ParseDate(value)
		if err != nil {
			return err
		}
		*d = parsed
		return nil
	default:
		return fmt.Errorf("can't read a date from %T", source)
	}
}

func (d Date) Value() (driver.Value, error) {
	if d == "" {
		return nil, nil
	}
	return string(d), nil
}

func (d *Date) UnmarshalJSON(data []byte) error {
	if string(data) == "null" {
		return nil
	}
	var text string
	if err := json.Unmarshal(data, &text); err != nil {
		return err
	}
	parsed, err := ParseDate(text)
	if err != nil {
		return err
	}
	*d = parsed
	return nil
}
