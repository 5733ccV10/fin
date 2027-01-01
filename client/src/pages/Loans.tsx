import { useId, useState } from "react";
import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import { actionsHeading, Empty, Loaded, PageHeader, Section, Table } from "../components/Display";
import {
  AccountField,
  accountIdOf,
  DateField,
  noAccount,
  NumberField,
  Segments,
  TextField,
  type Choice,
} from "../components/Fields";
import { formatDate, formatMoney, moneyToText, parseMoney, today } from "../format";
import { useApi, useForm } from "../hooks";
import type { Account, Borrower, LoanEntry, LoanKind } from "../types";

const kinds: Choice<LoanKind>[] = [
  { value: "lent", label: "Lent" },
  { value: "repaid", label: "Paid back" },
];

const headings = [
  { label: "Date" },
  { label: "Entry" },
  { label: "Account" },
  { label: "Amount", numeric: true },
  { label: "Still owed", numeric: true },
  actionsHeading,
];

type Draft = { kind: LoanKind; borrower?: Borrower; entry?: LoanEntry };

function startingAccount(entry?: LoanEntry): string {
  if (!entry) return "";
  return entry.accountId === null ? noAccount : String(entry.accountId);
}

function LoanDialog({
  draft,
  borrowers,
  onClose,
}: {
  draft: Draft;
  borrowers: Borrower[];
  onClose: () => void;
}) {
  const { entry, borrower } = draft;
  const names = useId();
  const accounts = useApi<Account[]>("/accounts");
  const { values, set } = useForm({
    name: borrower?.name ?? "",
    kind: draft.kind,
    date: entry?.date ?? today(),
    amount: entry ? moneyToText(entry.amount) : "",
    accountId: startingAccount(entry),
    note: entry?.note ?? "",
  });
  const lending = values.kind === "lent";

  const save = async () => {
    const body = {
      name: values.name,
      kind: values.kind,
      date: values.date,
      amount: parseMoney(values.amount, "The amount"),
      accountId: accountIdOf(values.accountId),
      note: values.note,
    };
    await (entry ? api.put(`/loans/${entry.id}`, body) : api.post("/loans", body));
  };

  return (
    <FormDialog
      title={entry ? "Edit loan entry" : lending ? "Lend money" : "Record money paid back"}
      onClose={onClose}
      onSubmit={save}
      onDelete={entry && (() => api.remove(`/loans/${entry.id}`))}
      deleteQuestion="Delete this entry? What they owe and the account balance will change."
    >
      <Segments
        label="Type"
        value={values.kind}
        choices={kinds}
        onChange={(kind) => set("kind", kind)}
      />
      {borrower ? (
        <p>
          <strong>{borrower.name}</strong> owes {formatMoney(borrower.outstanding)}
        </p>
      ) : (
        <label className="field">
          <span className="field-label">Person</span>
          <input
            type="text"
            list={names}
            autoComplete="off"
            maxLength={100}
            required
            value={values.name}
            onChange={(event) => set("name", event.target.value)}
          />
          <datalist id={names}>
            {borrowers.map((known) => (
              <option key={known.id} value={known.name} />
            ))}
          </datalist>
        </label>
      )}
      <NumberField
        label="Amount (₹)"
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <AccountField
        label={lending ? "Paid from" : "Received in"}
        hint="If the account's opening balance already accounts for this, choose the last option."
        value={values.accountId}
        accounts={accounts.data ?? []}
        allowNone="Don't change any balance"
        onChange={(accountId) => set("accountId", accountId)}
      />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}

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

export function LoansPage() {
  const loans = useApi<Borrower[]>("/loans");
  const [draft, setDraft] = useState<Draft>();
  const [renaming, setRenaming] = useState<Borrower>();

  return (
    <>
      <PageHeader title="Loans">
        <button type="button" className="button" onClick={() => setDraft({ kind: "lent" })}>
          Lend money
        </button>
      </PageHeader>
      <Loaded from={loans}>
        {(data) => (
          <>
            {data.length === 0 ? (
              <section className="card">
                <Empty>Record money you've lent to people here, and what they pay back.</Empty>
              </section>
            ) : (
              <p>{summaryOf(data)}</p>
            )}
            {data.map((borrower) => (
              <Section
                key={borrower.id}
                title={
                  borrower.outstanding > 0
                    ? `${borrower.name} owes ${formatMoney(borrower.outstanding)}`
                    : `${borrower.name} has paid everything back`
                }
                action={
                  <div className="row-actions">
                    <button
                      type="button"
                      className="link"
                      onClick={() => setDraft({ kind: "lent", borrower })}
                    >
                      Lend more
                    </button>
                    {borrower.outstanding > 0 && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => setDraft({ kind: "repaid", borrower })}
                      >
                        Paid back
                      </button>
                    )}
                    <button type="button" className="link" onClick={() => setRenaming(borrower)}>
                      Rename
                    </button>
                  </div>
                }
              >
                <p className="muted">
                  Lent {formatMoney(borrower.lent)}, paid back {formatMoney(borrower.repaid)}
                </p>
                <Table headings={headings}>
                  {borrower.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="nowrap">{formatDate(entry.date)}</td>
                      <td>
                        {entry.kind === "lent" ? "Lent" : "Paid back"}
                        {entry.note && <span className="sub">{entry.note}</span>}
                      </td>
                      <td>{entry.accountName ?? "–"}</td>
                      <td className="number">{formatMoney(entry.amount)}</td>
                      <td className="number">{formatMoney(entry.outstanding)}</td>
                      <td className="row-actions">
                        <button
                          type="button"
                          className="link"
                          onClick={() => setDraft({ kind: entry.kind, borrower, entry })}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </Table>
              </Section>
            ))}
          </>
        )}
      </Loaded>
      {draft && (
        <LoanDialog
          draft={draft}
          borrowers={loans.data ?? []}
          onClose={() => setDraft(undefined)}
        />
      )}
      {renaming && <RenameDialog borrower={renaming} onClose={() => setRenaming(undefined)} />}
    </>
  );
}
