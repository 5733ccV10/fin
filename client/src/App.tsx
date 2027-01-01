import { useEffect, useState, type ReactNode } from "react";
import { connect, messageOf } from "./api";
import { Bar } from "./components/Bar";
import { DialogHost, Modal, showDialog } from "./components/Dialog";
import { formatDate, today } from "./format";
import { navigate, useRoute, type Route } from "./hooks";
import { handleKey, useCommands } from "./keyboard";
import { AccountsPage } from "./pages/Accounts";
import { CardsPage } from "./pages/Cards";
import { CategoriesPage } from "./pages/Categories";
import { DashboardPage } from "./pages/Dashboard";
import { InvestmentsPage } from "./pages/Investments";
import { LoanDialog } from "./pages/LoanDialog";
import { LoansPage } from "./pages/Loans";
import { SalaryPage } from "./pages/Salary";
import { TransactionDialog } from "./pages/TransactionDialog";
import { TransactionsPage } from "./pages/Transactions";
import { WalletPage } from "./pages/Wallet";
import { say } from "./store";
import type { Environment } from "./types";

type Page = { path: string; label: string; draw: (route: Route) => ReactNode };

const dashboard: Page = { path: "", label: "Dashboard", draw: () => <DashboardPage /> };

const pages: Page[] = [
  dashboard,
  {
    path: "transactions",
    label: "Transactions",
    draw: ({ query }) => <TransactionsPage key={query} query={query} />,
  },
  { path: "accounts", label: "Accounts", draw: () => <AccountsPage /> },
  { path: "wallet", label: "Wallet", draw: () => <WalletPage /> },
  { path: "cards", label: "Cards", draw: ({ tab }) => <CardsPage key={tab} start={Number(tab)} /> },
  { path: "investments", label: "Investments", draw: ({ tab }) => <InvestmentsPage tab={tab} /> },
  { path: "loans", label: "Loans", draw: ({ tab }) => <LoansPage key={tab} start={Number(tab)} /> },
  { path: "salary", label: "Salary", draw: () => <SalaryPage /> },
  { path: "categories", label: "Categories", draw: () => <CategoriesPage /> },
];

const keyHelp: [string, string][] = [
  [`1 to ${pages.length}`, "Go to a page"],
  ["Alt+1, Alt+2…", "Switch tabs, on a page or in a form"],
  ["↑ ↓ or J K", "Move through a list"],
  ["← →", "Move between lists"],
  ["Home End", "First or last row"],
  ["Enter", "Open or edit the chosen row"],
  ["Del or X", "Delete the chosen row"],
  ["+ − T", "In a date: next day, previous day, today"],
  ["Tab Shift+Tab", "In a form: next or previous field"],
  ["Ctrl+Enter", "Save a form from any field"],
  ["Esc", "Cancel a form, or show everything again"],
];

function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keys" onClose={onClose}>
      <dl className="help">
        {keyHelp.map(([keys, meaning]) => (
          <div key={keys}>
            <dt>
              <kbd>{keys}</kbd>
            </dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
      <p className="hint">The bar at the bottom always shows what else works where you are.</p>
      <div className="buttons">
        <button type="button" className="main" data-start onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}

function Notice({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <main className="notice">
      <h1>{title}</h1>
      <div className="inside">
        <p role="status">{text}</p>
        {action && <div className="buttons">{action}</div>}
      </div>
    </main>
  );
}

function Shell({ environment }: { environment: Environment }) {
  const route = useRoute();
  const page = pages.find((candidate) => candidate.path === route.path) ?? dashboard;

  useEffect(() => {
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  useCommands("app", [
    {
      key: "n",
      label: "New transaction",
      run: () => showDialog((close) => <TransactionDialog onClose={close} />),
    },
    {
      key: "l",
      label: "Lend",
      run: () => showDialog((close) => <LoanDialog kind="lent" onClose={close} />),
    },
    {
      key: "p",
      label: "Paid back",
      run: () => showDialog((close) => <LoanDialog kind="repaid" onClose={close} />),
    },
    { key: "/", label: "Search", run: () => navigate("transactions?find=1") },
    { key: "?", label: "All keys", run: () => showDialog((close) => <HelpDialog onClose={close} />) },
    ...pages.map(({ path, label }, index) => ({
      key: String(index + 1),
      label,
      hidden: true,
      run: () => navigate(path),
    })),
  ]);

  return (
    <div className="app">
      <header className={`top ${environment}`}>
        <h1>{page.label}</h1>
        <span>{formatDate(today())}</span>
        <strong className="environment">{environment}</strong>
      </header>
      <nav className="pages" aria-label="Pages">
        {pages.map(({ path, label }, index) => (
          <a
            key={path}
            href={`#/${path}`}
            aria-current={path === page.path ? "page" : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => say("")}
          >
            <kbd>{index + 1}</kbd>
            {label}
          </a>
        ))}
      </nav>
      <main className="page">{page.draw(route)}</main>
      <Bar />
      <DialogHost />
    </div>
  );
}

export function App() {
  const [environment, setEnvironment] = useState<Environment>();
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const [attempt, setAttempt] = useState(0);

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
      <Notice
        title="The database changed"
        text="The server was restarted with a different database, so this page is out of date."
        action={
          <button type="button" className="main" autoFocus onClick={() => window.location.reload()}>
            Reload
          </button>
        }
      />
    );
  }

  if (!environment) {
    return (
      <Notice
        title="Fin"
        text={error || "Connecting to the server…"}
        action={
          error && (
            <button type="button" className="main" autoFocus onClick={() => setAttempt(attempt + 1)}>
              Try again
            </button>
          )
        }
      />
    );
  }

  return <Shell environment={environment} />;
}
