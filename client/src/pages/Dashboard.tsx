import { Loaded, Panel } from "../components/Display";
import { List } from "../components/List";
import { TransactionList } from "../components/TransactionList";
import { formatAmount, today } from "../format";
import { navigate, useApi } from "../hooks";
import type { Borrower, DashboardData } from "../types";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function Summary({ data }: { data: DashboardData }) {
  return (
    <Panel title="Where things stand">
      <dl className="facts">
        <div>
          <dt>In accounts</dt>
          <dd>{formatAmount(data.accountsTotal)}</dd>
        </div>
        <div>
          <dt>Invested</dt>
          <dd>{formatAmount(data.investmentsTotal)}</dd>
        </div>
        <div>
          <dt>Owed by {plural(data.borrowers, "person", "people")}</dt>
          <dd>{formatAmount(data.loansTotal)}</dd>
        </div>
        <div className="total">
          <dt>Net worth</dt>
          <dd>{formatAmount(data.netWorth)}</dd>
        </div>
        <div className="apart">
          <dt>Income this month</dt>
          <dd>{formatAmount(data.income)}</dd>
        </div>
        <div>
          <dt>Spent this month</dt>
          <dd>{formatAmount(data.spending)}</dd>
        </div>
      </dl>
    </Panel>
  );
}

function Attention({ data }: { data: DashboardData }) {
  const items = [
    {
      count: data.pendingInstalments,
      address: "investments/sips",
      text: plural(data.pendingInstalments, "SIP instalment", "SIP instalments") + " to record",
    },
    {
      count: data.openIpos,
      address: "investments/ipos",
      text: plural(data.openIpos, "IPO application", "IPO applications") + " waiting for a result",
    },
    {
      count: data.expiredOptions,
      address: "investments/options",
      text: plural(data.expiredOptions, "option position", "option positions") + " at or past expiry",
    },
  ].filter((item) => item.count > 0);

  if (items.length === 0) return null;
  return (
    <List
      title="Needs attention"
      columns={[{ label: "To do", cell: (item) => item.text }]}
      rows={items}
      rowKey={(item) => item.address}
      actions={[{ key: "Enter", label: "Open", run: (item) => navigate(item.address) }]}
      empty=""
    />
  );
}

function Spending({ data }: { data: DashboardData }) {
  const totals = data.spendingByCategory;
  const largest = Math.max(1, ...totals.map((total) => total.amount));
  const monthStart = `${today().slice(0, 8)}01`;
  return (
    <List
      title="Spending this month"
      columns={[
        { label: "Category", cell: (total) => total.name },
        {
          label: "Share",
          wide: true,
          cell: (total) => (
            <span className="share" style={{ width: `${(total.amount / largest) * 100}%` }} />
          ),
        },
        { label: "Amount", end: true, cell: (total) => formatAmount(total.amount) },
        {
          label: "%",
          end: true,
          cell: (total) => Math.round((total.amount / data.spending) * 100),
        },
      ]}
      rows={totals}
      rowKey={(total) => total.categoryId}
      actions={[
        {
          key: "Enter",
          label: "Transactions",
          run: (total) => navigate(`transactions?categoryId=${total.categoryId}&from=${monthStart}`),
        },
      ]}
      empty="No spending recorded this month."
    />
  );
}

export function DashboardPage() {
  const dashboard = useApi<DashboardData>("/dashboard");
  const loans = useApi<Borrower[]>("/loans");

  return (
    <Loaded from={dashboard}>
      {(data) => (
        <div className="dashboard">
          <div className="stack">
            <Summary data={data} />
            <Attention data={data} />
          </div>
          <div className="stack">
            <Spending data={data} />
          </div>
          <div className="stack">
            <List
              title="Accounts"
              columns={[
                { label: "Account", cell: (account) => account.name },
                { label: "Balance", end: true, cell: (account) => formatAmount(account.balance) },
              ]}
              rows={data.accounts.filter((account) => !account.archived)}
              rowKey={(account) => account.id}
              actions={[
                {
                  key: "Enter",
                  label: "Transactions",
                  run: (account) => navigate(`transactions?accountId=${account.id}`),
                },
              ]}
              empty="Press 3 to add your first account."
            />
            <List
              title="Who owes you"
              columns={[
                { label: "Person", cell: (borrower) => borrower.name },
                { label: "Owes", end: true, cell: (borrower) => formatAmount(borrower.outstanding) },
              ]}
              rows={(loans.data ?? []).filter((borrower) => borrower.outstanding > 0)}
              rowKey={(borrower) => borrower.id}
              actions={[
                {
                  key: "Enter",
                  label: "Their loans",
                  run: (borrower) => navigate(`loans/${borrower.id}`),
                },
              ]}
              empty={loans.error ?? "Nobody owes you anything."}
            />
          </div>
          <div className="across">
            <TransactionList
              title="Latest transactions"
              transactions={data.recent}
              empty="Nothing recorded yet. Press N to add a transaction."
            />
          </div>
        </div>
      )}
    </Loaded>
  );
}
