import { useEffect, useState } from "react";
import { connect, messageOf } from "./api";
import { useHash } from "./hooks";
import { AccountsPage } from "./pages/Accounts";
import { CategoriesPage } from "./pages/Categories";
import { DashboardPage } from "./pages/Dashboard";
import { InvestmentsPage } from "./pages/Investments";
import { LoansPage } from "./pages/Loans";
import { SalaryPage } from "./pages/Salary";
import { TransactionDialog } from "./pages/TransactionDialog";
import { TransactionsPage } from "./pages/Transactions";
import type { Environment } from "./types";

const pages = [
  { path: "", label: "Dashboard" },
  { path: "transactions", label: "Transactions" },
  { path: "accounts", label: "Accounts" },
  { path: "investments", label: "Investments" },
  { path: "loans", label: "Loans" },
  { path: "salary", label: "Salary" },
  { path: "categories", label: "Categories" },
];

function Page({ path, tab }: { path: string; tab: string }) {
  switch (path) {
    case "transactions":
      return <TransactionsPage />;
    case "accounts":
      return <AccountsPage />;
    case "investments":
      return <InvestmentsPage tab={tab} />;
    case "loans":
      return <LoansPage />;
    case "salary":
      return <SalaryPage />;
    case "categories":
      return <CategoriesPage />;
    default:
      return <DashboardPage />;
  }
}

export function App() {
  const [environment, setEnvironment] = useState<Environment>();
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const [adding, setAdding] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [path = "", tab = ""] = useHash().split("/");

  useEffect(() => {
    let active = true;
    connect(() => setChanged(true)).then(
      (name) => {
        if (!active) return;
        setEnvironment(name);
        setError("");
        document.title = name === "prod" ? "Fin" : "Fin (stage)";
      },
      (problem: unknown) => {
        if (active) setError(messageOf(problem));
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  if (changed) {
    return (
      <main className="notice">
        <h1>The database changed</h1>
        <p>The server was restarted with a different database, so this page is out of date.</p>
        <button type="button" className="button primary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </main>
    );
  }

  if (!environment) {
    return (
      <main className="notice">
        <h1>Fin</h1>
        <p role="status">{error || "Connecting to the server…"}</p>
        {error && (
          <button type="button" className="button primary" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        )}
      </main>
    );
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          Fin <span className={`environment ${environment}`}>{environment}</span>
        </div>
        <nav aria-label="Pages">
          {pages.map((page) => (
            <a
              key={page.path}
              href={`#/${page.path}`}
              aria-current={page.path === path ? "page" : undefined}
            >
              {page.label}
            </a>
          ))}
        </nav>
        <button type="button" className="button primary" onClick={() => setAdding(true)}>
          Add transaction
        </button>
      </aside>
      <main className={`content ${environment}`}>
        <Page path={path} tab={tab} />
      </main>
      {adding && <TransactionDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
