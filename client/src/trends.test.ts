import { expect, test } from "bun:test";
import { mixOf, savingsRate, trackedMonths, withChanges } from "./trends";
import type { TrendMonth } from "./types";

const empty: TrendMonth = {
  month: "2026-12-01",
  tracked: true,
  accounts: 0,
  wallets: 0,
  stocks: 0,
  mutualFunds: 0,
  options: 0,
  loans: 0,
  cards: 0,
  netWorth: 0,
  income: 0,
  spending: 0,
};

test("the first month has no change to compare with", () => {
  const months = withChanges([
    { ...empty, netWorth: 1000 },
    { ...empty, netWorth: 700 },
  ]);
  expect(months.map((month) => month.change)).toEqual([null, -300]);
});

test("net worth skips months before the first account or wallet", () => {
  const months = withChanges(
    trackedMonths([
      { ...empty, tracked: false, cards: 3000, netWorth: -3000 },
      { ...empty, month: "2027-01-01", netWorth: 500 },
    ]),
  );
  expect(months.map(({ month, change }) => [month, change])).toEqual([["2027-01-01", null]]);
});

test("the savings rate needs income", () => {
  expect(savingsRate({ ...empty, income: 1000, spending: 600 })).toBe(40);
  expect(savingsRate({ ...empty, income: 1000, spending: 1500 })).toBe(-50);
  expect(savingsRate({ ...empty, spending: 1500 })).toBeNull();
});

test("the mix adds up to 100 and leaves out negative amounts", () => {
  const mix = mixOf({ ...empty, accounts: 3000, stocks: 1000, options: -500 });
  expect(mix.accounts).toBe(75);
  expect(mix.stocks).toBe(25);
  expect(mix.options).toBe(0);
  expect(mixOf(empty).accounts).toBe(0);
});
