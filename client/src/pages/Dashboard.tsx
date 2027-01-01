import { Empty, Loaded, PageHeader, Section, Table } from "../components/Display";
import { TransactionTable } from "../components/TransactionTable";
import { formatMoney } from "../format";
import { useApi } from "../hooks";
import type { CategoryTotal, DashboardData } from "../types";

function Tile({ label, paise, detail }: { label: string; paise: number; detail?: string }) {
  return (
    <div className="card tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{formatMoney(paise)}</span>
      {detail && <span className="hint">{detail}</span>}
    </div>
  );
}

function CategoryBars({ totals, spending }: { totals: CategoryTotal[]; spending: number }) {
  const largest = Math.max(...totals.map((total) => total.amount));
  return (
    <ul className="bars">
      {totals.map((total) => (
        <li key={total.categoryId}>
          <span className="bar-label">{total.name}</span>
          <span className="bar-value">
            {formatMoney(total.amount)}
            <span className="muted"> {Math.round((total.amount / spending) * 100)}%</span>
          </span>
          <span className="bar-track" aria-hidden="true">
            <span className="bar" style={{ width: `${(total.amount / largest) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Attention({ data }: { data: DashboardData }) {
  const items = [
    {
      count: data.pendingInstalments,
      href: "#/investments/sips",
      text: (count: number) => `${count} SIP ${count === 1 ? "instalment" : "instalments"} to record`,
    },
    {
      count: data.openIpos,
      href: "#/investments/ipos",
      text: (count: number) => `${count} IPO ${count === 1 ? "application" : "applications"} waiting for a result`,
    },
    {
      count: data.expiredOptions,
      href: "#/investments/options",
      text: (count: number) => `${count} option ${count === 1 ? "position" : "positions"} at or past expiry`,
    },
  ].filter((item) => item.count > 0);

  if (items.length === 0) return null;
  return (
    <ul className="card attention" aria-label="Needs attention">
      {items.map((item) => (
        <li key={item.href}>
          <a href={item.href}>{item.text(item.count)}</a>
        </li>
      ))}
    </ul>
  );
}

export function DashboardPage() {
  const dashboard = useApi<DashboardData>("/dashboard");
  const month = new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <>
      <PageHeader title="Dashboard" />
      <Loaded from={dashboard}>
        {(data) => (
          <>
            <div className="tiles">
              <Tile
                label="Net worth"
                paise={data.netWorth}
                detail={`Accounts ${formatMoney(data.accountsTotal)}, investments ${formatMoney(data.investmentsTotal)}`}
              />
              <Tile
                label="Owed to you"
                paise={data.loansTotal}
                detail={`By ${data.borrowers} ${data.borrowers === 1 ? "person" : "people"}`}
              />
              <Tile label={`Income in ${month}`} paise={data.income} />
              <Tile label={`Spending in ${month}`} paise={data.spending} />
            </div>
            <Attention data={data} />
            <div className="columns">
              <Section title={`Spending by category in ${month}`}>
                {data.spendingByCategory.length === 0 ? (
                  <Empty>No spending recorded this month.</Empty>
                ) : (
                  <CategoryBars totals={data.spendingByCategory} spending={data.spending} />
                )}
              </Section>
              <Section title="Accounts" action={<a href="#/accounts">Manage</a>}>
                {data.accounts.length === 0 ? (
                  <Empty>Add your first account to get started.</Empty>
                ) : (
                  <Table headings={[{ label: "Account" }, { label: "Balance", numeric: true }]}>
                    {data.accounts
                      .filter((account) => !account.archived)
                      .map((account) => (
                        <tr key={account.id}>
                          <td>{account.name}</td>
                          <td className="number">{formatMoney(account.balance)}</td>
                        </tr>
                      ))}
                  </Table>
                )}
              </Section>
            </div>
            <Section title="Recent transactions" action={<a href="#/transactions">See all</a>}>
              {data.recent.length === 0 ? (
                <Empty>Nothing recorded yet.</Empty>
              ) : (
                <TransactionTable transactions={data.recent} />
              )}
            </Section>
          </>
        )}
      </Loaded>
    </>
  );
}
