export type Environment = "stage" | "prod";

export type AccountKind = "bank" | "cash" | "credit_card";

export type Account = {
  id: number;
  name: string;
  kind: AccountKind;
  openingBalance: number;
  openingDate: string;
  archived: boolean;
  balance: number;
  blocked: number;
};

export type CategoryKind = "expense" | "income";

export type Category = {
  id: number;
  name: string;
  kind: CategoryKind;
  code: string | null;
  archived: boolean;
};

export type TransactionKind =
  | "expense"
  | "income"
  | "transfer"
  | "adjustment"
  | "investment"
  | "loan";

export type Transaction = {
  id: number;
  kind: TransactionKind;
  date: string;
  amount: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  note: string;
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
};

export type TransactionPage = {
  items: Transaction[];
  total: number;
};

export type Salary = {
  id: number;
  effectiveFrom: string;
  amount: number;
  payday: number;
  accountId: number;
  accountName: string;
};

export type LoanKind = "lent" | "repaid";

export type LoanEntry = {
  id: number;
  borrowerId: number;
  kind: LoanKind;
  date: string;
  amount: number;
  accountId: number | null;
  accountName: string | null;
  note: string;
  outstanding: number;
};

export type Borrower = {
  id: number;
  name: string;
  lent: number;
  repaid: number;
  outstanding: number;
  entries: LoanEntry[];
};

export type InstrumentKind = "stock" | "mutual_fund";

export type Instrument = {
  id: number;
  kind: InstrumentKind;
  name: string;
};

export type Holding = {
  instrumentId: number;
  kind: InstrumentKind;
  name: string;
  quantity: string;
  cost: number;
  price: string | null;
  priceDate: string | null;
  value: number;
  unrealised: number;
  realised: number;
};

export type TradeSide = "buy" | "sell";

export type Trade = {
  id: number;
  instrumentId: number;
  kind: InstrumentKind;
  name: string;
  side: TradeSide;
  date: string;
  quantity: string;
  price: string;
  charges: number;
  amount: number;
  accountId: number | null;
  accountName: string | null;
  note: string;
  fromIpo: boolean;
  fromSip: boolean;
};

export type Sip = {
  id: number;
  instrumentId: number;
  name: string;
  accountId: number;
  accountName: string;
  amount: number;
  day: number;
  startDate: string;
  endDate: string | null;
};

export type Instalment = {
  id: number;
  sipId: number;
  name: string;
  accountName: string;
  month: string;
  dueDate: string;
  amount: number;
  skipped: boolean;
};

export type Ipo = {
  id: number;
  name: string;
  accountId: number;
  accountName: string;
  appliedOn: string;
  quantity: number;
  price: string;
  amount: number;
  status: "applied" | "allotted" | "released";
  resolvedOn: string | null;
  allottedQuantity: string | null;
  allottedAmount: number | null;
  note: string;
};

export type OptionPosition = {
  id: number;
  underlying: string;
  optionType: "call" | "put";
  side: "bought" | "written";
  strike: string;
  expiry: string;
  lotSize: number;
  lots: number;
  quantity: number;
  openedOn: string;
  openPremium: string;
  openCharges: number;
  outcome: "squared_off" | "expired" | null;
  closedOn: string | null;
  closePremium: string | null;
  closeCharges: number;
  accountId: number | null;
  accountName: string | null;
  price: string | null;
  priceDate: string | null;
  value: number;
  profit: number;
  note: string;
};

export type CategoryTotal = {
  categoryId: number;
  name: string;
  amount: number;
};

export type DashboardData = {
  netWorth: number;
  accountsTotal: number;
  investmentsTotal: number;
  loansTotal: number;
  borrowers: number;
  income: number;
  spending: number;
  spendingByCategory: CategoryTotal[];
  accounts: Account[];
  recent: Transaction[];
  pendingInstalments: number;
  openIpos: number;
  expiredOptions: number;
};
