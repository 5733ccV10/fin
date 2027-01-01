import { api, messageOf } from "../../api";
import { confirmDelete, FormDialog, showDialog } from "../../components/Dialog";
import { Loaded, Tag } from "../../components/Display";
import {
  AccountField,
  DateField,
  NumberField,
  SelectField,
  SuggestField,
} from "../../components/Fields";
import { List, type Column, type RowAction } from "../../components/List";
import {
  formatAmount,
  formatDate,
  formatMoney,
  formatMonth,
  moneyToText,
  parseDecimal,
  parseMoney,
  parseOptionalMoney,
  parseWhole,
  shiftMonth,
  today,
} from "../../format";
import { refresh, useApi, useForm } from "../../hooks";
import { useCommands } from "../../keyboard";
import { say } from "../../store";
import type { Account, Instalment, Instrument, Sip } from "../../types";

function SipDialog({ sip, onClose }: { sip?: Sip; onClose: () => void }) {
  const accounts = useApi<Account[]>("/accounts");
  const instruments = useApi<Instrument[]>("/instruments");
  const { values, set } = useForm({
    name: sip?.name ?? "",
    amount: sip ? moneyToText(sip.amount) : "",
    day: sip ? String(sip.day) : "",
    startDate: sip?.startDate ?? today(),
    endDate: sip?.endDate ?? "",
    accountId: sip ? String(sip.accountId) : "",
    heldUnits: "",
    heldCost: "",
  });

  const save = async () => {
    const body = {
      name: values.name,
      amount: parseMoney(values.amount, "The amount"),
      day: parseWhole(values.day, "The day"),
      startDate: values.startDate,
      endDate: values.endDate || null,
      accountId: Number(values.accountId),
    };
    if (sip) {
      await api.put(`/sips/${sip.id}`, body);
      return;
    }
    await api.post("/sips", {
      ...body,
      heldUnits: values.heldUnits.trim() === "" ? null : parseDecimal(values.heldUnits, "Units"),
      heldCost: parseOptionalMoney(values.heldCost, "The amount invested"),
    });
  };

  return (
    <FormDialog title={sip ? "Edit SIP" : "Add SIP"} onClose={onClose} onSubmit={save}>
      <SuggestField
        label="Fund"
        hint="Pick one you've used before, or type a new name."
        value={values.name}
        suggestions={(instruments.data ?? [])
          .filter((instrument) => instrument.kind === "mutual_fund")
          .map((instrument) => instrument.name)}
        onChange={(name) => set("name", name)}
      />
      <NumberField
        label={sip && sip.changes.length > 0 ? "Amount at the start (₹)" : "Monthly amount (₹)"}
        hint={sip && "To change it from a later month, press C on the SIP instead."}
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <NumberField
        label="Day of the month"
        hint="31 means the last day."
        value={values.day}
        onChange={(day) => set("day", day)}
      />
      <AccountField
        label="Paid from"
        value={values.accountId}
        accounts={accounts.data ?? []}
        onChange={(accountId) => set("accountId", accountId)}
      />
      <DateField
        label="Track from"
        hint="Instalments due from this date are listed for you to record."
        value={values.startDate}
        future
        onChange={(startDate) => set("startDate", startDate)}
      />
      {!sip && (
        <>
          <NumberField
            label="Units you hold"
            hint="From before that date. Leave empty if none, or if they're already in Stocks and funds."
            value={values.heldUnits}
            required={false}
            onChange={(heldUnits) => set("heldUnits", heldUnits)}
          />
          <NumberField
            label="Amount invested (₹)"
            hint="What those units cost you in total. No balance changes."
            value={values.heldCost}
            required={values.heldUnits.trim() !== ""}
            onChange={(heldCost) => set("heldCost", heldCost)}
          />
        </>
      )}
      <DateField
        label="End date"
        hint="Leave empty if it has no end."
        value={values.endDate}
        required={false}
        future
        onChange={(endDate) => set("endDate", endDate)}
      />
    </FormDialog>
  );
}

function changeMonths(sip: Sip): string[] {
  const latest = sip.startDate > today() ? sip.startDate : today();
  const end = sip.endDate ?? shiftMonth(latest, 24);
  const months: string[] = [];
  for (let month = shiftMonth(sip.startDate, 1); month <= end; month = shiftMonth(month, 1)) {
    months.push(month);
  }
  return months;
}

function AmountDialog({ sip, onClose }: { sip: Sip; onClose: () => void }) {
  const months = changeMonths(sip);
  const next = shiftMonth(today(), 1);
  const { values, set } = useForm({
    month: months.find((month) => month >= next) ?? months[months.length - 1] ?? "",
    amount: "",
  });
  return (
    <FormDialog
      title={`Change ${sip.name}`}
      onClose={onClose}
      onSubmit={() =>
        api.put(`/sips/${sip.id}/amount`, {
          month: values.month,
          amount: parseMoney(values.amount, "The amount"),
        })
      }
    >
      <p className="hint">
        {[
          `${formatMoney(sip.amount)} at the start`,
          ...sip.changes.map(
            ({ month, amount }) => `${formatMoney(amount)} from ${formatMonth(month)}`,
          ),
        ].join(", ")}
        .
      </p>
      <NumberField
        label="New amount (₹)"
        hint="To undo a change, pick its month and enter the amount from before it."
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <SelectField
        label="From"
        hint="Applies until the next change. Instalments you've recorded stay as they are."
        value={values.month}
        choices={months.map((month) => ({ value: month, label: formatMonth(month) }))}
        onChange={(month) => set("month", month)}
      />
    </FormDialog>
  );
}

function nextChange(sip: Sip): string {
  const change = sip.changes.find(({ month }) => month > today());
  return change ? `${formatAmount(change.amount)} from ${formatMonth(change.month)}` : "–";
}

function RecordDialog({ instalment, onClose }: { instalment: Instalment; onClose: () => void }) {
  const { values, set } = useForm({
    date: instalment.dueDate,
    amount: moneyToText(instalment.amount),
    quantity: "",
    price: "",
  });
  return (
    <FormDialog
      title={`Record ${instalment.name}`}
      onClose={onClose}
      onSubmit={() =>
        api.post(`/instalments/${instalment.id}/record`, {
          date: values.date,
          amount: parseMoney(values.amount, "The amount"),
          quantity: parseDecimal(values.quantity, "Units"),
          price: parseDecimal(values.price, "The NAV"),
        })
      }
    >
      <p className="hint">The units and NAV are in the fund house's confirmation or your app.</p>
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <NumberField
        label="Amount paid (₹)"
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <NumberField
        label="Units"
        value={values.quantity}
        onChange={(quantity) => set("quantity", quantity)}
      />
      <NumberField label="NAV (₹)" value={values.price} onChange={(price) => set("price", price)} />
    </FormDialog>
  );
}

async function setSkipped(instalment: Instalment, skipped: boolean) {
  try {
    await api.put(`/instalments/${instalment.id}/skipped`, { skipped });
  } catch (problem) {
    say(messageOf(problem));
    return;
  }
  say(skipped ? "Instalment skipped." : "Instalment waiting to be recorded again.");
  refresh();
}

const instalmentColumns: Column<Instalment>[] = [
  { label: "Due", cell: (instalment) => formatDate(instalment.dueDate) },
  {
    label: "Fund",
    cell: (instalment) => (
      <>
        {instalment.name} {instalment.skipped && <Tag>Skipped</Tag>}
      </>
    ),
  },
  { label: "Account", cell: (instalment) => instalment.accountName },
  { label: "Amount", end: true, cell: (instalment) => formatAmount(instalment.amount) },
];

const instalmentActions: RowAction<Instalment>[] = [
  {
    key: "Enter",
    label: "Record",
    when: (instalment) => !instalment.skipped,
    run: (instalment) =>
      showDialog((close) => <RecordDialog instalment={instalment} onClose={close} />),
  },
  {
    key: "s",
    label: (instalment) => (instalment.skipped ? "Undo skip" : "Skip"),
    run: (instalment) => void setSkipped(instalment, !instalment.skipped),
  },
];

const sipColumns: Column<Sip>[] = [
  {
    label: "Fund",
    cell: (sip) => (
      <>
        {sip.name} {sip.endDate && sip.endDate < today() && <Tag>Ended</Tag>}
      </>
    ),
  },
  { label: "Amount", end: true, cell: (sip) => formatAmount(sip.currentAmount) },
  { label: "Next change", cell: nextChange },
  { label: "Day", end: true, cell: (sip) => sip.day },
  { label: "Account", cell: (sip) => sip.accountName },
  { label: "Started", cell: (sip) => formatDate(sip.startDate) },
  { label: "Ends", cell: (sip) => (sip.endDate ? formatDate(sip.endDate) : "–") },
];

const sipActions: RowAction<Sip>[] = [
  {
    key: "Enter",
    label: "Edit",
    run: (sip) => showDialog((close) => <SipDialog sip={sip} onClose={close} />),
  },
  {
    key: "c",
    label: "Change amount",
    when: (sip) => changeMonths(sip).length > 0,
    run: (sip) => showDialog((close) => <AmountDialog sip={sip} onClose={close} />),
  },
  {
    key: "Delete",
    label: "Delete",
    run: (sip) =>
      confirmDelete(
        "Delete SIP",
        `Delete the ${sip.name} SIP? Instalments you've recorded stay in your holdings. To stop it but keep it listed, set an end date instead.`,
        `/sips/${sip.id}`,
      ),
  },
];

export function SipsTab() {
  const sips = useApi<Sip[]>("/sips");
  const instalments = useApi<Instalment[]>("/instalments");
  useCommands("page", [
    {
      key: "a",
      label: "Add SIP",
      run: () => showDialog((close) => <SipDialog onClose={close} />),
    },
  ]);

  return (
    <Loaded from={instalments}>
      {(due) => (
        <Loaded from={sips}>
          {(running) => (
            <>
              <List
                title="Instalments to record"
                columns={instalmentColumns}
                rows={due}
                rowKey={(instalment) => instalment.id}
                actions={instalmentActions}
                empty="Nothing to record."
              />
              <List
                title="SIPs"
                columns={sipColumns}
                rows={running}
                rowKey={(sip) => sip.id}
                actions={sipActions}
                empty="No SIPs yet. Press A to add one."
              />
            </>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}
