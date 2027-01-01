import { api } from "../../api";
import { FormDialog } from "../../components/Dialog";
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
} from "../../components/Fields";
import {
  moneyToText,
  parseDecimal,
  parseMoney,
  parseOptionalMoney,
  today,
} from "../../format";
import { useApi, useForm } from "../../hooks";
import type { Account, Instrument, InstrumentKind, Trade, TradeSide, Wallet } from "../../types";

type Entry = TradeSide | "held";

function entryOf(trade?: Trade): Entry {
  if (!trade) return "buy";
  return trade.opening ? "held" : trade.side;
}

function amountLabel(entry: Entry): string {
  if (entry === "held") return "Amount invested (₹)";
  return entry === "buy" ? "Amount paid (₹)" : "Received (₹)";
}

export function TradeDialog({
  kind,
  trade,
  broker,
  onClose,
}: {
  kind: InstrumentKind;
  trade?: Trade;
  broker?: number;
  onClose: () => void;
}) {
  const accounts = useApi<Account[]>("/accounts");
  const wallets = useApi<Wallet[]>("/wallets");
  const instruments = useApi<Instrument[]>("/instruments");
  const { values, set } = useForm({
    name: trade?.name ?? "",
    entry: entryOf(trade),
    date: trade?.date ?? today(),
    quantity: trade?.quantity ?? "",
    price: trade?.price ?? "",
    charges: trade && trade.charges > 0 ? moneyToText(trade.charges) : "",
    amount: trade ? moneyToText(trade.amount) : "",
    source: trade ? sourceOf(trade) || noAccount : sourceOf({ walletId: broker }),
    note: trade?.note ?? "",
  });

  const isFund = kind === "mutual_fund";
  const held = values.entry === "held";
  const entries: Choice<Entry>[] = [
    { value: "buy", label: "Buy" },
    { value: "sell", label: isFund ? "Redeem" : "Sell" },
    { value: "held", label: "Already own" },
  ];

  const save = async () => {
    const { accountId, walletId } = readSource(held ? noAccount : values.source);
    const body = {
      kind,
      name: values.name,
      opening: held,
      side: held ? "buy" : values.entry,
      date: values.date,
      quantity: parseDecimal(values.quantity, isFund ? "Units" : "The quantity"),
      price: held && isFund ? "0" : parseDecimal(values.price, isFund ? "The NAV" : "The price"),
      charges: held || isFund ? 0 : parseOptionalMoney(values.charges, "Charges"),
      amount: isFund ? parseMoney(values.amount, "The amount") : 0,
      accountId,
      walletId,
      note: values.note,
    };
    await (trade ? api.put(`/trades/${trade.id}`, body) : api.post("/trades", body));
  };

  return (
    <FormDialog
      title={`${trade ? "Edit" : "Add"} ${isFund ? "mutual fund" : "stock"} trade`}
      onClose={onClose}
      onSubmit={save}
    >
      <Segments
        label="Side"
        value={values.entry}
        choices={entries}
        onChange={(entry) => set("entry", entry)}
      />
      {trade ? (
        <p className="hint">{trade.name}</p>
      ) : (
        <SuggestField
          label={isFund ? "Fund" : "Stock"}
          hint="Pick one you've used before, or type a new name."
          value={values.name}
          suggestions={(instruments.data ?? [])
            .filter((instrument) => instrument.kind === kind)
            .map((instrument) => instrument.name)}
          onChange={(name) => set("name", name)}
        />
      )}
      {isFund && (
        <NumberField
          label={amountLabel(values.entry)}
          value={values.amount}
          onChange={(amount) => set("amount", amount)}
        />
      )}
      <NumberField
        label={isFund ? "Units" : "Quantity"}
        value={values.quantity}
        onChange={(quantity) => set("quantity", quantity)}
      />
      {!(isFund && held) && (
        <NumberField
          label={isFund ? "NAV (₹)" : held ? "Average price (₹)" : "Price per share (₹)"}
          hint={isFund || values.entry !== "buy" ? undefined : "Use 0 for bonus shares."}
          value={values.price}
          onChange={(price) => set("price", price)}
        />
      )}
      {!isFund && !held && (
        <NumberField
          label="Charges (₹)"
          hint="Brokerage and taxes. Leave empty if there were none."
          value={values.charges}
          required={false}
          placeholder="0.00"
          onChange={(charges) => set("charges", charges)}
        />
      )}
      {!held && (
        <SourceField
          label={values.entry === "buy" ? "Paid from" : "Received in"}
          hint="If the opening balance already accounts for this, choose the last option."
          value={values.source}
          accounts={accounts.data}
          wallets={walletsOf("broker", wallets.data)}
          allowNone="Don't change any balance"
          onChange={(source) => set("source", source)}
        />
      )}
      <DateField
        label={held ? "Owned since" : "Date"}
        hint={held ? "Trends count it from this day. No balance changes." : undefined}
        value={values.date}
        onChange={(date) => set("date", date)}
      />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}
