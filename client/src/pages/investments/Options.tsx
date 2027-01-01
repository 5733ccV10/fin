import { useState } from "react";
import { api } from "../../api";
import { FormDialog } from "../../components/Dialog";
import { actionsHeading, Empty, Gain, Loaded, Section, Table, Tag } from "../../components/Display";
import {
  AccountField,
  accountIdOf,
  DateField,
  noAccount,
  NumberField,
  Segments,
  TextField,
} from "../../components/Fields";
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPrice,
  moneyToText,
  parseDecimal,
  parseOptionalMoney,
  parseWhole,
  today,
} from "../../format";
import { useApi, useForm } from "../../hooks";
import type { Account, OptionPosition } from "../../types";

const openHeadings = [
  { label: "Position" },
  { label: "Expiry" },
  { label: "Quantity", numeric: true },
  { label: "Opened at", numeric: true },
  { label: "Latest premium", numeric: true },
  { label: "Value", numeric: true },
  { label: "Profit or loss", numeric: true },
  actionsHeading,
];

const closedHeadings = [
  { label: "Position" },
  { label: "Closed" },
  { label: "Quantity", numeric: true },
  { label: "Opened at", numeric: true },
  { label: "Closed at", numeric: true },
  { label: "Result", numeric: true },
  actionsHeading,
];

type Action =
  | { type: "edit"; option?: OptionPosition }
  | { type: "price" | "close" | "reopen"; option: OptionPosition };

function titleOf(option: OptionPosition): string {
  return `${option.underlying} ${formatNumber(option.strike)} ${option.optionType === "call" ? "call" : "put"}`;
}

function sideOf(option: OptionPosition): string {
  return option.side === "bought" ? "Bought" : "Sold";
}

function startingAccount(option?: OptionPosition): string {
  if (!option) return "";
  return option.accountId === null ? noAccount : String(option.accountId);
}

function OptionDialog({ option, onClose }: { option?: OptionPosition; onClose: () => void }) {
  const accounts = useApi<Account[]>("/accounts");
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
    accountId: startingAccount(option),
    note: option?.note ?? "",
  });

  const save = async () => {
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
      accountId: accountIdOf(values.accountId),
      note: values.note,
    };
    await (option ? api.put(`/options/${option.id}`, body) : api.post("/options", body));
  };

  return (
    <FormDialog
      title={option ? "Edit option position" : "Add option position"}
      onClose={onClose}
      onSubmit={save}
      onDelete={option && (() => api.remove(`/options/${option.id}`))}
      deleteQuestion="Delete this position? The account balance will change."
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
      <DateField
        label="Opened on"
        value={values.openedOn}
        onChange={(openedOn) => set("openedOn", openedOn)}
      />
      <NumberField
        label="Premium per share (₹)"
        value={values.openPremium}
        onChange={(openPremium) => set("openPremium", openPremium)}
      />
      <NumberField
        label="Brokerage, taxes and charges (₹)"
        value={values.openCharges}
        required={false}
        placeholder="0.00"
        onChange={(openCharges) => set("openCharges", openCharges)}
      />
      <AccountField
        hint="If the account's opening balance already accounts for this, choose the last option."
        value={values.accountId}
        accounts={accounts.data ?? []}
        allowNone="Don't change any balance"
        onChange={(accountId) => set("accountId", accountId)}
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
        label={atExpiry ? "Settlement value per share (₹)" : "Premium per share (₹)"}
        hint={atExpiry ? "Use 0 if it expired worthless." : undefined}
        value={values.premium}
        onChange={(premium) => set("premium", premium)}
      />
      <NumberField
        label="Brokerage, taxes and charges (₹)"
        value={values.charges}
        required={false}
        placeholder="0.00"
        onChange={(charges) => set("charges", charges)}
      />
    </FormDialog>
  );
}

function PositionCell({ option }: { option: OptionPosition }) {
  return (
    <td>
      {titleOf(option)}
      <span className="sub">
        {sideOf(option)}
        {option.note && `, ${option.note}`}
      </span>
    </td>
  );
}

export function OptionsTab() {
  const options = useApi<OptionPosition[]>("/options");
  const [action, setAction] = useState<Action>();
  const close = () => setAction(undefined);

  const button = (label: string, next: Action) => (
    <button type="button" className="link" onClick={() => setAction(next)}>
      {label}
    </button>
  );

  return (
    <>
      <Loaded from={options}>
        {(data) => {
          const open = data.filter((option) => option.closedOn === null);
          const closed = data.filter((option) => option.closedOn !== null);
          return (
            <>
              <Section
                title="Open positions"
                action={
                  <button type="button" className="button" onClick={() => setAction({ type: "edit" })}>
                    Add position
                  </button>
                }
              >
                {open.length === 0 ? (
                  <Empty>No open positions.</Empty>
                ) : (
                  <Table headings={openHeadings}>
                    {open.map((option) => (
                      <tr key={option.id}>
                        <PositionCell option={option} />
                        <td className="nowrap">
                          {formatDate(option.expiry)} {option.expiry <= today() && <Tag>Expired</Tag>}
                        </td>
                        <td className="number">
                          {formatNumber(option.quantity)}
                          <span className="sub">
                            {option.lots} × {option.lotSize}
                          </span>
                        </td>
                        <td className="number">{formatPrice(option.openPremium)}</td>
                        <td className="number">
                          {option.price ? formatPrice(option.price) : "–"}
                          {option.priceDate && (
                            <span className="sub">{formatDate(option.priceDate)}</span>
                          )}
                        </td>
                        <td className="number">{formatMoney(option.value)}</td>
                        <td className="number">
                          <Gain paise={option.profit} />
                        </td>
                        <td className="row-actions">
                          {button("Update premium", { type: "price", option })}
                          {button("Close", { type: "close", option })}
                          {button("Edit", { type: "edit", option })}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Section>
              {closed.length > 0 && (
                <Section title="Closed positions">
                  <Table headings={closedHeadings}>
                    {closed.map((option) => (
                      <tr key={option.id}>
                        <PositionCell option={option} />
                        <td className="nowrap">
                          {option.closedOn && formatDate(option.closedOn)}
                          <span className="sub">
                            {option.outcome === "expired" ? "Expired" : "Squared off"}
                          </span>
                        </td>
                        <td className="number">{formatNumber(option.quantity)}</td>
                        <td className="number">{formatPrice(option.openPremium)}</td>
                        <td className="number">
                          {option.closePremium ? formatPrice(option.closePremium) : "–"}
                        </td>
                        <td className="number">
                          <Gain paise={option.profit} />
                        </td>
                        <td className="row-actions">
                          {button("Reopen", { type: "reopen", option })}
                          {button("Edit", { type: "edit", option })}
                        </td>
                      </tr>
                    ))}
                  </Table>
                </Section>
              )}
            </>
          );
        }}
      </Loaded>
      {action?.type === "edit" && <OptionDialog option={action.option} onClose={close} />}
      {action?.type === "price" && <PriceDialog option={action.option} onClose={close} />}
      {action?.type === "close" && <CloseDialog option={action.option} onClose={close} />}
      {action?.type === "reopen" && (
        <FormDialog
          title={`Reopen ${titleOf(action.option)}?`}
          submitLabel="Reopen"
          onClose={close}
          onSubmit={() => api.post(`/options/${action.option.id}/reopen`)}
        >
          <p>The closing details are removed and the account balance changes back.</p>
        </FormDialog>
      )}
    </>
  );
}
