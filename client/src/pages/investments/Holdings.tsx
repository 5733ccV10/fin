import { api } from "../../api";
import { confirmDelete, FormDialog, showDialog } from "../../components/Dialog";
import { Gain, Loaded, Note, Tag } from "../../components/Display";
import { DateField, NumberField, TextField } from "../../components/Fields";
import { List, type Column, type RowAction } from "../../components/List";
import {
  formatAmount,
  formatDate,
  formatMoment,
  formatNumber,
  parseDecimal,
  today,
} from "../../format";
import { navigate, useApi, useForm } from "../../hooks";
import { useCommands } from "../../keyboard";
import type { Holding, InstrumentKind, PriceSource, Trade } from "../../types";
import { ListingField, readListing } from "./InstrumentFields";
import { TradeDialog } from "./TradeDialog";

const groups: { kind: InstrumentKind; title: string; empty: string }[] = [
  { kind: "stock", title: "Stocks", empty: "No stocks yet. Press A to add a trade." },
  { kind: "mutual_fund", title: "Mutual funds", empty: "No funds yet. Press F to add a trade." },
];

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
      onSubmit={() => api.put(`/instruments/${holding.instrumentId}`, values)}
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

function MatchDialog({ holding, onClose }: { holding: Holding; onClose: () => void }) {
  const { values, set } = useForm({ text: holding.name, code: holding.code ?? "" });
  return (
    <FormDialog
      title={`Daily price for ${holding.name}`}
      onClose={onClose}
      onSubmit={() =>
        api.put(`/instruments/${holding.instrumentId}/listing`, { code: readListing(values.code) })
      }
    >
      <p className="hint">
        {holding.code
          ? `Now using ${holding.listingName ?? holding.code}.`
          : "Not matched, so its price only changes when you type it."}
      </p>
      <TextField
        label="Search"
        hint={
          holding.kind === "stock"
            ? "Part of the company's name, or its NSE symbol."
            : "A few words of the fund's name. Check the plan and option match yours."
        }
        value={values.text}
        required
        onChange={(text) => {
          set("text", text);
          set("code", "");
        }}
      />
      <ListingField
        kind={holding.kind}
        text={values.text}
        value={values.code}
        onChange={(code) => set("code", code)}
      />
    </FormDialog>
  );
}

function sourceNote(source?: PriceSource): string | undefined {
  if (!source) return undefined;
  const last = source.downloadedAt
    ? `Daily prices last checked ${formatMoment(source.downloadedAt)}.`
    : "Daily prices haven't been downloaded yet.";
  if (!source.problem) return last;
  return `${last} The latest try failed: ${source.problem}. It tries again every hour.`;
}

function isSold(holding: Holding): boolean {
  return Number(holding.quantity) === 0;
}

const holdingColumns: Column<Holding>[] = [
  {
    label: "Name",
    cell: (holding) => (
      <>
        {holding.name} {isSold(holding) && <Tag>Sold</Tag>}
        {!isSold(holding) && !holding.code && <Tag>No daily price</Tag>}
      </>
    ),
  },
  {
    label: "Quantity",
    end: true,
    cell: (holding) => (isSold(holding) ? "–" : formatNumber(holding.quantity)),
  },
  {
    label: "Cost",
    end: true,
    cell: (holding) => (isSold(holding) ? "–" : formatAmount(holding.cost)),
  },
  {
    label: "Price",
    end: true,
    cell: (holding) => (!isSold(holding) && holding.price ? formatNumber(holding.price) : "–"),
  },
  {
    label: "As of",
    cell: (holding) =>
      !isSold(holding) && holding.priceDate ? formatDate(holding.priceDate) : "–",
  },
  {
    label: "Value",
    end: true,
    cell: (holding) => (isSold(holding) ? "–" : formatAmount(holding.value)),
  },
  {
    label: "Profit or loss",
    end: true,
    cell: (holding) => (isSold(holding) ? "–" : <Gain paise={holding.unrealised} />),
  },
  {
    label: "From sales",
    end: true,
    cell: (holding) => (holding.realised === 0 ? "–" : <Gain paise={holding.realised} />),
  },
];

const holdingActions: RowAction<Holding>[] = [
  {
    key: "Enter",
    label: "Update price",
    when: (holding) => !isSold(holding),
    run: (holding) => showDialog((close) => <PriceDialog holding={holding} onClose={close} />),
  },
  {
    key: "m",
    label: "Match daily price",
    run: (holding) => showDialog((close) => <MatchDialog holding={holding} onClose={close} />),
  },
  {
    key: "r",
    label: "Rename",
    run: (holding) => showDialog((close) => <RenameDialog holding={holding} onClose={close} />),
  },
];

const tradeColumns: Column<Trade>[] = [
  { label: "Date", cell: (trade) => formatDate(trade.date) },
  { label: "Name", cell: (trade) => trade.name },
  {
    label: "Side",
    cell: (trade) => (trade.opening ? "Already owned" : trade.side === "buy" ? "Buy" : "Sell"),
  },
  { label: "Note", cell: (trade) => <Note text={trade.note} /> },
  { label: "Quantity", end: true, cell: (trade) => formatNumber(trade.quantity) },
  { label: "Price", end: true, cell: (trade) => formatNumber(trade.price) },
  { label: "Total", end: true, cell: (trade) => formatAmount(trade.amount) },
  { label: "Account", cell: (trade) => trade.accountName ?? trade.walletName ?? "–" },
];

const tradeActions: RowAction<Trade>[] = [
  {
    key: "Enter",
    label: (trade) => (trade.fromIpo ? "Go to IPOs" : "Edit"),
    run: (trade) => {
      if (trade.fromIpo) {
        navigate("investments/ipos");
      } else {
        showDialog((close) => <TradeDialog kind={trade.kind} trade={trade} onClose={close} />);
      }
    },
  },
  {
    key: "Delete",
    label: "Delete",
    when: (trade) => !trade.fromIpo,
    run: (trade) =>
      confirmDelete(
        "Delete trade",
        trade.fromSip
          ? `Delete this ${trade.name} trade? Its SIP instalment will be waiting to be recorded again.`
          : `Delete this ${trade.name} trade? Holdings and the account balance will change.`,
        `/trades/${trade.id}`,
      ),
  },
];

function addTrade(kind: InstrumentKind) {
  showDialog((close) => <TradeDialog kind={kind} onClose={close} />);
}

export function HoldingsTab() {
  const holdings = useApi<Holding[]>("/holdings");
  const trades = useApi<Trade[]>("/trades");
  const sources = useApi<PriceSource[]>("/price-sources");
  useCommands("page", [
    { key: "a", label: "Add stock trade", run: () => addTrade("stock") },
    { key: "f", label: "Add fund trade", run: () => addTrade("mutual_fund") },
  ]);

  return (
    <Loaded from={holdings}>
      {(owned) => (
        <Loaded from={trades}>
          {(made) => (
            <>
              {groups.map(({ kind, title, empty }) => (
                <List
                  key={kind}
                  title={title}
                  columns={holdingColumns}
                  rows={owned
                    .filter((holding) => holding.kind === kind)
                    .sort((a, b) => b.value - a.value)}
                  rowKey={(holding) => holding.instrumentId}
                  actions={holdingActions}
                  empty={empty}
                  foot={sourceNote(sources.data?.find((source) => source.kind === kind))}
                />
              ))}
              <List
                title="Trades"
                columns={tradeColumns}
                rows={made}
                rowKey={(trade) => trade.id}
                actions={tradeActions}
                empty="Trades you add, SIP instalments and IPO allotments show up here."
              />
            </>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}
