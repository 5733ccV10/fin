import { useState } from "react";
import { api } from "../../api";
import { FormDialog } from "../../components/Dialog";
import { actionsHeading, Empty, Loaded, Section, Table, Tag } from "../../components/Display";
import { AccountField, DateField, NumberField, Segments, TextField } from "../../components/Fields";
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPrice,
  parseDecimal,
  parseWhole,
  today,
} from "../../format";
import { useApi, useForm } from "../../hooks";
import type { Account, Ipo } from "../../types";

const headings = [
  { label: "Company" },
  { label: "Applied" },
  { label: "Shares", numeric: true },
  { label: "Price", numeric: true },
  { label: "Amount", numeric: true },
  { label: "Account" },
  { label: "Status" },
  actionsHeading,
];

const statusLabels: Record<Ipo["status"], string> = {
  applied: "Money blocked",
  allotted: "Allotted",
  released: "Not allotted",
};

type Action = { type: "edit"; ipo?: Ipo } | { type: "result" | "undo"; ipo: Ipo };

function IpoDialog({ ipo, onClose }: { ipo?: Ipo; onClose: () => void }) {
  const accounts = useApi<Account[]>("/accounts");
  const { values, set } = useForm({
    name: ipo?.name ?? "",
    appliedOn: ipo?.appliedOn ?? today(),
    quantity: ipo ? String(ipo.quantity) : "",
    price: ipo?.price ?? "",
    accountId: ipo ? String(ipo.accountId) : "",
    note: ipo?.note ?? "",
  });

  const save = async () => {
    const body = {
      name: values.name,
      appliedOn: values.appliedOn,
      quantity: parseWhole(values.quantity, "The number of shares"),
      price: parseDecimal(values.price, "The price"),
      accountId: Number(values.accountId),
      note: values.note,
    };
    await (ipo ? api.put(`/ipos/${ipo.id}`, body) : api.post("/ipos", body));
  };

  return (
    <FormDialog
      title={ipo ? "Edit IPO application" : "Add IPO application"}
      onClose={onClose}
      onSubmit={save}
      onDelete={ipo && (() => api.remove(`/ipos/${ipo.id}`))}
      deleteQuestion="Delete this application?"
    >
      <TextField
        label="Company"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
      <DateField
        label="Applied on"
        value={values.appliedOn}
        onChange={(appliedOn) => set("appliedOn", appliedOn)}
      />
      <NumberField
        label="Shares applied for"
        hint="Lots multiplied by the lot size."
        value={values.quantity}
        onChange={(quantity) => set("quantity", quantity)}
      />
      <NumberField
        label="Price per share (₹)"
        hint="Use the top of the price band if you applied at cut-off."
        value={values.price}
        onChange={(price) => set("price", price)}
      />
      <AccountField
        label="Blocked in"
        hint="The money stays in this account's balance until shares are allotted."
        value={values.accountId}
        accounts={accounts.data ?? []}
        onChange={(accountId) => set("accountId", accountId)}
      />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}

function ResultDialog({ ipo, onClose }: { ipo: Ipo; onClose: () => void }) {
  const { values, set } = useForm({
    result: "allotted" as "allotted" | "released",
    date: today(),
    quantity: String(ipo.quantity),
    price: ipo.price,
  });
  const allotted = values.result === "allotted";

  const save = async () => {
    if (!allotted) {
      await api.post(`/ipos/${ipo.id}/release`, { date: values.date });
      return;
    }
    await api.post(`/ipos/${ipo.id}/allot`, {
      date: values.date,
      quantity: parseWhole(values.quantity, "The number of shares"),
      price: parseDecimal(values.price, "The issue price"),
    });
  };

  return (
    <FormDialog title={`Result for ${ipo.name}`} onClose={onClose} onSubmit={save}>
      <Segments
        label="Result"
        value={values.result}
        choices={[
          { value: "allotted", label: "Allotted" },
          { value: "released", label: "Not allotted" },
        ]}
        onChange={(result) => set("result", result)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      {allotted ? (
        <>
          <NumberField
            label="Shares allotted"
            value={values.quantity}
            onChange={(quantity) => set("quantity", quantity)}
          />
          <NumberField
            label="Issue price (₹)"
            value={values.price}
            onChange={(price) => set("price", price)}
          />
          <p className="hint">
            The cost is taken from {ipo.accountName}, the rest is released, and the shares are added
            to your stocks.
          </p>
        </>
      ) : (
        <p className="hint">
          {formatMoney(ipo.amount)} in {ipo.accountName} is released.
        </p>
      )}
    </FormDialog>
  );
}

export function IposTab() {
  const ipos = useApi<Ipo[]>("/ipos");
  const [action, setAction] = useState<Action>();
  const close = () => setAction(undefined);

  return (
    <>
      <Section
        title="IPO applications"
        action={
          <button type="button" className="button" onClick={() => setAction({ type: "edit" })}>
            Add application
          </button>
        }
      >
        <Loaded from={ipos}>
          {(data) =>
            data.length === 0 ? (
              <Empty>No IPO applications yet.</Empty>
            ) : (
              <Table headings={headings}>
                {data.map((ipo) => (
                  <tr key={ipo.id}>
                    <td>
                      {ipo.name}
                      {ipo.note && <span className="sub">{ipo.note}</span>}
                    </td>
                    <td className="nowrap">{formatDate(ipo.appliedOn)}</td>
                    <td className="number">{formatNumber(ipo.quantity)}</td>
                    <td className="number">{formatPrice(ipo.price)}</td>
                    <td className="number">{formatMoney(ipo.amount)}</td>
                    <td>{ipo.accountName}</td>
                    <td>
                      <Tag>{statusLabels[ipo.status]}</Tag>
                      {ipo.allottedQuantity && ipo.allottedAmount !== null && (
                        <span className="sub">
                          {formatNumber(ipo.allottedQuantity)} for {formatMoney(ipo.allottedAmount)}
                        </span>
                      )}
                    </td>
                    <td className="row-actions">
                      {ipo.status === "applied" ? (
                        <>
                          <button
                            type="button"
                            className="link"
                            onClick={() => setAction({ type: "result", ipo })}
                          >
                            Record result
                          </button>
                          <button
                            type="button"
                            className="link"
                            onClick={() => setAction({ type: "edit", ipo })}
                          >
                            Edit
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="link"
                          onClick={() => setAction({ type: "undo", ipo })}
                        >
                          Undo result
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            )
          }
        </Loaded>
      </Section>
      {action?.type === "edit" && <IpoDialog ipo={action.ipo} onClose={close} />}
      {action?.type === "result" && <ResultDialog ipo={action.ipo} onClose={close} />}
      {action?.type === "undo" && (
        <FormDialog
          title={`Undo the result for ${action.ipo.name}?`}
          submitLabel="Undo result"
          onClose={close}
          onSubmit={() => api.post(`/ipos/${action.ipo.id}/reopen`)}
        >
          <p>
            The application goes back to waiting, with {formatMoney(action.ipo.amount)} blocked.
            {action.ipo.status === "allotted" &&
              " The allotted shares are removed from your stocks and their cost goes back to the account."}
          </p>
        </FormDialog>
      )}
    </>
  );
}
