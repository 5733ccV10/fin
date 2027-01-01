import { api } from "../../api";
import { ConfirmDialog, confirmDelete, FormDialog, showDialog } from "../../components/Dialog";
import { Loaded, Note, Tag } from "../../components/Display";
import { AccountField, DateField, NumberField, Segments, TextField } from "../../components/Fields";
import { List, type Column, type RowAction } from "../../components/List";
import {
  formatAmount,
  formatDate,
  formatMoney,
  formatNumber,
  parseDecimal,
  parseWhole,
  today,
} from "../../format";
import { useApi, useForm } from "../../hooks";
import { useCommands } from "../../keyboard";
import type { Account, Ipo } from "../../types";

const statusLabels: Record<Ipo["status"], string> = {
  applied: "Money blocked",
  allotted: "Allotted",
  released: "Not allotted",
};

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
    >
      <TextField
        label="Company"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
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
      <DateField
        label="Applied on"
        value={values.appliedOn}
        onChange={(appliedOn) => set("appliedOn", appliedOn)}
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

function UndoDialog({ ipo, onClose }: { ipo: Ipo; onClose: () => void }) {
  return (
    <ConfirmDialog
      title={`Undo the result for ${ipo.name}`}
      confirmLabel="Undo result"
      done="Result undone."
      onClose={onClose}
      onConfirm={() => api.post(`/ipos/${ipo.id}/reopen`)}
    >
      The application goes back to waiting, with {formatMoney(ipo.amount)} blocked.
      {ipo.status === "allotted" &&
        " The allotted shares are removed from your stocks and their cost goes back to the account."}
    </ConfirmDialog>
  );
}

function allotmentOf(ipo: Ipo): string {
  if (!ipo.allottedQuantity || ipo.allottedAmount === null) return "–";
  return `${formatNumber(ipo.allottedQuantity)} for ${formatAmount(ipo.allottedAmount)}`;
}

const columns: Column<Ipo>[] = [
  { label: "Company", cell: (ipo) => ipo.name },
  { label: "Applied", cell: (ipo) => formatDate(ipo.appliedOn) },
  { label: "Shares", end: true, cell: (ipo) => formatNumber(ipo.quantity) },
  { label: "Price", end: true, cell: (ipo) => formatNumber(ipo.price) },
  { label: "Amount", end: true, cell: (ipo) => formatAmount(ipo.amount) },
  { label: "Account", cell: (ipo) => ipo.accountName },
  { label: "Status", cell: (ipo) => <Tag>{statusLabels[ipo.status]}</Tag> },
  { label: "Allotted", end: true, cell: allotmentOf },
  { label: "Note", cell: (ipo) => <Note text={ipo.note} /> },
];

const isWaiting = (ipo: Ipo) => ipo.status === "applied";

const actions: RowAction<Ipo>[] = [
  {
    key: "Enter",
    label: "Record result",
    when: isWaiting,
    run: (ipo) => showDialog((close) => <ResultDialog ipo={ipo} onClose={close} />),
  },
  {
    key: "e",
    label: "Edit",
    when: isWaiting,
    run: (ipo) => showDialog((close) => <IpoDialog ipo={ipo} onClose={close} />),
  },
  {
    key: "u",
    label: "Undo result",
    when: (ipo) => !isWaiting(ipo),
    run: (ipo) => showDialog((close) => <UndoDialog ipo={ipo} onClose={close} />),
  },
  {
    key: "Delete",
    label: "Delete",
    when: isWaiting,
    run: (ipo) =>
      confirmDelete("Delete application", `Delete the ${ipo.name} application?`, `/ipos/${ipo.id}`),
  },
];

export function IposTab() {
  const ipos = useApi<Ipo[]>("/ipos");
  useCommands("page", [
    {
      key: "a",
      label: "Add application",
      run: () => showDialog((close) => <IpoDialog onClose={close} />),
    },
  ]);

  return (
    <Loaded from={ipos}>
      {(data) => (
        <List
          title="IPO applications"
          columns={columns}
          rows={data}
          rowKey={(ipo) => ipo.id}
          actions={actions}
          empty="No IPO applications yet. Press A to add one."
        />
      )}
    </Loaded>
  );
}
