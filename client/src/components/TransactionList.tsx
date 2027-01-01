import type { ReactNode } from "react";
import { formatAmount, formatDate, formatSignedAmount } from "../format";
import { navigate } from "../hooks";
import { TransactionDialog } from "../pages/TransactionDialog";
import type { Transaction } from "../types";
import { confirmDelete, showDialog } from "./Dialog";
import { Note } from "./Display";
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
    default:
      return transaction.categoryName ?? "";
  }
}

function Amount({ transaction }: { transaction: Transaction }) {
  const { kind, amount } = transaction;
  if (kind === "transfer") return formatAmount(amount);
  if (kind === "expense") return formatAmount(-amount);
  return <span className={amount > 0 ? "received" : undefined}>{formatSignedAmount(amount)}</span>;
}

const columns: Column<Transaction>[] = [
  { label: "Date", cell: (row) => formatDate(row.date) },
  { label: "Details", cell: titleOf },
  { label: "Note", cell: (row) => <Note text={row.note} /> },
  {
    label: "Account",
    cell: (row) => (row.toAccountName ? `${row.accountName} → ${row.toAccountName}` : row.accountName),
  },
  { label: "Amount", end: true, cell: (row) => <Amount transaction={row} /> },
];

const actions: RowAction<Transaction>[] = [
  {
    key: "Enter",
    label: (row) => owners[row.kind]?.label ?? "Edit",
    when: (row) => row.kind !== "adjustment",
    run: (row) => {
      const owner = owners[row.kind];
      if (owner) {
        navigate(owner.page);
      } else {
        showDialog((close) => <TransactionDialog transaction={row} onClose={close} />);
      }
    },
  },
  {
    key: "Delete",
    label: "Delete",
    when: (row) => owners[row.kind] === undefined,
    run: (row) =>
      confirmDelete(
        "Delete transaction",
        `Delete ${titleOf(row)}, ${formatAmount(row.amount)} on ${formatDate(row.date)}? The account balance will change.`,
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
