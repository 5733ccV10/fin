import { useState, type ReactNode } from "react";
import { MonthChart, type Series } from "../components/Chart";
import { Gain, Loaded, Tag } from "../components/Display";
import { List, type Column } from "../components/List";
import { formatAmount, formatMonth, formatPercent, formatShort, today } from "../format";
import { useApi } from "../hooks";
import { useCommands } from "../keyboard";
import {
  assetKeys,
  mixOf,
  savingsRate,
  trackedMonths,
  withChanges,
  type DescribedMonth,
} from "../trends";
import type { TrendMonth } from "../types";

export type TrendView = "worth" | "savings" | "mix";

const recentMonths = 12;
const lowestRate = -100;

const worthSeries: Series[] = [{ id: "netWorth", label: "Net worth", color: "var(--series-4)" }];

const flowSeries: Series[] = [
  { id: "income", label: "Income", color: "var(--series-1)" },
  { id: "spending", label: "Spent", color: "var(--series-2)" },
];

const rateSeries: Series[] = [{ id: "rate", label: "Savings rate", color: "var(--series-3)" }];

const mixSeries: Series[] = [
  { id: "accounts", label: "Bank accounts", color: "var(--series-1)" },
  { id: "wallets", label: "Wallets", color: "var(--series-2)" },
  { id: "stocks", label: "Stocks", color: "var(--series-3)" },
  { id: "mutualFunds", label: "Mutual funds", color: "var(--series-4)" },
  { id: "options", label: "Options", color: "var(--series-5)" },
  { id: "loans", label: "Lent to people", color: "var(--series-6)" },
];

const monthColumn: Column<DescribedMonth> = {
  label: "Month",
  cell: ({ month }) => (
    <>
      {formatMonth(month)} {month.slice(0, 7) === today().slice(0, 7) && <Tag>So far</Tag>}
    </>
  ),
};

const columns: Record<TrendView, Column<DescribedMonth>[]> = {
  worth: [
    monthColumn,
    { label: "Bank accounts", end: true, cell: (row) => formatAmount(row.accounts) },
    { label: "Wallets", end: true, cell: (row) => formatAmount(row.wallets) },
    {
      label: "Invested",
      end: true,
      cell: (row) => formatAmount(row.stocks + row.mutualFunds + row.options),
    },
    { label: "Lent to people", end: true, cell: (row) => formatAmount(row.loans) },
    { label: "Owed on cards", end: true, cell: (row) => formatAmount(-row.cards) },
    { label: "Net worth", end: true, cell: (row) => formatAmount(row.netWorth) },
    {
      label: "Change",
      end: true,
      cell: (row) => (row.change === null ? "–" : <Gain paise={row.change} />),
    },
  ],
  savings: [
    monthColumn,
    { label: "Income", end: true, cell: (row) => formatAmount(row.income) },
    { label: "Spent", end: true, cell: (row) => formatAmount(row.spending) },
    { label: "Saved", end: true, cell: (row) => <Gain paise={row.income - row.spending} /> },
    {
      label: "Savings rate",
      end: true,
      cell: (row) => {
        const rate = savingsRate(row);
        return rate === null ? "–" : formatPercent(rate);
      },
    },
  ],
  mix: [
    monthColumn,
    ...assetKeys.map((key, index) => ({
      label: mixSeries[index].label,
      end: true,
      cell: (row: DescribedMonth) => formatPercent(mixOf(row)[key]),
    })),
  ],
};

function WorthChart({ months, chosen }: { months: DescribedMonth[]; chosen: string }) {
  const marked = months.find(({ month }) => month === chosen);
  const overdrawn = marked !== undefined && marked.accounts < 0;
  return (
    <MonthChart
      title={
        marked
          ? `Net worth in ${formatMonth(marked.month)}: ${formatAmount(marked.netWorth)}`
          : "Net worth"
      }
      foot={
        overdrawn
          ? "Your bank accounts add up to less than zero here. Unless you're overdrawn, an opening balance is too low or some income is missing. To change an opening balance, press E on the account."
          : "At the end of each month, using the latest investment price entered by then. An account or wallet counts from its opening date, so adding one shows as a jump."
      }
      points={months.map(({ month, netWorth }) => ({ month, netWorth }))}
      series={worthSeries}
      shape="area"
      chosen={chosen}
      axis={formatShort}
      format={formatAmount}
    />
  );
}

function SavingsCharts({ months, chosen }: { months: DescribedMonth[]; chosen: string }) {
  const rates = months.map((row) => ({ month: row.month, rate: savingsRate(row) }));
  const cut = rates.some(({ rate }) => rate !== null && rate < lowestRate);
  return (
    <div className="halves charts">
      <MonthChart
        title="Income and spending"
        points={months.map(({ month, income, spending }) => ({ month, income, spending }))}
        series={flowSeries}
        shape="bars"
        chosen={chosen}
        axis={formatShort}
        format={formatAmount}
      />
      <MonthChart
        title="Savings rate"
        foot={cut ? "Stops at −100%. The table has the full figure." : undefined}
        points={rates.map(({ month, rate }) => ({
          month,
          rate: rate === null ? null : Math.max(lowestRate, rate),
        }))}
        series={rateSeries}
        shape="bars"
        chosen={chosen}
        axis={(value) => `${value}%`}
        format={formatPercent}
      />
    </div>
  );
}

function MixChart({ months, chosen }: { months: DescribedMonth[]; chosen: string }) {
  const negative = months.some((row) => assetKeys.some((key) => row[key] < 0));
  return (
    <MonthChart
      title="Asset mix"
      foot={
        negative
          ? "Negative amounts, such as options you've sold, aren't part of the mix."
          : undefined
      }
      points={months.map((row) => ({ month: row.month, ...mixOf(row) }))}
      series={mixSeries}
      shape="stack"
      chosen={chosen}
      axis={(value) => `${value}%`}
      format={formatPercent}
      domain={[0, 100]}
    />
  );
}

const charts: Record<TrendView, (months: DescribedMonth[], chosen: string) => ReactNode> = {
  worth: (months, chosen) => <WorthChart months={months} chosen={chosen} />,
  savings: (months, chosen) => <SavingsCharts months={months} chosen={chosen} />,
  mix: (months, chosen) => <MixChart months={months} chosen={chosen} />,
};

const feet: Record<TrendView, string | undefined> = {
  worth: undefined,
  savings:
    "Saved is income minus spending. The rate is the part of your income you didn't spend. Investing and lending don't count as spending. A bill spread over several months counts a part in each.",
  mix: "Each one's share of everything you own, at the end of the month.",
};

export function TrendsPage({ view }: { view: TrendView }) {
  const trends = useApi<TrendMonth[]>("/trends");
  const [chosen, setChosen] = useState("");
  const [everything, setEverything] = useState(false);
  const shown = (data: TrendMonth[]) => (view === "worth" ? trackedMonths(data) : data);
  const hasMore = shown(trends.data ?? []).length > recentMonths;

  useCommands(
    "page",
    hasMore
      ? [
          {
            key: "m",
            label: everything ? `Last ${recentMonths} months` : "All months",
            run: () => setEverything(!everything),
          },
        ]
      : [],
  );

  return (
    <Loaded from={trends}>
      {(data) => {
        const all = withChanges(shown(data));
        const months = everything ? all : all.slice(-recentMonths);
        const rows = [...months].reverse();
        const marked = rows.find((row) => row.month === chosen) ?? rows[0];
        return (
          <>
            {marked && charts[view](months, marked.month)}
            <List
              key={view}
              title="Month by month"
              columns={columns[view]}
              rows={rows}
              rowKey={(row) => row.month}
              start={marked?.month}
              onSelect={(row) => setChosen(row.month)}
              empty={
                view === "worth"
                  ? "Net worth starts once you add a bank account or a wallet."
                  : "Trends start once you add a bank account, a wallet or a card."
              }
              foot={feet[view]}
            />
          </>
        );
      }}
    </Loaded>
  );
}
