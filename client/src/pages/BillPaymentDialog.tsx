import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import {
  DateField,
  NumberField,
  readSource,
  SourceField,
  sourceOf,
  TextField,
  walletsOf,
} from "../components/Fields";
import { formatDate, formatMoney, moneyToText, parseMoney, today } from "../format";
import { useApi, useForm } from "../hooks";
import type { Account, Bill, Transaction, Wallet } from "../types";

export function BillPaymentDialog({
  cardName,
  bill,
  payment,
  onClose,
}: {
  cardName: string;
  bill: Pick<Bill, "id" | "statementDate"> & { left?: number };
  payment?: Transaction;
  onClose: () => void;
}) {
  const accounts = useApi<Account[]>("/accounts");
  const wallets = useApi<Wallet[]>("/wallets");
  const { values, set } = useForm({
    amount: moneyToText(payment?.amount ?? bill.left ?? 0),
    source: sourceOf({ accountId: payment?.accountId, walletId: payment?.walletId }),
    date: payment?.date ?? today(),
    note: payment?.note ?? "",
  });

  const save = async () => {
    const { accountId, walletId } = readSource(values.source);
    const body = {
      kind: "card_payment",
      billId: bill.id,
      amount: parseMoney(values.amount, "The amount"),
      accountId,
      walletId,
      date: values.date,
      note: values.note,
    };
    await (payment
      ? api.put(`/transactions/${payment.id}`, body)
      : api.post("/transactions", body));
  };

  return (
    <FormDialog
      title={payment ? `Edit payment to ${cardName}` : `Pay ${cardName} bill`}
      done={payment ? "Saved." : "Payment recorded."}
      onClose={onClose}
      onSubmit={save}
    >
      <p className="hint">
        Bill of {formatDate(bill.statementDate)}
        {bill.left !== undefined && (
          <>
            , <strong>{formatMoney(bill.left)}</strong> left to pay. Enter less to pay part of it
          </>
        )}
        .
      </p>
      <NumberField
        label="Amount (₹)"
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <SourceField
        label="Paid from"
        value={values.source}
        accounts={accounts.data}
        wallets={walletsOf("cash", wallets.data)}
        onChange={(source) => set("source", source)}
      />
      <DateField label="Date" value={values.date} onChange={(date) => set("date", date)} />
      <TextField label="Note" value={values.note} onChange={(note) => set("note", note)} />
    </FormDialog>
  );
}
