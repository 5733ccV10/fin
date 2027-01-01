import { useState } from "react";
import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded, Tag } from "../components/Display";
import { ArchivedField, DateField, NumberField, TextField } from "../components/Fields";
import { List } from "../components/List";
import {
  formatAmount,
  formatDate,
  formatMoney,
  moneyToText,
  parseMoney,
  parseWhole,
  today,
} from "../format";
import { navigate, useApi, useForm } from "../hooks";
import { useCommands, type Command } from "../keyboard";
import type { Bill, BillStatus, Card } from "../types";
import { BillPaymentDialog } from "./BillPaymentDialog";

export const billStatuses: Record<BillStatus, string> = {
  open: "Adding up",
  unpaid: "Unpaid",
  part_paid: "Part paid",
  overdue: "Overdue",
  paid: "Paid",
  overpaid: "Overpaid",
};

export function billsToPay(cards: Card[]): { card: Card; bill: Bill }[] {
  return cards
    .flatMap((card) => card.bills.map((bill) => ({ card, bill })))
    .filter(({ bill }) => bill.left > 0)
    .sort((a, b) => a.bill.dueDate.localeCompare(b.bill.dueDate));
}

export function payBill(card: Card, bill: Bill) {
  showDialog((close) => <BillPaymentDialog cardName={card.name} bill={bill} onClose={close} />);
}

function CardDialog({ card, onClose }: { card?: Card; onClose: () => void }) {
  const { values, set } = useForm({
    name: card?.name ?? "",
    statementDay: card ? String(card.statementDay) : "",
    dueDay: card ? String(card.dueDay) : "",
    trackFrom: today(),
    openingAmount: "0",
    archived: card?.archived ?? false,
  });

  const save = async () => {
    const body = {
      name: values.name,
      statementDay: parseWhole(values.statementDay, "The bill day"),
      dueDay: parseWhole(values.dueDay, "The due day"),
      archived: values.archived,
    };
    await (card
      ? api.put(`/cards/${card.id}`, body)
      : api.post("/cards", {
          ...body,
          trackFrom: values.trackFrom,
          openingAmount: parseMoney(values.openingAmount, "The unpaid amount"),
        }));
  };

  return (
    <FormDialog title={card ? "Edit card" : "Add card"} onClose={onClose} onSubmit={save}>
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
      <NumberField
        label="Bill day"
        hint="Day of the month the bill is generated. Anything you buy after it goes on the next bill."
        value={values.statementDay}
        onChange={(statementDay) => set("statementDay", statementDay)}
      />
      <NumberField
        label="Due day"
        hint="Usual last day to pay. You can change the date on any bill."
        value={values.dueDay}
        onChange={(dueDay) => set("dueDay", dueDay)}
      />
      {card ? (
        <ArchivedField
          value={values.archived}
          onChange={(archived) => set("archived", archived)}
        />
      ) : (
        <>
          <DateField
            label="Track from"
            hint="Starts with the bill this date falls in."
            value={values.trackFrom}
            onChange={(trackFrom) => set("trackFrom", trackFrom)}
          />
          <NumberField
            label="Already owed (₹)"
            hint="What's unpaid on the bill before that one. Leave 0 if it's settled."
            value={values.openingAmount}
            onChange={(openingAmount) => set("openingAmount", openingAmount)}
          />
        </>
      )}
    </FormDialog>
  );
}

function BillDialog({ card, bill, onClose }: { card: Card; bill: Bill; onClose: () => void }) {
  const { values, set } = useForm({
    dueDate: bill.dueDate,
    openingAmount: moneyToText(bill.openingAmount),
  });

  return (
    <FormDialog
      title={`${card.name} bill of ${formatDate(bill.statementDate)}`}
      onClose={onClose}
      onSubmit={() =>
        api.put(`/bills/${bill.id}`, {
          dueDate: values.dueDate,
          openingAmount: parseMoney(values.openingAmount, "The amount"),
        })
      }
    >
      <DateField
        label="Due date"
        value={values.dueDate}
        future
        onChange={(dueDate) => set("dueDate", dueDate)}
      />
      {bill.opening && (
        <NumberField
          label="Already owed (₹)"
          hint="What was unpaid on this bill when you added the card."
          value={values.openingAmount}
          onChange={(openingAmount) => set("openingAmount", openingAmount)}
        />
      )}
    </FormDialog>
  );
}

function Bills({ card }: { card: Card }) {
  return (
    <List
      title={`${card.name} bills`}
      columns={[
        { label: "Bill date", cell: (bill) => formatDate(bill.statementDate) },
        { label: "Due", cell: (bill) => formatDate(bill.dueDate) },
        {
          label: "Status",
          cell: (bill) => (
            <span className={bill.status === "overdue" ? "loss" : undefined}>
              {billStatuses[bill.status]}
            </span>
          ),
        },
        { label: "Total", end: true, cell: (bill) => formatAmount(bill.total) },
        { label: "Paid", end: true, cell: (bill) => formatAmount(bill.paid) },
        { label: "Left", end: true, cell: (bill) => formatAmount(bill.left) },
      ]}
      rows={card.bills}
      rowKey={(bill) => bill.id}
      actions={[
        {
          key: "Enter",
          label: "Expenses and payments",
          run: (bill) => navigate(`transactions?billId=${bill.id}`),
        },
        {
          key: "p",
          label: "Pay this bill",
          when: (bill) => bill.left > 0,
          run: (bill) => payBill(card, bill),
        },
        {
          key: "e",
          label: (bill) => (bill.opening ? "Edit bill" : "Change due date"),
          run: (bill) =>
            showDialog((close) => <BillDialog card={card} bill={bill} onClose={close} />),
        },
      ]}
      empty="No bills yet."
    />
  );
}

function summaryOf(cards: Card[]): string {
  const total = cards.reduce((sum, card) => sum + card.owed, 0);
  return `${formatMoney(total)} owed in total, including bills still adding up.`;
}

export function CardsPage({ start }: { start: number }) {
  const cards = useApi<Card[]>("/cards");
  const [chosen, setChosen] = useState(start);
  const card = cards.data?.find((candidate) => candidate.id === chosen) ?? cards.data?.[0];
  const next = card?.bills.findLast((bill) => bill.left > 0);

  const commands: Command[] = [
    {
      key: "a",
      label: "Add card",
      run: () => showDialog((close) => <CardDialog onClose={close} />),
    },
  ];
  if (card && next) {
    commands.push({ key: "p", label: "Pay oldest bill", run: () => payBill(card, next) });
  }
  useCommands("page", commands);

  return (
    <Loaded from={cards}>
      {(data) => (
        <div className="split">
          <List
            title="Credit cards"
            columns={[
              {
                label: "Card",
                cell: (row) => (
                  <>
                    {row.name} {row.archived && <Tag>Archived</Tag>}
                  </>
                ),
              },
              { label: "Bill day", end: true, cell: (row) => row.statementDay },
              { label: "Due day", end: true, cell: (row) => row.dueDay },
              { label: "Owed", end: true, cell: (row) => formatAmount(row.owed) },
            ]}
            rows={data}
            rowKey={(row) => row.id}
            actions={[
              {
                key: "Enter",
                label: "Transactions",
                run: (row) => navigate(`transactions?cardId=${row.id}`),
              },
              {
                key: "e",
                label: "Edit",
                run: (row) => showDialog((close) => <CardDialog card={row} onClose={close} />),
              },
              {
                key: "Delete",
                label: "Delete",
                run: (row) =>
                  confirmDelete(
                    "Delete card",
                    `Delete ${row.name}? This only works if it has no expenses or payments.`,
                    `/cards/${row.id}`,
                  ),
              },
            ]}
            start={start}
            onSelect={(row) => setChosen(row.id)}
            empty="Press A to add a credit card."
            foot={data.length > 0 && summaryOf(data)}
          />
          {card && <Bills key={card.id} card={card} />}
        </div>
      )}
    </Loaded>
  );
}
