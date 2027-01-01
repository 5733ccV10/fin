import { api } from "../../api";
import { ConfirmDialog, confirmDelete, FormDialog, showDialog } from "../../components/Dialog";
import { Gain, Loaded, Note, Tag } from "../../components/Display";
import {
  DateField,
  noAccount,
  NumberField,
  readSource,
  Segments,
  SourceField,
  sourceOf,
  TextField,
  walletsOf,
} from "../../components/Fields";
import { List, type Column, type RowAction } from "../../components/List";
import {
  formatAmount,
  formatDate,
  formatNumber,
  moneyToText,
  parseDecimal,
  parseOptionalMoney,
  parseWhole,
  today,
} from "../../format";
import { useApi, useForm } from "../../hooks";
import { useCommands } from "../../keyboard";
import type { Account, OptionPosition, Wallet } from "../../types";

function titleOf(option: OptionPosition): string {
  return `${option.underlying} ${formatNumber(option.strike)} ${option.optionType}`;
}

function OptionDialog({ option, onClose }: { option?: OptionPosition; onClose: () => void }) {
  const accounts = useApi<Account[]>("/accounts");
  const wallets = useApi<Wallet[]>("/wallets");
  const { values, set } = useForm({
    underlying: option?.underlying ?? "",
    optionType: option?.optionType ?? ("call" as OptionPosition["optionType"]),
    side: option?.side ?? ("bought" as OptionPosition["side"]),
    strike: option?.strike ?? "",
    expiry: option?.expiry ?? "",
    lotSize: option ? String(option.lotSize) : "",
    lots: option ? String(option.lots) : "1",
    openedOn: option?.openedOn ?? today(),
    openPremium: option?.openPremium ?? "",
    openCharges: option && option.openCharges > 0 ? moneyToText(option.openCharges) : "",
    source: option ? sourceOf(option) || noAccount : "",
    note: option?.note ?? "",
  });

  const save = async () => {
    const { accountId, walletId } = readSource(values.source);
    const body = {
      underlying: values.underlying,
      optionType: values.optionType,
      side: values.side,
      strike: parseDecimal(values.strike, "The strike price"),
      expiry: values.expiry,
      lotSize: parseWhole(values.lotSize, "The lot size"),
      lots: parseWhole(values.lots, "The number of lots"),
      openedOn: values.openedOn,
      openPremium: parseDecimal(values.openPremium, "The premium"),
      openCharges: parseOptionalMoney(values.openCharges, "Charges"),
      accountId,
      walletId,
      note: values.note,
    };
    await (option ? api.put(`/options/${option.id}`, body) : api.post("/options", body));
  };

  return (
    <FormDialog
      title={option ? "Edit option position" : "Add option position"}
      onClose={onClose}
      onSubmit={save}
    >
      <Segments
        label="Side"
        value={values.side}
        choices={[
          { value: "bought", label: "Bought" },
          { value: "written", label: "Sold (written)" },
        ]}
        onChange={(side) => set("side", side)}
      />
      <Segments
        label="Option type"
        firstTab={3}
        value={values.optionType}
        choices={[
          { value: "call", label: "Call" },
          { value: "put", label: "Put" },
        ]}
        onChange={(optionType) => set("optionType", optionType)}
      />
      <TextField
        label="Stock or index"
        value={values.underlying}
        required
        onChange={(underlying) => set("underlying", underlying)}
      />
      <NumberField
        label="Strike price (₹)"
        value={values.strike}
        onChange={(strike) => set("strike", strike)}
      />
      <DateField
        label="Expiry"
        value={values.expiry}
        future
        onChange={(expiry) => set("expiry", expiry)}
      />
      <NumberField
        label="Lot size"
        value={values.lotSize}
        onChange={(lotSize) => set("lotSize", lotSize)}
      />
      <NumberField label="Lots" value={values.lots} onChange={(lots) => set("lots", lots)} />
      <NumberField
        label="Premium per share (₹)"
        value={values.openPremium}
        onChange={(openPremium) => set("openPremium", openPremium)}
      />
      <NumberField
        label="Charges (₹)"
        hint="Brokerage and taxes. Leave empty if there were none."
        value={values.openCharges}
        required={false}
        placeholder="0.00"
        onChange={(openCharges) => set("openCharges", openCharges)}
      />
      <SourceField
        label="Account"
        hint="If the opening balance already accounts for this, choose the last option."
        value={values.source}
        accounts={accounts.data}
        wallets={walletsOf("broker", wallets.data)}
        allowNone="Don't change any balance"
        onChange={(source) => set("source", source)}
      />
      <DateField
        label="Opened on"
        value={values.openedOn}
        onChange={(openedOn) => set("openedOn", openedOn)}
      />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}

function PriceDialog({ option, onClose }: { option: OptionPosition; onClose: () => void }) {
  const { values, set } = useForm({ date: today(), price: "" });
  return (
    <FormDialog
      title={`Update ${titleOf(option)}`}
      onClose={onClose}
      onSubmit={() =>
        api.post(`/options/${option.id}/prices`, {
          date: values.date,
          price: parseDecimal(values.price, "The premium"),
        })
      }
    >
      <NumberField
        label="Premium per share (₹)"
        value={values.price}
        onChange={(price) => set("price", price)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
    </FormDialog>
  );
}

function CloseDialog({ option, onClose }: { option: OptionPosition; onClose: () => void }) {
  const expired = option.expiry <= today();
  const { values, set } = useForm({
    outcome: (expired ? "expired" : "squared_off") as "expired" | "squared_off",
    date: expired ? option.expiry : today(),
    premium: "",
    charges: "",
  });
  const atExpiry = values.outcome === "expired";

  return (
    <FormDialog
      title={`Close ${titleOf(option)}`}
      submitLabel="Close position"
      done="Position closed."
      onClose={onClose}
      onSubmit={() =>
        api.post(`/options/${option.id}/close`, {
          outcome: values.outcome,
          date: values.date,
          premium: parseDecimal(values.premium, atExpiry ? "The settlement value" : "The premium"),
          charges: parseOptionalMoney(values.charges, "Charges"),
        })
      }
    >
      <Segments
        label="How it ended"
        value={values.outcome}
        choices={[
          { value: "squared_off", label: "Squared off" },
          { value: "expired", label: "Expired" },
        ]}
        onChange={(outcome) => set("outcome", outcome)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <NumberField
        label={atExpiry ? "Settled at, per share (₹)" : "Premium per share (₹)"}
        hint={atExpiry ? "Use 0 if it expired worthless." : undefined}
        value={values.premium}
        onChange={(premium) => set("premium", premium)}
      />
      <NumberField
        label="Charges (₹)"
        hint="Brokerage and taxes. Leave empty if there were none."
        value={values.charges}
        required={false}
        placeholder="0.00"
        onChange={(charges) => set("charges", charges)}
      />
    </FormDialog>
  );
}

function ReopenDialog({ option, onClose }: { option: OptionPosition; onClose: () => void }) {
  return (
    <ConfirmDialog
      title={`Reopen ${titleOf(option)}`}
      confirmLabel="Reopen"
      done="Position reopened."
      onClose={onClose}
      onConfirm={() => api.post(`/options/${option.id}/reopen`)}
    >
      The closing details are removed and the account balance changes back.
    </ConfirmDialog>
  );
}

const position: Column<OptionPosition>[] = [
  { label: "Position", cell: titleOf },
  { label: "Side", cell: (option) => (option.side === "bought" ? "Bought" : "Sold") },
];

const quantity: Column<OptionPosition>[] = [
  { label: "Lots", end: true, cell: (option) => `${option.lots} × ${option.lotSize}` },
  { label: "Opened at", end: true, cell: (option) => formatNumber(option.openPremium) },
];

const note: Column<OptionPosition> = {
  label: "Note",
  cell: (option) => <Note text={option.note} />,
};

const openColumns: Column<OptionPosition>[] = [
  ...position,
  {
    label: "Expiry",
    cell: (option) => (
      <>
        {formatDate(option.expiry)} {option.expiry <= today() && <Tag>Expired</Tag>}
      </>
    ),
  },
  ...quantity,
  {
    label: "Latest premium",
    end: true,
    cell: (option) => (option.price ? formatNumber(option.price) : "–"),
  },
  { label: "As of", cell: (option) => (option.priceDate ? formatDate(option.priceDate) : "–") },
  { label: "Value", end: true, cell: (option) => formatAmount(option.value) },
  { label: "Profit or loss", end: true, cell: (option) => <Gain paise={option.profit} /> },
  note,
];

const closedColumns: Column<OptionPosition>[] = [
  ...position,
  { label: "Closed", cell: (option) => (option.closedOn ? formatDate(option.closedOn) : "–") },
  { label: "How", cell: (option) => (option.outcome === "expired" ? "Expired" : "Squared off") },
  ...quantity,
  {
    label: "Closed at",
    end: true,
    cell: (option) => (option.closePremium ? formatNumber(option.closePremium) : "–"),
  },
  { label: "Result", end: true, cell: (option) => <Gain paise={option.profit} /> },
  note,
];

const edit: RowAction<OptionPosition> = {
  key: "Enter",
  label: "Edit",
  run: (option) => showDialog((close) => <OptionDialog option={option} onClose={close} />),
};

const remove: RowAction<OptionPosition> = {
  key: "Delete",
  label: "Delete",
  run: (option) =>
    confirmDelete(
      "Delete position",
      `Delete ${titleOf(option)}? The account balance will change.`,
      `/options/${option.id}`,
    ),
};

const openActions: RowAction<OptionPosition>[] = [
  edit,
  {
    key: "u",
    label: "Update premium",
    run: (option) => showDialog((close) => <PriceDialog option={option} onClose={close} />),
  },
  {
    key: "c",
    label: "Close position",
    run: (option) => showDialog((close) => <CloseDialog option={option} onClose={close} />),
  },
  remove,
];

const closedActions: RowAction<OptionPosition>[] = [
  edit,
  {
    key: "r",
    label: "Reopen",
    run: (option) => showDialog((close) => <ReopenDialog option={option} onClose={close} />),
  },
  remove,
];

export function OptionsTab() {
  const options = useApi<OptionPosition[]>("/options");
  useCommands("page", [
    {
      key: "a",
      label: "Add position",
      run: () => showDialog((close) => <OptionDialog onClose={close} />),
    },
  ]);

  return (
    <Loaded from={options}>
      {(data) => (
        <>
          <List
            title="Open positions"
            columns={openColumns}
            rows={data.filter((option) => option.closedOn === null)}
            rowKey={(option) => option.id}
            actions={openActions}
            empty="No open positions. Press A to add one."
          />
          <List
            title="Closed positions"
            columns={closedColumns}
            rows={data.filter((option) => option.closedOn !== null)}
            rowKey={(option) => option.id}
            actions={closedActions}
            empty="No closed positions."
          />
        </>
      )}
    </Loaded>
  );
}
