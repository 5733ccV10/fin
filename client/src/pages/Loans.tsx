import { useState } from "react";
import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded, Note } from "../components/Display";
import { TextField } from "../components/Fields";
import { List } from "../components/List";
import { formatAmount, formatDate, formatMoney } from "../format";
import { useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import type { Borrower, LoanKind } from "../types";
import { LoanDialog } from "./LoanDialog";

function RenameDialog({ borrower, onClose }: { borrower: Borrower; onClose: () => void }) {
  const { values, set } = useForm({ name: borrower.name });
  return (
    <FormDialog
      title={`Rename ${borrower.name}`}
      onClose={onClose}
      onSubmit={() => api.put(`/borrowers/${borrower.id}`, values)}
    >
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
    </FormDialog>
  );
}

function summaryOf(borrowers: Borrower[]): string {
  const owing = borrowers.filter((borrower) => borrower.outstanding > 0);
  if (owing.length === 0) return "Nobody owes you anything right now.";
  const total = owing.reduce((sum, borrower) => sum + borrower.outstanding, 0);
  return owing.length === 1
    ? `1 person owes you ${formatMoney(total)}.`
    : `${owing.length} people owe you ${formatMoney(total)} in total.`;
}

function Ledger({ borrower }: { borrower: Borrower }) {
  return (
    <List
      title={`Loans to ${borrower.name}`}
      columns={[
        { label: "Date", cell: (entry) => formatDate(entry.date) },
        { label: "Entry", cell: (entry) => (entry.kind === "lent" ? "Lent" : "Paid back") },
        { label: "Note", cell: (entry) => <Note text={entry.note} /> },
        {
          label: "Account or wallet",
          cell: (entry) => entry.accountName ?? entry.walletName ?? "–",
        },
        {
          label: "Amount",
          end: true,
          cell: (entry) => (
            <span className={entry.kind === "repaid" ? "received" : undefined}>
              {formatAmount(entry.amount)}
            </span>
          ),
        },
        { label: "Then owed", end: true, cell: (entry) => formatAmount(entry.outstanding) },
      ]}
      rows={borrower.entries}
      rowKey={(entry) => entry.id}
      actions={[
        {
          key: "Enter",
          label: "Edit",
          run: (entry) =>
            showDialog((close) => (
              <LoanDialog kind={entry.kind} borrower={borrower} entry={entry} onClose={close} />
            )),
        },
        {
          key: "Delete",
          label: "Delete",
          run: (entry) =>
            confirmDelete(
              "Delete loan entry",
              `Delete ${formatMoney(entry.amount)} ${entry.kind === "lent" ? "lent to" : "paid back by"} ${borrower.name}? What they owe and your balance will change.`,
              `/loans/${entry.id}`,
            ),
        },
      ]}
      empty="Nothing here."
    />
  );
}

export function LoansPage({ start }: { start: number }) {
  const loans = useApi<Borrower[]>("/loans");
  const [chosen, setChosen] = useState(start);
  const borrower = loans.data?.find((candidate) => candidate.id === chosen) ?? loans.data?.[0];

  const record = (kind: LoanKind) =>
    showDialog((close) => <LoanDialog kind={kind} borrower={borrower} onClose={close} />);
  useCommands("page", [
    { key: "l", label: "Lend", run: () => record("lent") },
    { key: "p", label: "Paid back", run: () => record("repaid") },
  ]);

  return (
    <Loaded from={loans}>
      {(data) => (
        <div className="split">
          <List
            title="People"
            columns={[
              { label: "Person", cell: (person) => person.name },
              { label: "Lent", end: true, cell: (person) => formatAmount(person.lent) },
              { label: "Paid back", end: true, cell: (person) => formatAmount(person.repaid) },
              {
                label: "Owes",
                end: true,
                cell: (person) =>
                  person.outstanding > 0 ? formatAmount(person.outstanding) : "settled",
              },
            ]}
            rows={data}
            rowKey={(person) => person.id}
            actions={[
              {
                key: "r",
                label: "Rename",
                run: (person) =>
                  showDialog((close) => <RenameDialog borrower={person} onClose={close} />),
              },
            ]}
            start={start}
            onSelect={(person) => setChosen(person.id)}
            empty="Press L to record money you've lent."
            foot={data.length > 0 && summaryOf(data)}
          />
          {borrower && <Ledger key={borrower.id} borrower={borrower} />}
        </div>
      )}
    </Loaded>
  );
}
