import { useState } from "react";
import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import { actionsHeading, Empty, Loaded, PageHeader, Table, Tag } from "../components/Display";
import { DateField, NumberField, SelectField, TextField, type Choice } from "../components/Fields";
import { formatMoney, moneyToText, parseMoney, today } from "../format";
import { useApi, useForm } from "../hooks";
import type { Account, AccountKind } from "../types";

const kinds: Choice<AccountKind>[] = [
  { value: "bank", label: "Bank account" },
  { value: "cash", label: "Cash" },
  { value: "credit_card", label: "Credit card" },
];

const headings = [
  { label: "Account" },
  { label: "Type" },
  { label: "Balance", numeric: true },
  { label: "Blocked for IPOs", numeric: true },
  { label: "Available", numeric: true },
  actionsHeading,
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
    <FormDialog
      title={account ? "Edit account" : "Add account"}
      onClose={onClose}
      onSubmit={save}
      onDelete={account && (() => api.remove(`/accounts/${account.id}`))}
      deleteQuestion="Delete this account? This only works if nothing uses it."
    >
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
        label={isCard ? "Amount owed at the start of that day (₹)" : "Balance at the start of that day (₹)"}
        value={values.openingBalance}
        onChange={(openingBalance) => set("openingBalance", openingBalance)}
      />
      {account && (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={values.archived}
            onChange={(event) => set("archived", event.target.checked)}
          />
          Archived (hidden when adding transactions)
        </label>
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
      onClose={onClose}
      onSubmit={() =>
        api.post(`/accounts/${account.id}/reconcile`, {
          balance: flipForCard(account.kind, parseMoney(values.balance, "The amount")),
        })
      }
    >
      <p>
        {isCard ? "Fin says you owe " : "Fin says the balance is "}
        <strong>{formatMoney(flipForCard(account.kind, account.balance))}</strong>. Any difference is
        recorded today as an adjustment.
      </p>
      <NumberField
        label={isCard ? "Amount you actually owe (₹)" : "Actual balance (₹)"}
        value={values.balance}
        onChange={(balance) => set("balance", balance)}
      />
    </FormDialog>
  );
}

export function AccountsPage() {
  const accounts = useApi<Account[]>("/accounts");
  const [editing, setEditing] = useState<Account | "new">();
  const [reconciling, setReconciling] = useState<Account>();

  return (
    <>
      <PageHeader title="Accounts">
        <button type="button" className="button" onClick={() => setEditing("new")}>
          Add account
        </button>
      </PageHeader>
      <section className="card">
        <Loaded from={accounts}>
          {(data) =>
            data.length === 0 ? (
              <Empty>Add your bank accounts, cash and credit cards here.</Empty>
            ) : (
              <Table headings={headings}>
                {data.map((account) => (
                  <tr key={account.id}>
                    <td>
                      {account.name} {account.archived && <Tag>Archived</Tag>}
                    </td>
                    <td>{kinds.find((kind) => kind.value === account.kind)?.label}</td>
                    <td className="number">{formatMoney(account.balance)}</td>
                    <td className="number">
                      {account.blocked > 0 ? formatMoney(account.blocked) : "–"}
                    </td>
                    <td className="number">
                      {account.kind === "credit_card"
                        ? "–"
                        : formatMoney(account.balance - account.blocked)}
                    </td>
                    <td className="row-actions">
                      {!account.archived && (
                        <button
                          type="button"
                          className="link"
                          onClick={() => setReconciling(account)}
                        >
                          Reconcile
                        </button>
                      )}
                      <button type="button" className="link" onClick={() => setEditing(account)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            )
          }
        </Loaded>
      </section>
      {editing && (
        <AccountDialog
          account={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {reconciling && (
        <ReconcileDialog account={reconciling} onClose={() => setReconciling(undefined)} />
      )}
    </>
  );
}
