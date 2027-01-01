import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded, Tag } from "../components/Display";
import { ArchivedField, DateField, NumberField, TextField } from "../components/Fields";
import { List, type Column, type RowAction } from "../components/List";
import { formatAmount, moneyToText, parseMoney, today } from "../format";
import { navigate, useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import type { Account } from "../types";
import { ReconcileDialog } from "./ReconcileDialog";
import { TransactionDialog } from "./TransactionDialog";

function AccountDialog({ account, onClose }: { account?: Account; onClose: () => void }) {
  const { values, set } = useForm({
    name: account?.name ?? "",
    openingBalance: account ? moneyToText(account.openingBalance) : "",
    openingDate: account?.openingDate ?? today(),
    archived: account?.archived ?? false,
  });

  const save = async () => {
    const body = {
      name: values.name,
      openingBalance: parseMoney(values.openingBalance, "The opening balance"),
      openingDate: values.openingDate,
      archived: values.archived,
    };
    await (account ? api.put(`/accounts/${account.id}`, body) : api.post("/accounts", body));
  };

  return (
    <FormDialog
      title={account ? "Edit bank account" : "Add bank account"}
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
        label="Balance that morning (₹)"
        hint="At the start of that day, before any transactions."
        value={values.openingBalance}
        onChange={(openingBalance) => set("openingBalance", openingBalance)}
      />
      {account && (
        <ArchivedField
          value={values.archived}
          onChange={(archived) => set("archived", archived)}
        />
      )}
    </FormDialog>
  );
}

const columns: Column<Account>[] = [
  {
    label: "Account",
    cell: (account) => (
      <>
        {account.name} {account.archived && <Tag>Archived</Tag>}
      </>
    ),
  },
  { label: "Balance", end: true, cell: (account) => formatAmount(account.balance) },
  {
    label: "Blocked for IPOs",
    end: true,
    cell: (account) => (account.blocked > 0 ? formatAmount(account.blocked) : "–"),
  },
  {
    label: "Available",
    end: true,
    cell: (account) => formatAmount(account.balance - account.blocked),
  },
];

const actions: RowAction<Account>[] = [
  {
    key: "Enter",
    label: "Transactions",
    run: (account) => navigate(`transactions?accountId=${account.id}`),
  },
  {
    key: "t",
    label: "Transfer",
    when: (account) => !account.archived,
    run: (account) =>
      showDialog((close) => (
        <TransactionDialog
          transfer={{ title: "Transfer money", fromAccount: account.id }}
          onClose={close}
        />
      )),
  },
  {
    key: "e",
    label: "Edit",
    run: (account) =>
      showDialog((close) => <AccountDialog account={account} onClose={close} />),
  },
  {
    key: "r",
    label: "Reconcile",
    when: (account) => !account.archived,
    run: (account) =>
      showDialog((close) => (
        <ReconcileDialog
          name={account.name}
          balance={account.balance}
          path={`/accounts/${account.id}`}
          onClose={close}
        />
      )),
  },
  {
    key: "Delete",
    label: "Delete",
    run: (account) =>
      confirmDelete(
        "Delete bank account",
        `Delete ${account.name}? This only works if nothing uses it.`,
        `/accounts/${account.id}`,
      ),
  },
];

export function AccountsPage() {
  const accounts = useApi<Account[]>("/accounts");
  useCommands("page", [
    {
      key: "a",
      label: "Add bank account",
      run: () => showDialog((close) => <AccountDialog onClose={close} />),
    },
  ]);

  return (
    <Loaded from={accounts}>
      {(data) => (
        <List
          title="Bank accounts"
          columns={columns}
          rows={data}
          rowKey={(account) => account.id}
          actions={actions}
          empty="Press A to add a bank account."
        />
      )}
    </Loaded>
  );
}
