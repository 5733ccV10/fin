import { useState } from "react";
import { api } from "../api";
import { formatDate, formatMoney, formatSignedMoney } from "../format";
import { TransactionDialog } from "../pages/TransactionDialog";
import type { Transaction } from "../types";
import { FormDialog } from "./Dialog";
import { actionsHeading, Gain, Table } from "./Display";

const headings = [
  { label: "Date" },
  { label: "Details" },
  { label: "Account" },
  { label: "Amount", numeric: true },
  actionsHeading,
];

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
  switch (transaction.kind) {
    case "transfer":
      return <span>{formatMoney(transaction.amount)}</span>;
    case "expense":
      return <span>{formatMoney(-transaction.amount)}</span>;
    case "loan":
      return <span>{formatSignedMoney(transaction.amount)}</span>;
    default:
      return <Gain paise={transaction.amount} />;
  }
}

export function TransactionTable({ transactions }: { transactions: Transaction[] }) {
  const [editing, setEditing] = useState<Transaction>();
  const close = () => setEditing(undefined);

  return (
    <>
      <Table headings={headings}>
        {transactions.map((transaction) => (
          <tr key={transaction.id}>
            <td className="nowrap">{formatDate(transaction.date)}</td>
            <td>
              {titleOf(transaction)}
              {transaction.note && transaction.note !== titleOf(transaction) && (
                <span className="sub">{transaction.note}</span>
              )}
            </td>
            <td>
              {transaction.accountName}
              {transaction.toAccountName && ` → ${transaction.toAccountName}`}
            </td>
            <td className="number">
              <Amount transaction={transaction} />
            </td>
            <td className="row-actions">
              {transaction.kind === "investment" || transaction.kind === "loan" ? (
                <a href={transaction.kind === "loan" ? "#/loans" : "#/investments"}>View</a>
              ) : (
                <button type="button" className="link" onClick={() => setEditing(transaction)}>
                  {transaction.kind === "adjustment" ? "Delete" : "Edit"}
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      {editing && editing.kind === "adjustment" && (
        <FormDialog
          title="Delete this adjustment?"
          submitLabel="Delete"
          onClose={close}
          onSubmit={() => api.remove(`/transactions/${editing.id}`)}
        >
          <p>
            {editing.accountName} will go back to the balance it had without this{" "}
            {formatMoney(editing.amount)} adjustment.
          </p>
        </FormDialog>
      )}
      {editing && editing.kind !== "adjustment" && (
        <TransactionDialog transaction={editing} onClose={close} />
      )}
    </>
  );
}
