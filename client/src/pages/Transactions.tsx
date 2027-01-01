import { useEffect, useRef, useState } from "react";
import { Loaded } from "../components/Display";
import { DateField, SelectField, type Choice } from "../components/Fields";
import { TransactionList } from "../components/TransactionList";
import { navigate, useApi, useForm } from "../hooks";
import { focusList, useCommands, type Command } from "../keyboard";
import type { Account, Category, TransactionPage } from "../types";

const pageSize = 50;
const noFilters = { from: "", to: "", accountId: "", categoryId: "", kind: "", text: "" };

type Filters = typeof noFilters;

const everything: Choice = { value: "", label: "All" };

const kinds: Choice[] = [
  everything,
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
  { value: "investment", label: "Investment" },
  { value: "loan", label: "Loan" },
  { value: "adjustment", label: "Adjustment" },
];

function filtersFrom(query: string): Filters {
  const given = new URLSearchParams(query);
  const filters = { ...noFilters };
  for (const name of Object.keys(noFilters) as (keyof Filters)[]) {
    filters[name] = given.get(name) ?? "";
  }
  return filters;
}

function leaveFilters() {
  if (!focusList() && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

export function TransactionsPage({ query }: { query: string }) {
  const accounts = useApi<Account[]>("/accounts");
  const categories = useApi<Category[]>("/categories");
  const { values, set } = useForm(filtersFrom(query));
  const [text, setText] = useState(values.text);
  const [offset, setOffset] = useState(0);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setText(values.text);
      setOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [values.text]);

  useEffect(() => {
    if (new URLSearchParams(query).has("find")) search.current?.focus();
  }, [query]);

  const change = (key: keyof Filters, value: string) => {
    set(key, value);
    if (key !== "text") setOffset(0);
  };

  const wanted = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  for (const [name, value] of Object.entries({ ...values, text })) {
    if (value) wanted.set(name, value);
  }
  const page = useApi<TransactionPage>(`/transactions?${wanted}`);
  const filtered = Object.values(values).some(Boolean);
  const total = page.data?.total ?? 0;
  const last = Math.min(offset + pageSize, total);

  useEffect(() => {
    if (page.data && offset > 0 && offset >= page.data.total) {
      setOffset(Math.max(0, offset - pageSize));
    }
  }, [page.data, offset]);

  const commands: Command[] = [
    { key: "/", label: "Search and filter", run: () => search.current?.focus() },
  ];
  if (offset > 0) {
    commands.push({ key: "[", label: "Newer", run: () => setOffset(Math.max(0, offset - pageSize)) });
  }
  if (offset + pageSize < total) {
    commands.push({ key: "]", label: "Older", run: () => setOffset(offset + pageSize) });
  }
  if (filtered) {
    commands.push({
      key: "Escape",
      label: "Show all",
      run: () => navigate(query === "all=1" ? "transactions" : "transactions?all=1"),
    });
  }
  useCommands("page", commands);

  const categoryChoices = (categories.data ?? []).map((category) => ({
    value: String(category.id),
    label: category.kind === "income" ? `${category.name} (income)` : category.name,
  }));
  const accountChoices = (accounts.data ?? []).map((account) => ({
    value: String(account.id),
    label: account.name,
  }));

  return (
    <>
      <div
        className="filters"
        role="search"
        aria-label="Filter transactions"
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          leaveFilters();
        }}
      >
        <label className="field">
          <span className="field-label">Search</span>
          <input
            ref={search}
            type="text"
            autoComplete="off"
            placeholder="Note or category"
            value={values.text}
            onChange={(event) => change("text", event.target.value)}
          />
        </label>
        <DateField
          label="From"
          hint=""
          value={values.from}
          required={false}
          future
          onChange={(from) => change("from", from)}
        />
        <DateField
          label="To"
          hint=""
          value={values.to}
          required={false}
          future
          onChange={(to) => change("to", to)}
        />
        <SelectField
          label="Account"
          value={values.accountId}
          choices={[everything, ...accountChoices]}
          onChange={(accountId) => change("accountId", accountId)}
        />
        <SelectField
          label="Category"
          value={values.categoryId}
          choices={[everything, ...categoryChoices]}
          onChange={(categoryId) => change("categoryId", categoryId)}
        />
        <SelectField
          label="Type"
          value={values.kind}
          choices={kinds}
          onChange={(kind) => change("kind", kind)}
        />
      </div>
      <Loaded from={page}>
        {(data) => (
          <TransactionList
            key={offset}
            title={filtered ? "Transactions that match" : "All transactions"}
            transactions={data.items}
            empty={
              filtered
                ? "Nothing matches. Press Esc to show everything."
                : "Nothing recorded yet. Press N to add a transaction."
            }
            foot={total > 0 && `${offset + 1} to ${last} of ${total}`}
          />
        )}
      </Loaded>
    </>
  );
}
