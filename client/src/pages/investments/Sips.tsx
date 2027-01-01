import { api, messageOf } from "../../api";
import { confirmDelete, FormDialog, showDialog } from "../../components/Dialog";
import { Loaded, Tag } from "../../components/Display";
import { AccountField, DateField, NumberField, SuggestField } from "../../components/Fields";
import { List, type Column, type RowAction } from "../../components/List";
import {
  formatAmount,
  formatDate,
  moneyToText,
  parseDecimal,
  parseMoney,
  parseWhole,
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
    await (sip ? api.put(`/sips/${sip.id}`, body) : api.post("/sips", body));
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
        label="Monthly amount (₹)"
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
        hint="Instalments due from this date are listed for you to record. Add older ones as a fund trade."
        value={values.startDate}
        future
        onChange={(startDate) => set("startDate", startDate)}
      />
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
  { label: "Amount", end: true, cell: (sip) => formatAmount(sip.amount) },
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
