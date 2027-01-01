import { useState } from "react";
import { api, messageOf } from "../../api";
import { FormDialog } from "../../components/Dialog";
import { actionsHeading, Empty, Loaded, Section, Table, Tag } from "../../components/Display";
import { AccountField, DateField, InstrumentField, NumberField } from "../../components/Fields";
import {
  formatDate,
  formatMoney,
  moneyToText,
  parseDecimal,
  parseMoney,
  parseWhole,
  today,
} from "../../format";
import { refresh, useApi, useForm } from "../../hooks";
import type { Account, Instalment, Instrument, Sip } from "../../types";

const instalmentHeadings = [
  { label: "Due" },
  { label: "Fund" },
  { label: "Account" },
  { label: "Amount", numeric: true },
  actionsHeading,
];

const sipHeadings = [
  { label: "Fund" },
  { label: "Amount", numeric: true },
  { label: "Day", numeric: true },
  { label: "Account" },
  { label: "Started" },
  { label: "Ends" },
  actionsHeading,
];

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
    <FormDialog
      title={sip ? "Edit SIP" : "Add SIP"}
      onClose={onClose}
      onSubmit={save}
      onDelete={sip && (() => api.remove(`/sips/${sip.id}`))}
      deleteQuestion="Delete this SIP? Instalments you've recorded stay in your holdings. To stop it but keep it listed, set an end date instead."
    >
      <InstrumentField
        label="Fund"
        hint="Pick one you've used before, or type a new name."
        value={values.name}
        kind="mutual_fund"
        instruments={instruments.data ?? []}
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
      <DateField
        label="Track from"
        hint="Instalments due from this date are listed for you to record. Add older ones as a fund trade."
        value={values.startDate}
        future
        onChange={(startDate) => set("startDate", startDate)}
      />
      <DateField
        label="End date (optional)"
        value={values.endDate}
        required={false}
        future
        onChange={(endDate) => set("endDate", endDate)}
      />
      <AccountField
        label="Paid from"
        value={values.accountId}
        accounts={accounts.data ?? []}
        onChange={(accountId) => set("accountId", accountId)}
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

export function SipsTab() {
  const sips = useApi<Sip[]>("/sips");
  const instalments = useApi<Instalment[]>("/instalments");
  const [editing, setEditing] = useState<Sip | "new">();
  const [recording, setRecording] = useState<Instalment>();
  const [error, setError] = useState("");

  const setSkipped = async (instalment: Instalment, skipped: boolean) => {
    setError("");
    try {
      await api.put(`/instalments/${instalment.id}/skipped`, { skipped });
      refresh();
    } catch (problem) {
      setError(messageOf(problem));
    }
  };

  return (
    <>
      <Section title="Instalments to record">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Loaded from={instalments}>
          {(data) =>
            data.length === 0 ? (
              <Empty>Nothing to record.</Empty>
            ) : (
              <Table headings={instalmentHeadings}>
                {data.map((instalment) => (
                  <tr key={instalment.id}>
                    <td className="nowrap">{formatDate(instalment.dueDate)}</td>
                    <td>
                      {instalment.name} {instalment.skipped && <Tag>Skipped</Tag>}
                    </td>
                    <td>{instalment.accountName}</td>
                    <td className="number">{formatMoney(instalment.amount)}</td>
                    <td className="row-actions">
                      {!instalment.skipped && (
                        <button
                          type="button"
                          className="link"
                          onClick={() => setRecording(instalment)}
                        >
                          Record
                        </button>
                      )}
                      <button
                        type="button"
                        className="link"
                        onClick={() => void setSkipped(instalment, !instalment.skipped)}
                      >
                        {instalment.skipped ? "Undo skip" : "Skip"}
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            )
          }
        </Loaded>
      </Section>
      <Section
        title="SIPs"
        action={
          <button type="button" className="button" onClick={() => setEditing("new")}>
            Add SIP
          </button>
        }
      >
        <Loaded from={sips}>
          {(data) =>
            data.length === 0 ? (
              <Empty>No SIPs yet.</Empty>
            ) : (
              <Table headings={sipHeadings}>
                {data.map((sip) => (
                  <tr key={sip.id}>
                    <td>
                      {sip.name} {sip.endDate && sip.endDate < today() && <Tag>Ended</Tag>}
                    </td>
                    <td className="number">{formatMoney(sip.amount)}</td>
                    <td className="number">{sip.day}</td>
                    <td>{sip.accountName}</td>
                    <td className="nowrap">{formatDate(sip.startDate)}</td>
                    <td className="nowrap">{sip.endDate ? formatDate(sip.endDate) : "–"}</td>
                    <td className="row-actions">
                      <button type="button" className="link" onClick={() => setEditing(sip)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            )
          }
        </Loaded>
      </Section>
      {editing && (
        <SipDialog
          sip={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {recording && (
        <RecordDialog instalment={recording} onClose={() => setRecording(undefined)} />
      )}
    </>
  );
}
