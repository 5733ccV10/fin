import { useState } from "react";
import { api } from "../api";
import { FormDialog } from "../components/Dialog";
import { actionsHeading, Empty, Loaded, PageHeader, Table, Tag } from "../components/Display";
import { AccountField, DateField, NumberField } from "../components/Fields";
import { formatDate, formatMoney, moneyToText, parseMoney, parseWhole, today } from "../format";
import { useApi, useForm } from "../hooks";
import type { Account, Salary } from "../types";

const headings = [
  { label: "From" },
  { label: "Monthly amount", numeric: true },
  { label: "Payday", numeric: true },
  { label: "Account" },
  actionsHeading,
];

function SalaryDialog({ current, onClose }: { current?: Salary; onClose: () => void }) {
  const accounts = useApi<Account[]>("/accounts");
  const { values, set } = useForm({
    effectiveFrom: today(),
    amount: current ? moneyToText(current.amount) : "",
    payday: current ? String(current.payday) : "",
    accountId: current ? String(current.accountId) : "",
  });

  return (
    <FormDialog
      title={current ? "Change salary" : "Set salary"}
      onClose={onClose}
      onSubmit={() =>
        api.post("/salaries", {
          effectiveFrom: values.effectiveFrom,
          amount: parseMoney(values.amount, "The amount"),
          payday: parseWhole(values.payday, "Payday"),
          accountId: Number(values.accountId),
        })
      }
    >
      <NumberField
        label="Monthly amount (₹)"
        hint="What reaches your account. Enter 0 to stop the salary."
        value={values.amount}
        onChange={(amount) => set("amount", amount)}
      />
      <DateField
        label="From"
        hint="Applies to paydays on or after this date. Months already recorded don't change."
        value={values.effectiveFrom}
        future
        onChange={(effectiveFrom) => set("effectiveFrom", effectiveFrom)}
      />
      <NumberField
        label="Payday"
        hint="Day of the month. 31 means the last day."
        value={values.payday}
        onChange={(payday) => set("payday", payday)}
      />
      <AccountField
        label="Credited to"
        value={values.accountId}
        accounts={accounts.data ?? []}
        onChange={(accountId) => set("accountId", accountId)}
      />
    </FormDialog>
  );
}

export function SalaryPage() {
  const salaries = useApi<Salary[]>("/salaries");
  const [changing, setChanging] = useState(false);
  const [removing, setRemoving] = useState<Salary>();
  const current = salaries.data?.find((salary) => salary.effectiveFrom <= today());

  return (
    <>
      <PageHeader title="Salary">
        {salaries.data && (
          <button type="button" className="button" onClick={() => setChanging(true)}>
            {current ? "Change salary" : "Set salary"}
          </button>
        )}
      </PageHeader>
      <section className="card">
        <p className="hint">
          Your salary is added to Transactions on payday. If one month is different, edit that
          month's transaction.
        </p>
        <Loaded from={salaries}>
          {(data) =>
            data.length === 0 ? (
              <Empty>No salary set yet.</Empty>
            ) : (
              <Table headings={headings}>
                {data.map((salary) => (
                  <tr key={salary.id}>
                    <td>
                      {formatDate(salary.effectiveFrom)}{" "}
                      {salary === current && <Tag>Current</Tag>}
                    </td>
                    <td className="number">
                      {salary.amount === 0 ? "Stopped" : formatMoney(salary.amount)}
                    </td>
                    <td className="number">{salary.payday}</td>
                    <td>{salary.accountName}</td>
                    <td className="row-actions">
                      <button type="button" className="link" onClick={() => setRemoving(salary)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            )
          }
        </Loaded>
      </section>
      {changing && <SalaryDialog current={current} onClose={() => setChanging(false)} />}
      {removing && (
        <FormDialog
          title="Delete this salary entry?"
          submitLabel="Delete"
          onClose={() => setRemoving(undefined)}
          onSubmit={() => api.remove(`/salaries/${removing.id}`)}
        >
          <p>
            Months already recorded stay as they are. Later months use the entry before this one, if
            there is one.
          </p>
        </FormDialog>
      )}
    </>
  );
}
