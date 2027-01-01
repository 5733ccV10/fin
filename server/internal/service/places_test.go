package service

import "testing"

func TestPlaceSame(t *testing.T) {
	one, alsoOne, two := int64(1), int64(1), int64(2)
	cases := []struct {
		name string
		from place
		to   place
		want bool
	}{
		{"same account", place{AccountID: &one}, place{AccountID: &alsoOne}, true},
		{"same wallet", place{WalletID: &one}, place{WalletID: &alsoOne}, true},
		{"two accounts", place{AccountID: &one}, place{AccountID: &two}, false},
		{"account and wallet with the same number", place{AccountID: &one}, place{WalletID: &alsoOne}, false},
	}
	for _, test := range cases {
		if got := test.from.same(test.to); got != test.want {
			t.Errorf("%s: same() = %t, want %t", test.name, got, test.want)
		}
	}
}
