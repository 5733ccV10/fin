import { api } from "../api";
import { confirmDelete, FormDialog, showDialog } from "../components/Dialog";
import { Loaded, Tag } from "../components/Display";
import { AccountField, DateField, NumberField } from "../components/Fields";
import { List } from "../components/List";
import { formatAmount, formatDate, moneyToText, parseMoney, parseWhole, today } from "../format";
import { useApi, useForm } from "../hooks";
import { useCommands } from "../keyboard";
import type { Account, Salary } from "../types";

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
  const current = salaries.data?.find((salary) => salary.effectiveFrom <= today());

  useCommands(
    "page",
    salaries.data
      ? [
          {
            key: "a",
            label: current ? "Change salary" : "Set salary",
            run: () => showDialog((close) => <SalaryDialog current={current} onClose={close} />),
          },
        ]
      : [],
  );

  return (
    <Loaded from={salaries}>
      {(data) => (
        <List
          title="Salary"
          columns={[
            {
              label: "From",
              cell: (salary) => (
                <>
                  {formatDate(salary.effectiveFrom)} {salary === current && <Tag>Current</Tag>}
                </>
              ),
            },
            { label: "Credited to", cell: (salary) => salary.accountName },
            { label: "Payday", end: true, cell: (salary) => salary.payday },
            {
              label: "Monthly amount",
              end: true,
              cell: (salary) => (salary.amount === 0 ? "Stopped" : formatAmount(salary.amount)),
            },
          ]}
          rows={data}
          rowKey={(salary) => salary.id}
          actions={[
            {
              key: "Delete",
              label: "Delete",
              run: (salary) =>
                confirmDelete(
                  "Delete salary entry",
                  `Delete the entry from ${formatDate(salary.effectiveFrom)}? Months already recorded stay as they are. Later months use the entry before this one, if there is one.`,
                  `/salaries/${salary.id}`,
                ),
            },
          ]}
          empty="No salary set yet. Press A to set it."
          foot="Added to Transactions on payday. If one month is different, edit that month's transaction."
        />
      )}
    </Loaded>
  );
}
