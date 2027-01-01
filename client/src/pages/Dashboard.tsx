import { Loaded, Panel, Tag } from "../components/Display";
import { walletsOf } from "../components/Fields";
import { List } from "../components/List";
import { TransactionList } from "../components/TransactionList";
import { formatAmount, formatDate, formatMoney, today } from "../format";
import { navigate, useApi } from "../hooks";
import type { Borrower, Card, DashboardData, Wallet } from "../types";
import { billStatuses, billsToPay, payBill } from "./Cards";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function WalletList({
  title,
  amount,
  wallets,
  empty,
}: {
  title: string;
  amount: string;
  wallets: Wallet[];
  empty: string;
}) {
  return (
    <List
      title={title}
      columns={[
        { label: "Wallet", cell: (wallet) => wallet.name },
        { label: amount, end: true, cell: (wallet) => formatAmount(wallet.balance) },
      ]}
      rows={wallets}
      rowKey={(wallet) => wallet.id}
      actions={[
        {
          key: "Enter",
          label: "Transactions",
          run: (wallet) => navigate(`transactions?walletId=${wallet.id}`),
        },
      ]}
      empty={empty}
    />
  );
}

function Summary({ data }: { data: DashboardData }) {
  const brokers = walletsOf("broker", data.wallets);
  const atBrokers = brokers.reduce((sum, wallet) => sum + wallet.balance, 0);
  return (
    <Panel title="Where things stand">
      <dl className="facts">
        <div>
          <dt>In bank accounts</dt>
          <dd>{formatAmount(data.accountsTotal)}</dd>
        </div>
        <div>
          <dt>Cash in wallet</dt>
          <dd>{formatAmount(data.walletsTotal - atBrokers)}</dd>
        </div>
        {brokers.length > 0 && (
          <div>
            <dt>Funds with brokers</dt>
            <dd>{formatAmount(atBrokers)}</dd>
          </div>
        )}
        <div>
          <dt>Invested</dt>
          <dd>{formatAmount(data.investmentsTotal)}</dd>
        </div>
        <div>
          <dt>Owed by {plural(data.borrowers, "person", "people")}</dt>
          <dd>{formatAmount(data.loansTotal)}</dd>
        </div>
        <div>
          <dt>Owed on cards</dt>
          <dd>{formatAmount(-data.cardsTotal)}</dd>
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
      count: data.pendingDues,
      address: "recurring",
      text: plural(data.pendingDues, "recurring bill", "recurring bills") + " to record",
    },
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
      foot={
        data.spendingFromBefore > 0 &&
        `Includes ${formatMoney(data.spendingFromBefore)} from bills you paid earlier and spread over several months.`
      }
    />
  );
}

function CardBills({ cards, error }: { cards: Card[]; error?: string }) {
  return (
    <List
      title="Card bills to pay"
      columns={[
        { label: "Card", cell: ({ card }) => card.name },
        {
          label: "Due",
          cell: ({ bill }) => (
            <>
              {formatDate(bill.dueDate)}{" "}
              {bill.status !== "unpaid" && <Tag>{billStatuses[bill.status]}</Tag>}
            </>
          ),
        },
        { label: "Left", end: true, cell: ({ bill }) => formatAmount(bill.left) },
      ]}
      rows={billsToPay(cards)}
      rowKey={({ bill }) => bill.id}
      actions={[
        { key: "Enter", label: "Its bills", run: ({ card }) => navigate(`cards/${card.id}`) },
        { key: "p", label: "Pay this bill", run: ({ card, bill }) => payBill(card, bill) },
      ]}
      empty={error ?? "No card bills to pay."}
    />
  );
}

export function DashboardPage() {
  const dashboard = useApi<DashboardData>("/dashboard");
  const loans = useApi<Borrower[]>("/loans");
  const cards = useApi<Card[]>("/cards");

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
              title="Bank accounts"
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
              empty="Press 3 to add your first bank account."
            />
            <WalletList
              title="Wallet"
              amount="Cash"
              wallets={walletsOf("cash", data.wallets)}
              empty="Press 3, then Alt+2, to add the cash you have."
            />
            {walletsOf("broker", data.wallets).length > 0 && (
              <WalletList
                title="Broker wallets"
                amount="Funds"
                wallets={walletsOf("broker", data.wallets)}
                empty=""
              />
            )}
            <CardBills cards={cards.data ?? []} error={cards.error} />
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
