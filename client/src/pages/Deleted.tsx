import { api, messageOf } from "../api";
import { Loaded, Note } from "../components/Display";
import { List, type Column, type RowAction } from "../components/List";
import { formatAmount, formatDate, formatMoment } from "../format";
import { refresh, useApi } from "../hooks";
import { say } from "../store";
import type { Deletion, DeletionKind } from "../types";

const kinds: Record<DeletionKind, string> = {
  account: "Bank account",
  wallet: "Wallet",
  card: "Card",
  category: "Category",
  transaction: "Transaction",
  salary: "Salary",
  recurring: "Recurring bill",
  loan: "Loan",
  trade: "Trade",
  sip: "SIP",
  ipo: "IPO",
  option: "Option",
};

async function restore(deletion: Deletion) {
  try {
    await api.post(`/deletions/${deletion.id}/restore`);
  } catch (problem) {
    say(messageOf(problem));
    return;
  }
  say(`Restored ${deletion.label}.`);
  refresh();
}

const columns: Column<Deletion>[] = [
  { label: "Deleted", cell: (deletion) => formatMoment(deletion.deletedAt) },
  { label: "Type", cell: (deletion) => kinds[deletion.kind] },
  { label: "Details", cell: (deletion) => <Note text={deletion.label} /> },
  { label: "Date", cell: (deletion) => deletion.date && formatDate(deletion.date) },
  {
    label: "Amount",
    end: true,
    cell: (deletion) => deletion.amount !== null && formatAmount(deletion.amount),
  },
];

const actions: RowAction<Deletion>[] = [
  { key: "Enter", label: "Restore", run: (deletion) => void restore(deletion) },
];

export function DeletedPage() {
  const deletions = useApi<Deletion[]>("/deletions");
  return (
    <Loaded from={deletions}>
      {(all) => (
        <List
          title="Deleted"
          columns={columns}
          rows={all}
          rowKey={(deletion) => deletion.id}
          actions={actions}
          empty="Nothing has been deleted."
          foot="Restoring also brings back anything deleted with it, and updates balances and bills."
        />
      )}
    </Loaded>
  );
}
