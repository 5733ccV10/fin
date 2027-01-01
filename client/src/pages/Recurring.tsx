import { api, messageOf } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded, Tag } from "../components/Display";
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
  type Choice,
} from "../components/Fields";
import { List, type Column, type RowAction } from "../components/List";
import {
  formatAmount,
  formatDate,
  formatMoney,
  moneyToText,
  parseMoney,
  parseWhole,
  today,
} from "../format";
import { refresh, useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import { say } from "../store";
import type { Account, Card, Category, RecurringBill, RecurringDue, Wallet } from "../types";

const custom = "custom";

const repeats: Choice[] = [
  { value: "1", label: "Every month" },
  { value: "3", label: "Every 3 months" },
  { value: "6", label: "Every 6 months" },
  { value: "12", label: "Every year" },
  { value: custom, label: "Custom" },
];

function repeatOf(months: number): Choice | undefined {
  return repeats.find((choice) => choice.value === String(months));
}

type Counted = "spread" | "once";

const countedChoices: Choice<Counted>[] = [
  { value: "spread", label: "Spread over those months" },
  { value: "once", label: "All in the month I pay" },
];

type WhenDue = "automatic" | "ask";

const whenDueChoices: Choice<WhenDue>[] = [
  { value: "automatic", label: "Add it automatically" },
  { value: "ask", label: "Ask me first" },
];

function PaidWith({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const accounts = useApi<Account[]>("/accounts");
  const wallets = useApi<Wallet[]>("/wallets");
  const cards = useApi<Card[]>("/cards");
  const problem = accounts.error ?? wallets.error ?? cards.error;
  return (
    <>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <SourceField
        label="Paid with"
        value={value}
        accounts={accounts.data}
        wallets={wallets.data}
        cards={cards.data}
        onChange={onChange}
      />
    </>
  );
}

function BillDialog({ bill, onClose }: { bill?: RecurringBill; onClose: () => void }) {
  const categories = useApi<Category[]>("/categories");
  const { values, set } = useForm({
    name: bill?.name ?? "",
    amount: bill ? moneyToText(bill.amount) : "",
    whenDue: (bill && !bill.automatic ? "ask" : "automatic") as WhenDue,
    categoryId: bill ? String(bill.categoryId) : "",
    source: bill ? sourceOf(bill) : "",
    repeat: repeatOf(bill?.months ?? 1)?.value ?? custom,
    customMonths: bill && !repeatOf(bill.months) ? String(bill.months) : "",
    counted: (bill && bill.months > 1 && !bill.spread ? "once" : "spread") as Counted,
    startDate: bill?.startDate ?? today(),
    endDate: bill?.endDate ?? "",
  });
  const automatic = values.whenDue === "automatic";
  const isCustom = values.repeat === custom;
  const months = (isCustom ? values.customMonths : values.repeat).trim();
  const coversMonths = months !== "1";

  const save = async () => {
    const body = {
      name: values.name,
      amount: parseMoney(values.amount, "The amount"),
      automatic,
      categoryId: Number(values.categoryId),
      ...readSource(values.source),
      months: parseWhole(months, "The number of months"),
      spread: coversMonths && values.counted === "spread",
      startDate: values.startDate,
      endDate: values.endDate || null,
    };
    await (bill ? api.put(`/recurring/${bill.id}`, body) : api.post("/recurring", body));
  };

  return (
    <FormDialog
      title={bill ? "Edit recurring bill" : "Add bill or subscription"}
      onClose={onClose}
      onSubmit={save}
    >
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
      <Segments
        label="When it's due"
        value={values.whenDue}
        choices={whenDueChoices}
        onChange={(whenDue) => set("whenDue", whenDue)}
      />
      <NumberField
        label={automatic ? "Amount (₹)" : "Usual amount (₹)"}
        hint={automatic ? undefined : "You can change it each time you record the bill."}
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <CategoryField
        value={values.categoryId}
        kind="expense"
        categories={categories.data ?? []}
        onChange={(categoryId) => set("categoryId", categoryId)}
      />
      <PaidWith value={values.source} onChange={(source) => set("source", source)} />
      <SelectField
        label="Repeats"
        value={values.repeat}
        choices={repeats}
        onChange={(repeat) => set("repeat", repeat)}
      />
      {isCustom && (
        <NumberField
          label="Number of months"
          hint="From 1 to 60. It's due again after this many months."
          value={values.customMonths}
          onChange={(customMonths) => set("customMonths", customMonths)}
        />
      )}
      {coversMonths && (
        <SelectField
          label="Count as spending"
          hint={
            values.counted === "spread"
              ? `An equal part counts in each of the ${months ? `${months} ` : ""}months. The full amount still leaves your account on the due date.`
              : "The full amount counts as spending in the month you pay it."
          }
          value={values.counted}
          choices={countedChoices}
          onChange={(counted) => set("counted", counted)}
        />
      )}
      <DateField
        label="First due date"
        hint={
          bill
            ? "If you change the dates, anything already due waits for you to record it."
            : "If it's in the past, every due date since then is added too."
        }
        value={values.startDate}
        future
        onChange={(startDate) => set("startDate", startDate)}
      />
      <DateField
        label="End date"
        hint="Leave empty if it has no end. For a plan you won't renew, use the first due date."
        value={values.endDate}
        required={false}
        future
        onChange={(endDate) => set("endDate", endDate)}
      />
    </FormDialog>
  );
}

function RecordDialog({ due, onClose }: { due: RecurringDue; onClose: () => void }) {
  const { values, set } = useForm({
    amount: moneyToText(due.amount),
    source: sourceOf(due),
    date: due.dueDate,
  });
  return (
    <FormDialog
      title={`Record ${due.name}`}
      onClose={onClose}
      onSubmit={() =>
        api.post(`/dues/${due.id}/record`, {
          date: values.date,
          amount: parseMoney(values.amount, "The amount"),
          ...readSource(values.source),
        })
      }
    >
      <p className="hint">Adds an expense under {due.categoryName}.</p>
      <NumberField
        label="Amount (₹)"
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <PaidWith value={values.source} onChange={(source) => set("source", source)} />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
    </FormDialog>
  );
}

async function setSkipped(due: RecurringDue, skipped: boolean) {
  try {
    await api.put(`/dues/${due.id}/skipped`, { skipped });
  } catch (problem) {
    say(messageOf(problem));
    return;
  }
  say(skipped ? "Bill skipped." : "Bill waiting to be recorded again.");
  refresh();
}

const dueColumns: Column<RecurringDue>[] = [
  { label: "Due", cell: (due) => formatDate(due.dueDate) },
  {
    label: "Bill",
    cell: (due) => (
      <>
        {due.name} {due.skipped && <Tag>Skipped</Tag>}
      </>
    ),
  },
  { label: "Category", cell: (due) => due.categoryName },
  { label: "Usual amount", end: true, cell: (due) => formatAmount(due.amount) },
];

const dueActions: RowAction<RecurringDue>[] = [
  {
    key: "Enter",
    label: "Record",
    when: (due) => !due.skipped,
    run: (due) => showDialog((close) => <RecordDialog due={due} onClose={close} />),
  },
  {
    key: "s",
    label: (due) => (due.skipped ? "Undo skip" : "Skip"),
    run: (due) => void setSkipped(due, !due.skipped),
  },
];

const billColumns: Column<RecurringBill>[] = [
  { label: "Bill", cell: (bill) => bill.name },
  {
    label: "Next due",
    cell: (bill) => (bill.nextDue ? formatDate(bill.nextDue) : <Tag>Ended</Tag>),
  },
  {
    label: "Repeats",
    cell: (bill) => (
      <>
        {repeatOf(bill.months)?.label ?? `Every ${bill.months} months`}{" "}
        {bill.spread && (
          <Tag>{formatMoney(Math.round(bill.amount / bill.months))} a month</Tag>
        )}
      </>
    ),
  },
  { label: "Category", cell: (bill) => bill.categoryName },
  { label: "Paid with", cell: (bill) => bill.accountName ?? bill.walletName ?? bill.cardName },
  { label: "When due", cell: (bill) => (bill.automatic ? "Added for you" : "Asks you") },
  { label: "Amount", end: true, cell: (bill) => formatAmount(bill.amount) },
];

const billActions: RowAction<RecurringBill>[] = [
  {
    key: "Enter",
    label: "Edit",
    run: (bill) => showDialog((close) => <BillDialog bill={bill} onClose={close} />),
  },
  {
    key: "Delete",
    label: "Delete",
    run: (bill) =>
      confirmDelete(
        "Delete recurring bill",
        `Delete ${bill.name}? Expenses already recorded stay in Transactions. To stop it but keep it listed, set an end date instead.`,
        `/recurring/${bill.id}`,
      ),
  },
];

function summaryOf(bills: RecurringBill[]): string {
  const monthly = bills
    .filter((bill) => bill.nextDue !== null)
    .reduce((sum, bill) => sum + bill.amount / bill.months, 0);
  return `About ${formatMoney(Math.round(monthly))} a month, with longer ones spread out.`;
}

export function RecurringPage() {
  const bills = useApi<RecurringBill[]>("/recurring");
  const dues = useApi<RecurringDue[]>("/dues");
  useCommands("page", [
    {
      key: "a",
      label: "Add bill or subscription",
      run: () => showDialog((close) => <BillDialog onClose={close} />),
    },
  ]);

  return (
    <Loaded from={dues}>
      {(waiting) => (
        <Loaded from={bills}>
          {(all) => (
            <>
              <List
                title="Bills to record"
                columns={dueColumns}
                rows={waiting}
                rowKey={(due) => due.id}
                actions={dueActions}
                empty="Nothing to record."
                foot="If you delete a recurring bill's expense from Transactions, it waits here again."
              />
              <List
                title="Bills and subscriptions"
                columns={billColumns}
                rows={all}
                rowKey={(bill) => bill.id}
                actions={billActions}
                empty="None yet. Press A to add rent, electricity, Netflix and so on."
                foot={all.length > 0 && summaryOf(all)}
              />
            </>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}
