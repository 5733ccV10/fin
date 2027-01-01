import type { ReactNode } from "react";
import { formatAmount, formatDate, formatSignedAmount } from "../format";
import { navigate } from "../hooks";
import { BillPaymentDialog } from "../pages/BillPaymentDialog";
import { TransactionDialog } from "../pages/TransactionDialog";
import type { Transaction } from "../types";
import { confirmDelete, showDialog } from "./Dialog";
import { Note, Tag } from "./Display";
import { methodLabels, type Method } from "./Fields";
import { List, type Column, type RowAction } from "./List";

const owners: Partial<Record<Transaction["kind"], { page: string; label: string }>> = {
  investment: { page: "investments", label: "Go to Investments" },
  loan: { page: "loans", label: "Go to Loans" },
};

function titleOf(transaction: Transaction): string {
  switch (transaction.kind) {
    case "transfer":
      return "Transfer";
    case "adjustment":
      return "Balance adjustment";
    case "investment":
      return "Investment";
    case "loan":
      return "Loan";
    case "card_payment":
      return `${transaction.cardName ?? "Card"} bill payment`;
    default:
      return transaction.categoryName ?? "";
  }
}

function changesOf(transaction: Transaction): string {
  const place = transaction.accountName ?? transaction.walletName;
  if (transaction.kind === "transfer") return "Both balances will change.";
  if (transaction.kind === "loan") {
    return `The loan entry goes too, so what they owe and the balance of ${place} will change.`;
  }
  if (transaction.kind === "investment") {
    return `The investment entry goes too, so your investments and the balance of ${place} will change.`;
  }
  if (transaction.kind === "card_payment") return `The bill and the balance of ${place} will change.`;
  return place ? `The balance of ${place} will change.` : "The card bill will change.";
}

function methodOf({ kind, accountId, walletKind }: Transaction): Method | undefined {
  if (kind !== "expense" && kind !== "card_payment") return undefined;
  if (walletKind !== null) return walletKind;
  return accountId !== null ? "bank" : "card";
}

function Where({ transaction }: { transaction: Transaction }) {
  const { accountName, walletName, toAccountName, toWalletName, cardName } = transaction;
  const from = accountName ?? walletName ?? cardName;
  const to = toAccountName ?? toWalletName;
  const method = methodOf(transaction);
  return (
    <span className="where">
      <span>{method && <Tag>{methodLabels[method]}</Tag>}</span>
      <span>{to ? `${from} → ${to}` : from}</span>
    </span>
  );
}

function Amount({ transaction }: { transaction: Transaction }) {
  const { kind, amount } = transaction;
  if (kind === "transfer" || kind === "card_payment") return formatAmount(amount);
  if (kind === "expense") return formatAmount(-amount);
  return <span className={amount > 0 ? "received" : undefined}>{formatSignedAmount(amount)}</span>;
}

const columns: Column<Transaction>[] = [
  { label: "Date", cell: (row) => formatDate(row.date) },
  {
    label: "Details",
    cell: (row) => (
      <>
        {titleOf(row)} {row.spreadMonths > 1 && <Tag>Over {row.spreadMonths} months</Tag>}
      </>
    ),
  },
  { label: "Note", cell: (row) => <Note text={row.note} /> },
  { label: "Where", cell: (row) => <Where transaction={row} /> },
  { label: "Amount", end: true, cell: (row) => <Amount transaction={row} /> },
];

const actions: RowAction<Transaction>[] = [
  {
    key: "Enter",
    label: (row) => owners[row.kind]?.label ?? "Edit",
    when: (row) => row.kind !== "adjustment",
    run: (row) => {
      const owner = owners[row.kind];
      const { billId, cardName, statementDate } = row;
      if (owner) {
        navigate(owner.page);
      } else if (row.kind === "card_payment" && billId && cardName && statementDate) {
        showDialog((close) => (
          <BillPaymentDialog
            cardName={cardName}
            bill={{ id: billId, statementDate }}
            payment={row}
            onClose={close}
          />
        ));
      } else {
        showDialog((close) => <TransactionDialog transaction={row} onClose={close} />);
      }
    },
  },
  {
    key: "Delete",
    label: "Delete",
    run: (row) =>
      confirmDelete(
        "Delete transaction",
        `Delete ${titleOf(row)}, ${formatAmount(row.amount)} on ${formatDate(row.date)}? ${changesOf(row)}`,
        `/transactions/${row.id}`,
      ),
  },
];

export function TransactionList({
  title,
  transactions,
  empty,
  foot,
}: {
  title: string;
  transactions: Transaction[];
  empty: string;
  foot?: ReactNode;
}) {
  return (
    <List
      title={title}
      columns={columns}
      rows={transactions}
      rowKey={(row) => row.id}
      actions={actions}
      empty={empty}
      foot={foot}
    />
  );
}
