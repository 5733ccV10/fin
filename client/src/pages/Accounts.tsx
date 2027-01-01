import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded, Tag } from "../components/Display";
import {
  ArchivedField,
  DateField,
  NumberField,
  SelectField,
  TextField,
  type Choice,
} from "../components/Fields";
import { List, type Column, type RowAction } from "../components/List";
import { formatAmount, formatMoney, moneyToText, parseMoney, today } from "../format";
import { navigate, useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import type { Account, AccountKind } from "../types";

const kinds: Choice<AccountKind>[] = [
  { value: "bank", label: "Bank account" },
  { value: "cash", label: "Cash" },
  { value: "credit_card", label: "Credit card" },
];

function flipForCard(kind: AccountKind, paise: number): number {
  return kind === "credit_card" && paise !== 0 ? -paise : paise;
}

function AccountDialog({ account, onClose }: { account?: Account; onClose: () => void }) {
  const { values, set } = useForm({
    name: account?.name ?? "",
    kind: account?.kind ?? ("bank" as AccountKind),
    openingBalance: account
      ? moneyToText(flipForCard(account.kind, account.openingBalance))
      : "",
    openingDate: account?.openingDate ?? today(),
    archived: account?.archived ?? false,
  });
  const isCard = values.kind === "credit_card";

  const save = async () => {
    const body = {
      name: values.name,
      kind: values.kind,
      openingBalance: flipForCard(
        values.kind,
        parseMoney(values.openingBalance, isCard ? "The amount owed" : "The opening balance"),
      ),
      openingDate: values.openingDate,
      archived: values.archived,
    };
    await (account ? api.put(`/accounts/${account.id}`, body) : api.post("/accounts", body));
  };

  return (
    <FormDialog title={account ? "Edit account" : "Add account"} onClose={onClose} onSubmit={save}>
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set("name", name)}
      />
      <SelectField
        label="Type"
        value={values.kind}
        choices={kinds}
        onChange={(kind) => set("kind", kind)}
      />
      <DateField
        label="Track from"
        hint="Transactions can't be dated before this."
        value={values.openingDate}
        onChange={(openingDate) => set("openingDate", openingDate)}
      />
      <NumberField
        label={isCard ? "Owed that morning (₹)" : "Balance that morning (₹)"}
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

function ReconcileDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const isCard = account.kind === "credit_card";
  const { values, set } = useForm({ balance: "" });

  return (
    <FormDialog
      title={`Reconcile ${account.name}`}
      done={`${account.name} reconciled.`}
      onClose={onClose}
      onSubmit={() =>
        api.post(`/accounts/${account.id}/reconcile`, {
          balance: flipForCard(account.kind, parseMoney(values.balance, "The amount")),
        })
      }
    >
      <p className="hint">
        {isCard ? "Fin says you owe " : "Fin says the balance is "}
        <strong>{formatMoney(flipForCard(account.kind, account.balance))}</strong>. Any difference is
        recorded today as an adjustment.
      </p>
      <NumberField
        label={isCard ? "You really owe (₹)" : "Real balance (₹)"}
        value={values.balance}
        onChange={(balance) => set("balance", balance)}
      />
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
  { label: "Type", cell: (account) => kinds.find((kind) => kind.value === account.kind)?.label },
  { label: "Balance", end: true, cell: (account) => formatAmount(account.balance) },
  {
    label: "Blocked for IPOs",
    end: true,
    cell: (account) => (account.blocked > 0 ? formatAmount(account.blocked) : "–"),
  },
  {
    label: "Available",
    end: true,
    cell: (account) =>
      account.kind === "credit_card" ? "–" : formatAmount(account.balance - account.blocked),
  },
];

const actions: RowAction<Account>[] = [
  {
    key: "Enter",
    label: "Transactions",
    run: (account) => navigate(`transactions?accountId=${account.id}`),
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
      showDialog((close) => <ReconcileDialog account={account} onClose={close} />),
  },
  {
    key: "Delete",
    label: "Delete",
    run: (account) =>
      confirmDelete(
        "Delete account",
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
      label: "Add account",
      run: () => showDialog((close) => <AccountDialog onClose={close} />),
    },
  ]);

  return (
    <Loaded from={accounts}>
      {(data) => (
        <List
          title="Accounts"
          columns={columns}
          rows={data}
          rowKey={(account) => account.id}
          actions={actions}
          empty="Press A to add a bank account, cash or a credit card."
        />
      )}
    </Loaded>
  );
}
