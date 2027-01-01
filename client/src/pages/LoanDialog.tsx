import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import {
  DateField,
  noAccount,
  NumberField,
  readSource,
  Segments,
  SourceField,
  sourceOf,
  SuggestField,
  TextField,
  walletsOf,
  type Choice,
} from "../components/Fields";
import { formatMoney, moneyToText, parseMoney, today } from "../format";
import { useApi, useForm } from "../hooks";
import type { Account, Borrower, LoanEntry, LoanKind, Wallet } from "../types";

const kinds: Choice<LoanKind>[] = [
  { value: "lent", label: "Lent" },
  { value: "repaid", label: "Paid back" },
];

function startingSource(entry?: LoanEntry): string {
  if (!entry) return "";
  return sourceOf({ accountId: entry.accountId, walletId: entry.walletId }) || noAccount;
}

export function LoanDialog({
  kind,
  borrower,
  entry,
  onClose,
}: {
  kind: LoanKind;
  borrower?: Borrower;
  entry?: LoanEntry;
  onClose: () => void;
}) {
  const accounts = useApi<Account[]>("/accounts");
  const wallets = useApi<Wallet[]>("/wallets");
  const borrowers = useApi<Borrower[]>("/loans");
  const { values, set } = useForm({
    name: borrower?.name ?? "",
    kind,
    date: entry?.date ?? today(),
    amount: entry ? moneyToText(entry.amount) : "",
    source: startingSource(entry),
    note: entry?.note ?? "",
  });
  const lending = values.kind === "lent";
  const known = borrowers.data?.find(
    (candidate) => candidate.name.toLowerCase() === values.name.trim().toLowerCase(),
  );
  const owes = known && `${known.name} owes ${formatMoney(known.outstanding)}`;

  const save = async () => {
    const { accountId, walletId } = readSource(values.source);
    const body = {
      name: values.name,
      kind: values.kind,
      date: values.date,
      amount: parseMoney(values.amount, "The amount"),
      accountId,
      walletId,
      note: values.note,
    };
    await (entry ? api.put(`/loans/${entry.id}`, body) : api.post("/loans", body));
  };

  return (
    <FormDialog
      title={entry ? "Edit loan entry" : lending ? "Lend money" : "Record money paid back"}
      start={borrower && !entry ? 2 : 1}
      onClose={onClose}
      onSubmit={save}
    >
      <Segments
        label="Type"
        value={values.kind}
        choices={kinds}
        onChange={(chosen) => set("kind", chosen)}
      />
      {entry ? (
        <p className="hint">{owes ?? values.name}</p>
      ) : (
        <SuggestField
          label="Person"
          hint={owes}
          value={values.name}
          suggestions={(borrowers.data ?? []).map((candidate) => candidate.name)}
          onChange={(name) => set("name", name)}
        />
      )}
      <NumberField
        label="Amount (₹)"
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <SourceField
        label={lending ? "Paid from" : "Received in"}
        hint="If the opening balance already accounts for this, choose the last option."
        value={values.source}
        accounts={accounts.data}
        wallets={walletsOf("cash", wallets.data)}
        allowNone="Don't change any balance"
        onChange={(source) => set("source", source)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}
