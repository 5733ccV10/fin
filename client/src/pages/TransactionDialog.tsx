import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import {
  CategoryField,
  DateField,
  NumberField,
  readSource,
  Segments,
  SelectField,
  SourceField,
  sourceOf,
  TextField,
  walletsOf,
  type Choice,
} from "../components/Fields";
import { formatDate, formatMoney, moneyToText, parseMoney, today } from "../format";
import { useApi, useForm } from "../hooks";
import type { Account, Card, Category, Transaction, Wallet } from "../types";
import { billsToPay } from "./Cards";

type FormKind = "expense" | "income" | "transfer" | "card_payment";

const editableKinds: Choice<FormKind>[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
];

const newKinds: Choice<FormKind>[] = [
  ...editableKinds,
  { value: "card_payment", label: "Pay card bill" },
];

const sourceLabels: Record<FormKind, string> = {
  expense: "Paid with",
  income: "Received in",
  transfer: "From",
  card_payment: "Paid from",
};

let lastSource = "";

export type Transfer = {
  title: string;
  fromAccount?: number;
  fromWallet?: number;
  toWallet?: number;
};

function startingSource(transaction?: Transaction, transfer?: Transfer): string {
  if (transaction) return sourceOf(transaction);
  const from = sourceOf({ accountId: transfer?.fromAccount, walletId: transfer?.fromWallet });
  if (from) return from;
  if (transfer?.toWallet !== undefined && readSource(lastSource).accountId === null) return "";
  return lastSource;
}

function startingTarget(transaction?: Transaction, transfer?: Transfer): string {
  return transaction
    ? sourceOf({ accountId: transaction.toAccountId, walletId: transaction.toWalletId })
    : sourceOf({ walletId: transfer?.toWallet });
}

export function TransactionDialog({
  transaction,
  transfer,
  onClose,
}: {
  transaction?: Transaction;
  transfer?: Transfer;
  onClose: () => void;
}) {
  const accounts = useApi<Account[]>("/accounts");
  const wallets = useApi<Wallet[]>("/wallets");
  const cards = useApi<Card[]>("/cards");
  const categories = useApi<Category[]>("/categories");
  const { values, set } = useForm({
    kind: (transaction?.kind ?? (transfer ? "transfer" : "expense")) as FormKind,
    amount: transaction ? moneyToText(transaction.amount) : "",
    date: transaction?.date ?? today(),
    source: startingSource(transaction, transfer),
    target: startingTarget(transaction, transfer),
    categoryId: transaction?.categoryId ? String(transaction.categoryId) : "",
    billId: "",
    payment: "",
    note: transaction?.note ?? "",
  });

  const isExpense = values.kind === "expense";
  const isTransfer = values.kind === "transfer";
  const isPayment = values.kind === "card_payment";
  const hasCategory = isExpense || values.kind === "income";
  const source = !isExpense && readSource(values.source).cardId !== null ? "" : values.source;
  const bills = billsToPay(cards.data ?? []);
  const loadError = accounts.error ?? wallets.error ?? cards.error ?? categories.error;
  const nothingToUse =
    accounts.data &&
    wallets.data &&
    cards.data &&
    wallets.data.length === 0 &&
    ![...accounts.data, ...cards.data].some((candidate) => !candidate.archived);

  const chooseBill = (id: string) => {
    const chosen = bills.find(({ bill }) => String(bill.id) === id);
    set("billId", id);
    set("payment", chosen ? moneyToText(chosen.bill.left) : "");
  };

  const save = async () => {
    const target = readSource(isTransfer ? values.target : "");
    const body = {
      kind: values.kind,
      amount: parseMoney(isPayment ? values.payment : values.amount, "The amount"),
      date: values.date,
      ...readSource(source),
      toAccountId: target.accountId,
      toWalletId: target.walletId,
      billId: isPayment ? Number(values.billId) : null,
      categoryId: hasCategory ? Number(values.categoryId) : null,
      note: values.note,
    };
    if (transaction) {
      await api.put(`/transactions/${transaction.id}`, body);
    } else {
      await api.post("/transactions", body);
    }
    if (!isTransfer) lastSource = source;
  };

  return (
    <FormDialog
      title={transaction ? "Edit transaction" : (transfer?.title ?? "New transaction")}
      onClose={onClose}
      onSubmit={save}
    >
      {!transfer && (
        <Segments
          label="Type"
          value={values.kind}
          choices={transaction ? editableKinds : newKinds}
          onChange={(kind) => {
            set("kind", kind);
            set("categoryId", "");
            if (kind === "card_payment" && !values.billId && bills[0]) {
              chooseBill(String(bills[0].bill.id));
            }
          }}
        />
      )}
      {loadError && (
        <p className="error" role="alert">
          {loadError}
        </p>
      )}
      {nothingToUse && (
        <p className="hint">Add a bank account, a wallet or a card on the Accounts page first.</p>
      )}
      {isPayment ? (
        <>
          {cards.data && bills.length === 0 && (
            <p className="hint">
              No card bills to pay. Expenses paid with a credit card show up here.
            </p>
          )}
          <SelectField
            label="Bill"
            value={values.billId}
            choices={bills.map(({ card, bill }) => ({
              value: String(bill.id),
              label: `${card.name}, due ${formatDate(bill.dueDate)} (${formatMoney(bill.left)} left)`,
            }))}
            placeholder="Choose a bill"
            onChange={chooseBill}
          />
          <NumberField
            label="Amount (₹)"
            hint="Enter less to pay part of it."
            value={values.payment}
            onChange={(payment) => set("payment", payment)}
          />
        </>
      ) : (
        <NumberField
          label="Amount (₹)"
          value={values.amount}
          onChange={(amount) => set("amount", amount)}
        />
      )}
      {hasCategory && (
        <CategoryField
          value={values.categoryId}
          kind={isExpense ? "expense" : "income"}
          categories={categories.data ?? []}
          onChange={(categoryId) => set("categoryId", categoryId)}
        />
      )}
      <SourceField
        label={sourceLabels[values.kind]}
        value={source}
        accounts={accounts.data}
        wallets={isPayment ? walletsOf("cash", wallets.data) : wallets.data}
        cards={isExpense ? cards.data : []}
        onChange={(chosen) => set("source", chosen)}
      />
      {isTransfer && (
        <SourceField
          label="To"
          value={values.target}
          accounts={accounts.data}
          wallets={wallets.data}
          onChange={(chosen) => set("target", chosen)}
        />
      )}
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}
