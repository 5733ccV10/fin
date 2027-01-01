import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import {
  AccountField,
  CategoryField,
  DateField,
  NumberField,
  Segments,
  TextField,
  type Choice,
} from "../components/Fields";
import { moneyToText, parseMoney, today } from "../format";
import { useApi, useForm } from "../hooks";
import type { Account, Category, Transaction } from "../types";

type EditableKind = "expense" | "income" | "transfer";

const kinds: Choice<EditableKind>[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
];

let lastAccount = "";

function idText(id: number | null | undefined): string {
  return id == null ? "" : String(id);
}

export function TransactionDialog({
  transaction,
  onClose,
}: {
  transaction?: Transaction;
  onClose: () => void;
}) {
  const accounts = useApi<Account[]>("/accounts");
  const categories = useApi<Category[]>("/categories");
  const { values, set } = useForm({
    kind: (transaction?.kind ?? "expense") as EditableKind,
    amount: transaction ? moneyToText(transaction.amount) : "",
    date: transaction?.date ?? today(),
    accountId: transaction ? idText(transaction.accountId) : lastAccount,
    toAccountId: idText(transaction?.toAccountId),
    categoryId: idText(transaction?.categoryId),
    note: transaction?.note ?? "",
  });

  const open = (accounts.data ?? []).filter((account) => !account.archived);
  const isTransfer = values.kind === "transfer";

  const save = async () => {
    const body = {
      kind: values.kind,
      amount: parseMoney(values.amount, "The amount"),
      date: values.date,
      accountId: Number(values.accountId),
      toAccountId: isTransfer ? Number(values.toAccountId) : null,
      categoryId: isTransfer ? null : Number(values.categoryId),
      note: values.note,
    };
    if (transaction) {
      await api.put(`/transactions/${transaction.id}`, body);
    } else {
      await api.post("/transactions", body);
    }
    lastAccount = values.accountId;
  };

  return (
    <FormDialog
      title={transaction ? "Edit transaction" : "Add transaction"}
      onClose={onClose}
      onSubmit={save}
      onDelete={transaction && (() => api.remove(`/transactions/${transaction.id}`))}
      deleteQuestion="Delete this transaction? The account balance will change."
    >
      <Segments
        label="Type"
        value={values.kind}
        choices={kinds}
        onChange={(kind) => {
          set("kind", kind);
          set("categoryId", "");
        }}
      />
      {(accounts.error || categories.error) && (
        <p className="error" role="alert">
          {accounts.error ?? categories.error}
        </p>
      )}
      {accounts.data && open.length === 0 && (
        <p className="hint">Add an account on the Accounts page first.</p>
      )}
      <NumberField
        label="Amount (₹)"
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <AccountField
        label={isTransfer ? "From" : "Account"}
        value={values.accountId}
        accounts={accounts.data ?? []}
        onChange={(accountId) => set("accountId", accountId)}
      />
      {isTransfer ? (
        <AccountField
          label="To"
          hint="To pay a credit card bill, choose the card here."
          value={values.toAccountId}
          accounts={accounts.data ?? []}
          onChange={(toAccountId) => set("toAccountId", toAccountId)}
        />
      ) : (
        <CategoryField
          value={values.categoryId}
          kind={values.kind === "income" ? "income" : "expense"}
          categories={categories.data ?? []}
          onChange={(categoryId) => set("categoryId", categoryId)}
        />
      )}
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}
