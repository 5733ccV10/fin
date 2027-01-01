import type { TrendMonth } from "./types";

export type AssetKey = "accounts" | "wallets" | "stocks" | "mutualFunds" | "options" | "loans";

export type DescribedMonth = TrendMonth & { change: number | null };

export const assetKeys: AssetKey[] = [
  "accounts",
  "wallets",
  "stocks",
  "mutualFunds",
  "options",
  "loans",
];

export function trackedMonths(months: TrendMonth[]): TrendMonth[] {
  return months.filter(({ tracked }) => tracked);
}

export function withChanges(months: TrendMonth[]): DescribedMonth[] {
  return months.map((month, index) => {
    const previous = months[index - 1] as TrendMonth | undefined;
    return { ...month, change: previous ? month.netWorth - previous.netWorth : null };
  });
}

export function savingsRate({ income, spending }: TrendMonth): number | null {
  return income > 0 ? ((income - spending) / income) * 100 : null;
}

export function mixOf(month: TrendMonth): Record<AssetKey, number> {
  const owned = (key: AssetKey) => Math.max(0, month[key]);
  const total = assetKeys.reduce((sum, key) => sum + owned(key), 0);
  const share = (key: AssetKey) => (total > 0 ? (owned(key) / total) * 100 : 0);
  return {
    accounts: share("accounts"),
    wallets: share("wallets"),
    stocks: share("stocks"),
    mutualFunds: share("mutualFunds"),
    options: share("options"),
    loans: share("loans"),
  };
}
