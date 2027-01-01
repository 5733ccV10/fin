import { api } from "../../api";
import { FormDialog } from "../../components/Dialog";
import {
  AccountField,
  accountIdOf,
  DateField,
  noAccount,
  NumberField,
  Segments,
  SuggestField,
  TextField,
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
import type { Account, Instrument, InstrumentKind, Trade, TradeSide } from "../../types";

function startingAccount(trade?: Trade): string {
  if (!trade) return "";
  return trade.accountId === null ? noAccount : String(trade.accountId);
}

export function TradeDialog({
  kind,
  trade,
  onClose,
}: {
  kind: InstrumentKind;
  trade?: Trade;
  onClose: () => void;
}) {
  const accounts = useApi<Account[]>("/accounts");
  const instruments = useApi<Instrument[]>("/instruments");
  const { values, set } = useForm({
    name: trade?.name ?? "",
    side: trade?.side ?? ("buy" as TradeSide),
    date: trade?.date ?? today(),
    quantity: trade?.quantity ?? "",
    price: trade?.price ?? "",
    charges: trade && trade.charges > 0 ? moneyToText(trade.charges) : "",
    amount: trade ? moneyToText(trade.amount) : "",
    accountId: startingAccount(trade),
    note: trade?.note ?? "",
  });

  const isFund = kind === "mutual_fund";
  const sides: Choice<TradeSide>[] = [
    { value: "buy", label: "Buy" },
    { value: "sell", label: isFund ? "Redeem" : "Sell" },
  ];

  const save = async () => {
    const body = {
      kind,
      name: values.name,
      side: values.side,
      date: values.date,
      quantity: parseDecimal(values.quantity, isFund ? "Units" : "The quantity"),
      price: parseDecimal(values.price, isFund ? "The NAV" : "The price"),
      charges: isFund ? 0 : parseOptionalMoney(values.charges, "Charges"),
      amount: isFund ? parseMoney(values.amount, "The amount") : 0,
      accountId: accountIdOf(values.accountId),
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
        value={values.side}
        choices={sides}
        onChange={(side) => set("side", side)}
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
          label={values.side === "buy" ? "Amount paid (₹)" : "Received (₹)"}
          value={values.amount}
          onChange={(amount) => set("amount", amount)}
        />
      )}
      <NumberField
        label={isFund ? "Units" : "Quantity"}
        value={values.quantity}
        onChange={(quantity) => set("quantity", quantity)}
      />
      <NumberField
        label={isFund ? "NAV (₹)" : "Price per share (₹)"}
        hint={isFund || values.side === "sell" ? undefined : "Use 0 for bonus shares."}
        value={values.price}
        onChange={(price) => set("price", price)}
      />
      {!isFund && (
        <NumberField
          label="Charges (₹)"
          hint="Brokerage and taxes. Leave empty if there were none."
          value={values.charges}
          required={false}
          placeholder="0.00"
          onChange={(charges) => set("charges", charges)}
        />
      )}
      <AccountField
        label={values.side === "buy" ? "Paid from" : "Received in"}
        hint="If the opening balance already accounts for this, choose the last option."
        value={values.accountId}
        accounts={accounts.data ?? []}
        allowNone="Don't change any balance"
        onChange={(accountId) => set("accountId", accountId)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}
