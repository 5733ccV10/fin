import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded } from "../components/Display";
import { DateField, NumberField, TextField } from "../components/Fields";
import { List, type Column, type RowAction } from "../components/List";
import { formatAmount, formatMoney, moneyToText, parseMoney, today } from "../format";
import { navigate, useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import type { Wallet } from "../types";
import { ReconcileDialog } from "./ReconcileDialog";
import { TransactionDialog } from "./TransactionDialog";

function WalletDialog({ wallet, onClose }: { wallet?: Wallet; onClose: () => void }) {
  const { values, set } = useForm({
    name: wallet?.name ?? "Cash",
    openingBalance: wallet ? moneyToText(wallet.openingBalance) : "",
    openingDate: wallet?.openingDate ?? today(),
  });

  const save = async () => {
    const body = {
      name: values.name,
      openingBalance: parseMoney(values.openingBalance, "The cash you had"),
      openingDate: values.openingDate,
    };
    await (wallet ? api.put(`/wallets/${wallet.id}`, body) : api.post("/wallets", body));
  };

  return (
    <FormDialog title={wallet ? "Edit wallet" : "Add wallet"} onClose={onClose} onSubmit={save}>
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
      <DateField
        label="Track from"
        hint="Transactions can't be dated before this."
        value={values.openingDate}
        onChange={(openingDate) => set("openingDate", openingDate)}
      />
      <NumberField
        label="Cash that morning (₹)"
        hint="At the start of that day, before any transactions."
        value={values.openingBalance}
        onChange={(openingBalance) => set("openingBalance", openingBalance)}
      />
    </FormDialog>
  );
}

const columns: Column<Wallet>[] = [
  { label: "Wallet", cell: (wallet) => wallet.name },
  { label: "Cash", end: true, cell: (wallet) => formatAmount(wallet.balance) },
];

const actions: RowAction<Wallet>[] = [
  {
    key: "Enter",
    label: "Transactions",
    run: (wallet) => navigate(`transactions?walletId=${wallet.id}`),
  },
  {
    key: "w",
    label: "Withdraw cash",
    run: (wallet) =>
      showDialog((close) => (
        <TransactionDialog
          transfer={{ title: "Withdraw cash", toWallet: wallet.id }}
          onClose={close}
        />
      )),
  },
  {
    key: "d",
    label: "Deposit cash",
    run: (wallet) =>
      showDialog((close) => (
        <TransactionDialog
          transfer={{ title: "Deposit cash", fromWallet: wallet.id }}
          onClose={close}
        />
      )),
  },
  {
    key: "r",
    label: "Reconcile",
    run: (wallet) =>
      showDialog((close) => (
        <ReconcileDialog
          name={wallet.name}
          balance={wallet.balance}
          path={`/wallets/${wallet.id}`}
          onClose={close}
        />
      )),
  },
  {
    key: "e",
    label: "Edit",
    run: (wallet) => showDialog((close) => <WalletDialog wallet={wallet} onClose={close} />),
  },
  {
    key: "Delete",
    label: "Delete",
    run: (wallet) =>
      confirmDelete(
        "Delete wallet",
        `Delete ${wallet.name}? This only works if nothing uses it.`,
        `/wallets/${wallet.id}`,
      ),
  },
];

function summaryOf(wallets: Wallet[]): string {
  return `${formatMoney(wallets.reduce((sum, wallet) => sum + wallet.balance, 0))} in total.`;
}

export function WalletPage() {
  const wallets = useApi<Wallet[]>("/wallets");
  useCommands("page", [
    {
      key: "a",
      label: "Add wallet",
      run: () => showDialog((close) => <WalletDialog onClose={close} />),
    },
  ]);

  return (
    <Loaded from={wallets}>
      {(data) => (
        <List
          title="Wallet"
          columns={columns}
          rows={data}
          rowKey={(wallet) => wallet.id}
          actions={actions}
          empty="Press A to add the cash you have."
          foot={data.length > 1 && summaryOf(data)}
        />
      )}
    </Loaded>
  );
}
