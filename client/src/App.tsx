import { useEffect, useState, type ReactNode } from "react";
import { connect, messageOf } from "./api";
import { Bar } from "./components/Bar";
import { DialogHost, Modal, showDialog } from "./components/Dialog";
import { Tabs, type Tab } from "./components/Tabs";
import { formatDate, today } from "./format";
import { navigate, useRoute, type Route } from "./hooks";
import { handleKey, useCommands } from "./keyboard";
import { AccountsPage } from "./pages/Accounts";
import { CardsPage } from "./pages/Cards";
import { CategoriesPage } from "./pages/Categories";
import { DashboardPage } from "./pages/Dashboard";
import { DeletedPage } from "./pages/Deleted";
import { investmentTabs } from "./pages/Investments";
import { LoanDialog } from "./pages/LoanDialog";
import { LoansPage } from "./pages/Loans";
import { RecurringPage } from "./pages/Recurring";
import { SalaryPage } from "./pages/Salary";
import { TransactionDialog } from "./pages/TransactionDialog";
import { TransactionsPage } from "./pages/Transactions";
import { TrendsPage } from "./pages/Trends";
import { WalletPage } from "./pages/Wallet";
import { say } from "./store";
import type { Environment } from "./types";

type Page = { label: string; tabs: Tab[] };

function single(address: string, label: string, draw: Tab["draw"]): Page {
  return { label, tabs: [{ address, label, draw }] };
}

const pages: Page[] = [
  single("", "Dashboard", () => <DashboardPage />),
  single("transactions", "Transactions", ({ query }) => (
    <TransactionsPage key={query} query={query} />
  )),
  {
    label: "Accounts",
    tabs: [
      { address: "accounts", label: "Bank accounts", draw: () => <AccountsPage /> },
      { address: "wallet", label: "Wallet", draw: () => <WalletPage /> },
      {
        address: "cards",
        label: "Cards",
        draw: ({ tab }) => <CardsPage key={tab} start={Number(tab)} />,
      },
    ],
  },
  {
    label: "Assets & income",
    tabs: [
      ...investmentTabs,
      {
        address: "loans",
        label: "Loans",
        draw: ({ tab }) => <LoansPage key={tab} start={Number(tab)} />,
      },
      { address: "salary", label: "Salary", draw: () => <SalaryPage /> },
    ],
  },
  single("recurring", "Recurring", () => <RecurringPage />),
  {
    label: "Trends",
    tabs: [
      { address: "trends", label: "Net worth", draw: () => <TrendsPage view="worth" /> },
      { address: "trends/savings", label: "Savings", draw: () => <TrendsPage view="savings" /> },
      { address: "trends/mix", label: "Asset mix", draw: () => <TrendsPage view="mix" /> },
    ],
  },
  single("categories", "Categories", () => <CategoriesPage />),
  single("deleted", "Deleted", () => <DeletedPage />),
];

const places = pages.flatMap((page) => page.tabs.map((tab) => ({ page, tab })));

function findPlace({ path, tab }: Route) {
  const at = (address: string) => places.find((place) => place.tab.address === address);
  return at(`${path}/${tab}`) ?? at(path) ?? places[0];
}

const keyHelp: [string, string][] = [
  [`1 to ${pages.length}`, "Go to a page"],
  ["Alt+1, Alt+2…", "Switch tabs, on a page or in a form"],
  ["↑ ↓ or J K", "Move through a list"],
  ["← →", "Move between lists"],
  ["Home End", "First or last row"],
  ["Enter", "Open or edit the chosen row"],
  ["Del or X", "Delete the chosen row; the Deleted page can restore it"],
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
  const { page, tab } = findPlace(route);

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
      key: "t",
      label: "Transfer",
      run: () =>
        showDialog((close) => (
          <TransactionDialog transfer={{ title: "Transfer money" }} onClose={close} />
        )),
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
    ...pages.map(({ label, tabs }, index) => ({
      key: String(index + 1),
      label,
      hidden: true,
      run: () => navigate(tabs[0].address),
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
        {pages.map((candidate, index) => (
          <a
            key={candidate.label}
            href={`#/${candidate.tabs[0].address}`}
            aria-current={candidate === page ? "page" : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => say("")}
          >
            <kbd>{index + 1}</kbd>
            {candidate.label}
          </a>
        ))}
      </nav>
      <main className="page">
        <Tabs key={page.label} label={page.label} tabs={page.tabs} current={tab} />
        {tab.draw(route)}
      </main>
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
