import { useEffect, useState } from "react";
import { Empty, Loaded, PageHeader } from "../components/Display";
import { TransactionTable } from "../components/TransactionTable";
import { useApi, useForm } from "../hooks";
import type { Account, Category, TransactionPage } from "../types";

const pageSize = 50;
const noFilters = { from: "", to: "", accountId: "", categoryId: "", kind: "", text: "" };

export function TransactionsPage() {
  const accounts = useApi<Account[]>("/accounts");
  const categories = useApi<Category[]>("/categories");
  const { values, set } = useForm(noFilters);
  const [text, setText] = useState("");
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setText(values.text);
      setOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [values.text]);

  const change = (key: keyof typeof noFilters, value: string) => {
    set(key, value);
    if (key !== "text") setOffset(0);
  };

  const query = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  for (const [name, value] of Object.entries({ ...values, text })) {
    if (value) query.set(name, value);
  }
  const page = useApi<TransactionPage>(`/transactions?${query}`);
  const filtered = Object.values(values).some(Boolean);
  const total = page.data?.total ?? 0;

  useEffect(() => {
    if (page.data && offset > 0 && offset >= page.data.total) {
      setOffset(Math.max(0, offset - pageSize));
    }
  }, [page.data, offset]);

  return (
    <>
      <PageHeader title="Transactions" />
      <div className="filters card" role="search" aria-label="Filter transactions">
        <label>
          <span className="field-label">From</span>
          <input
            type="date"
            value={values.from}
            onChange={(event) => change("from", event.target.value)}
          />
        </label>
        <label>
          <span className="field-label">To</span>
          <input
            type="date"
            value={values.to}
            onChange={(event) => change("to", event.target.value)}
          />
        </label>
        <label>
          <span className="field-label">Account</span>
          <select
            value={values.accountId}
            onChange={(event) => change("accountId", event.target.value)}
          >
            <option value="">All</option>
            {accounts.data?.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Category</span>
          <select
            value={values.categoryId}
            onChange={(event) => change("categoryId", event.target.value)}
          >
            <option value="">All</option>
            {(["expense", "income"] as const).map((kind) => (
              <optgroup key={kind} label={kind === "expense" ? "Spending" : "Income"}>
                {categories.data
                  ?.filter((category) => category.kind === kind)
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Type</span>
          <select value={values.kind} onChange={(event) => change("kind", event.target.value)}>
            <option value="">All</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="transfer">Transfer</option>
            <option value="investment">Investment</option>
            <option value="loan">Loan</option>
            <option value="adjustment">Adjustment</option>
          </select>
        </label>
        <label>
          <span className="field-label">Search</span>
          <input
            type="search"
            placeholder="Note or category"
            value={values.text}
            onChange={(event) => change("text", event.target.value)}
          />
        </label>
      </div>
      <section className="card">
        <Loaded from={page}>
          {(data) =>
            data.items.length === 0 ? (
              <Empty>{filtered ? "Nothing matches these filters." : "Nothing recorded yet."}</Empty>
            ) : (
              <TransactionTable transactions={data.items} />
            )
          }
        </Loaded>
        {total > pageSize && (
          <div className="pager">
            <button
              type="button"
              className="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - pageSize))}
            >
              Newer
            </button>
            <span className="muted">
              {offset + 1} to {Math.min(offset + pageSize, total)} of {total}
            </span>
            <button
              type="button"
              className="button"
              disabled={offset + pageSize >= total}
              onClick={() => setOffset(offset + pageSize)}
            >
              Older
            </button>
          </div>
        )}
      </section>
    </>
  );
}
