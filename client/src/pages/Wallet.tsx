import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded } from "../components/Display";
import { DateField, NumberField, TextField, walletsOf } from "../components/Fields";
import { List, type Column, type RowAction } from "../components/List";
import { formatAmount, formatMoney, moneyToText, parseMoney, today } from "../format";
import { navigate, useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import type { Wallet, WalletKind } from "../types";
import { TradeDialog } from "./investments/TradeDialog";
import { ReconcileDialog } from "./ReconcileDialog";
import { TransactionDialog, type Transfer } from "./TransactionDialog";

const wording = {
  cash: {
    wallet: "wallet",
    name: "Cash",
    opening: "Cash that morning (₹)",
    hint: "At the start of that day, before any transactions.",
  },
  broker: {
    wallet: "broker wallet",
    name: "",
    opening: "Funds that morning (₹)",
    hint: "Unused money with the broker at the start of that day. Don't include your shares.",
  },
};

function WalletDialog({
  kind,
  wallet,
  onClose,
}: {
  kind: WalletKind;
  wallet?: Wallet;
  onClose: () => void;
}) {
  const words = wording[kind];
  const { values, set } = useForm({
    name: wallet?.name ?? words.name,
    openingBalance: wallet ? moneyToText(wallet.openingBalance) : "",
    openingDate: wallet?.openingDate ?? today(),
  });

  const save = async () => {
    const body = {
      kind,
      name: values.name,
      openingBalance: parseMoney(values.openingBalance, "The opening balance"),
      openingDate: values.openingDate,
    };
    await (wallet ? api.put(`/wallets/${wallet.id}`, body) : api.post("/wallets", body));
  };

  return (
    <FormDialog
      title={`${wallet ? "Edit" : "Add"} ${words.wallet}`}
      onClose={onClose}
      onSubmit={save}
    >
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
        label={words.opening}
        hint={words.hint}
        value={values.openingBalance}
        onChange={(openingBalance) => set("openingBalance", openingBalance)}
      />
    </FormDialog>
  );
}

const columns: Record<WalletKind, Column<Wallet>[]> = {
  cash: [
    { label: "Wallet", cell: (wallet) => wallet.name },
    { label: "Cash", end: true, cell: (wallet) => formatAmount(wallet.balance) },
  ],
  broker: [
    { label: "Broker", cell: (wallet) => wallet.name },
    { label: "Funds", end: true, cell: (wallet) => formatAmount(wallet.balance) },
  ],
};

function moveMoney(transfer: Transfer) {
  showDialog((close) => <TransactionDialog transfer={transfer} onClose={close} />);
}

const open: RowAction<Wallet> = {
  key: "Enter",
  label: "Transactions",
  run: (wallet) => navigate(`transactions?walletId=${wallet.id}`),
};

const upkeep: RowAction<Wallet>[] = [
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
    run: (wallet) =>
      showDialog((close) => <WalletDialog kind={wallet.kind} wallet={wallet} onClose={close} />),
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

const actions: Record<WalletKind, RowAction<Wallet>[]> = {
  cash: [
    open,
    {
      key: "w",
      label: "Withdraw cash",
      run: (wallet) => moveMoney({ title: "Withdraw cash", toWallet: wallet.id }),
    },
    {
      key: "d",
      label: "Deposit cash",
      run: (wallet) => moveMoney({ title: "Deposit cash", fromWallet: wallet.id }),
    },
    ...upkeep,
  ],
  broker: [
    open,
    {
      key: "s",
      label: "Buy or sell stock",
      run: (wallet) =>
        showDialog((close) => <TradeDialog kind="stock" broker={wallet.id} onClose={close} />),
    },
    {
      key: "d",
      label: "Add funds",
      run: (wallet) => moveMoney({ title: `Add funds to ${wallet.name}`, toWallet: wallet.id }),
    },
    {
      key: "w",
      label: "Withdraw funds",
      run: (wallet) =>
        moveMoney({ title: `Withdraw funds from ${wallet.name}`, fromWallet: wallet.id }),
    },
    ...upkeep,
  ],
};

function summaryOf(wallets: Wallet[]): string {
  return `${formatMoney(wallets.reduce((sum, wallet) => sum + wallet.balance, 0))} in total.`;
}

const groups: { kind: WalletKind; title: string; empty: string }[] = [
  { kind: "cash", title: "Wallet", empty: "Press A to add the cash you have." },
  {
    kind: "broker",
    title: "Broker wallets",
    empty: "Press B to add the funds you keep with a broker.",
  },
];

function addWallet(kind: WalletKind) {
  showDialog((close) => <WalletDialog kind={kind} onClose={close} />);
}

export function WalletPage() {
  const wallets = useApi<Wallet[]>("/wallets");
  useCommands("page", [
    { key: "a", label: "Add wallet", run: () => addWallet("cash") },
    { key: "b", label: "Add broker wallet", run: () => addWallet("broker") },
  ]);

  return (
    <Loaded from={wallets}>
      {(data) => (
        <>
          {groups.map(({ kind, title, empty }) => {
            const rows = walletsOf(kind, data);
            return (
              <List
                key={kind}
                title={title}
                columns={columns[kind]}
                rows={rows}
                rowKey={(wallet) => wallet.id}
                actions={actions[kind]}
                empty={empty}
                foot={rows.length > 1 && summaryOf(rows)}
              />
            );
          })}
        </>
      )}
    </Loaded>
  );
}
