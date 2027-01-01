import { useState } from "react";
import { api } from "../../api";
import { FormDialog } from "../../components/Dialog";
import { actionsHeading, Empty, Gain, Loaded, Section, Table, Tag } from "../../components/Display";
import { DateField, NumberField, TextField } from "../../components/Fields";
import { formatDate, formatMoney, formatNumber, formatPrice, parseDecimal, today } from "../../format";
import { useApi, useForm } from "../../hooks";
import type { Holding, InstrumentKind, Trade } from "../../types";
import { TradeDialog } from "./TradeDialog";

const holdingHeadings = [
  { label: "Name" },
  { label: "Quantity", numeric: true },
  { label: "Cost", numeric: true },
  { label: "Latest price", numeric: true },
  { label: "Value", numeric: true },
  { label: "Profit or loss", numeric: true },
  { label: "From sales", numeric: true },
  actionsHeading,
];

const tradeHeadings = [
  { label: "Date" },
  { label: "Name" },
  { label: "Side" },
  { label: "Quantity", numeric: true },
  { label: "Price", numeric: true },
  { label: "Total", numeric: true },
  { label: "Account" },
  actionsHeading,
];

const groups: { kind: InstrumentKind; title: string; add: string; empty: string }[] = [
  { kind: "stock", title: "Stocks", add: "Add stock trade", empty: "No stocks yet." },
  { kind: "mutual_fund", title: "Mutual funds", add: "Add fund trade", empty: "No mutual funds yet." },
];

type Change = { action: "price" | "rename"; holding: Holding };

function PriceDialog({ holding, onClose }: { holding: Holding; onClose: () => void }) {
  const { values, set } = useForm({ date: today(), price: "" });
  const isFund = holding.kind === "mutual_fund";
  return (
    <FormDialog
      title={`Update ${holding.name}`}
      onClose={onClose}
      onSubmit={() =>
        api.post(`/instruments/${holding.instrumentId}/prices`, {
          date: values.date,
          price: parseDecimal(values.price, isFund ? "The NAV" : "The price"),
        })
      }
    >
      <NumberField
        label={isFund ? "NAV (₹)" : "Price per share (₹)"}
        value={values.price}
        onChange={(price) => set("price", price)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
    </FormDialog>
  );
}

function RenameDialog({ holding, onClose }: { holding: Holding; onClose: () => void }) {
  const { values, set } = useForm({ name: holding.name });
  return (
    <FormDialog
      title={`Rename ${holding.name}`}
      onClose={onClose}
      onSubmit={() => api.put(`/instruments/${holding.instrumentId}`, { name: values.name })}
    >
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
    </FormDialog>
  );
}

function HoldingRow({ holding, onChange }: { holding: Holding; onChange: (change: Change) => void }) {
  const sold = Number(holding.quantity) === 0;
  return (
    <tr>
      <td>
        {holding.name} {sold && <Tag>Sold</Tag>}
      </td>
      <td className="number">{sold ? "–" : formatNumber(holding.quantity)}</td>
      <td className="number">{sold ? "–" : formatMoney(holding.cost)}</td>
      <td className="number">
        {!sold && holding.price ? formatPrice(holding.price) : "–"}
        {!sold && holding.priceDate && <span className="sub">{formatDate(holding.priceDate)}</span>}
      </td>
      <td className="number">{sold ? "–" : formatMoney(holding.value)}</td>
      <td className="number">{sold ? "–" : <Gain paise={holding.unrealised} />}</td>
      <td className="number">{holding.realised === 0 ? "–" : <Gain paise={holding.realised} />}</td>
      <td className="row-actions">
        {!sold && (
          <button
            type="button"
            className="link"
            onClick={() => onChange({ action: "price", holding })}
          >
            Update price
          </button>
        )}
        <button
          type="button"
          className="link"
          onClick={() => onChange({ action: "rename", holding })}
        >
          Rename
        </button>
      </td>
    </tr>
  );
}

export function HoldingsTab() {
  const holdings = useApi<Holding[]>("/holdings");
  const trades = useApi<Trade[]>("/trades");
  const [change, setChange] = useState<Change>();
  const [trading, setTrading] = useState<{ kind: InstrumentKind; trade?: Trade }>();

  return (
    <>
      <Loaded from={holdings}>
        {(data) =>
          groups.map((group) => {
            const owned = data
              .filter((holding) => holding.kind === group.kind)
              .sort((a, b) => b.value - a.value);
            return (
              <Section
                key={group.kind}
                title={group.title}
                action={
                  <button
                    type="button"
                    className="button"
                    onClick={() => setTrading({ kind: group.kind })}
                  >
                    {group.add}
                  </button>
                }
              >
                {owned.length === 0 ? (
                  <Empty>{group.empty}</Empty>
                ) : (
                  <Table headings={holdingHeadings}>
                    {owned.map((holding) => (
                      <HoldingRow key={holding.instrumentId} holding={holding} onChange={setChange} />
                    ))}
                  </Table>
                )}
              </Section>
            );
          })
        }
      </Loaded>
      <Section title="Trades">
        <Loaded from={trades}>
          {(data) =>
            data.length === 0 ? (
              <Empty>Trades you add, SIP instalments and IPO allotments show up here.</Empty>
            ) : (
              <Table headings={tradeHeadings}>
                {data.map((trade) => (
                  <tr key={trade.id}>
                    <td className="nowrap">{formatDate(trade.date)}</td>
                    <td>
                      {trade.name}
                      {trade.note && <span className="sub">{trade.note}</span>}
                    </td>
                    <td>{trade.side === "buy" ? "Buy" : "Sell"}</td>
                    <td className="number">{formatNumber(trade.quantity)}</td>
                    <td className="number">{formatPrice(trade.price)}</td>
                    <td className="number">{formatMoney(trade.amount)}</td>
                    <td>{trade.accountName ?? "–"}</td>
                    <td className="row-actions">
                      {trade.fromIpo ? (
                        <a href="#/investments/ipos">View IPO</a>
                      ) : (
                        <button
                          type="button"
                          className="link"
                          onClick={() => setTrading({ kind: trade.kind, trade })}
                        >
                          Edit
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
      {trading && <TradeDialog {...trading} onClose={() => setTrading(undefined)} />}
      {change?.action === "price" && (
        <PriceDialog holding={change.holding} onClose={() => setChange(undefined)} />
      )}
      {change?.action === "rename" && (
        <RenameDialog holding={change.holding} onClose={() => setChange(undefined)} />
      )}
    </>
  );
}
