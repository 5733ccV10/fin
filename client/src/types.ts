export type Environment = "stage" | "prod";

export type Account = {
  id: number;
  name: string;
  openingBalance: number;
  openingDate: string;
  archived: boolean;
  balance: number;
  blocked: number;
};

export type WalletKind = "cash" | "broker";

export type Wallet = {
  id: number;
  kind: WalletKind;
  name: string;
  openingBalance: number;
  openingDate: string;
  balance: number;
};

export type BillStatus = "open" | "unpaid" | "part_paid" | "overdue" | "paid" | "overpaid";

export type Bill = {
  id: number;
  cardId: number;
  statementDate: string;
  dueDate: string;
  openingAmount: number;
  total: number;
  paid: number;
  left: number;
  opening: boolean;
  status: BillStatus;
};

export type Card = {
  id: number;
  name: string;
  statementDay: number;
  dueDay: number;
  openingDate: string;
  archived: boolean;
  owed: number;
  bills: Bill[];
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
  | "loan"
  | "card_payment";

export type Transaction = {
  id: number;
  kind: TransactionKind;
  date: string;
  amount: number;
  accountId: number | null;
  walletId: number | null;
  toAccountId: number | null;
  toWalletId: number | null;
  categoryId: number | null;
  billId: number | null;
  spreadMonths: number;
  note: string;
  accountName: string | null;
  walletName: string | null;
  walletKind: WalletKind | null;
  toAccountName: string | null;
  toWalletName: string | null;
  categoryName: string | null;
  cardId: number | null;
  cardName: string | null;
  statementDate: string | null;
};

export type TransactionPage = {
  items: Transaction[];
  total: number;
};

export type DeletionKind =
  | "account"
  | "wallet"
  | "card"
  | "category"
  | "transaction"
  | "salary"
  | "recurring"
  | "loan"
  | "trade"
  | "sip"
  | "ipo"
  | "option";

export type Deletion = {
  id: number;
  kind: DeletionKind;
  label: string;
  date: string | null;
  amount: number | null;
  deletedAt: string;
};

export type Salary = {
  id: number;
  effectiveFrom: string;
  amount: number;
  payday: number;
  accountId: number;
  accountName: string;
};

export type RecurringBill = {
  id: number;
  name: string;
  amount: number;
  months: number;
  spread: boolean;
  startDate: string;
  endDate: string | null;
  automatic: boolean;
  categoryId: number;
  categoryName: string;
  accountId: number | null;
  walletId: number | null;
  cardId: number | null;
  accountName: string | null;
  walletName: string | null;
  cardName: string | null;
  nextDue: string | null;
};

export type RecurringDue = {
  id: number;
  recurringId: number;
  month: string;
  dueDate: string;
  skipped: boolean;
  name: string;
  categoryName: string;
  amount: number;
  accountId: number | null;
  walletId: number | null;
  cardId: number | null;
};

export type TrendMonth = {
  month: string;
  tracked: boolean;
  accounts: number;
  wallets: number;
  stocks: number;
  mutualFunds: number;
  options: number;
  loans: number;
  cards: number;
  netWorth: number;
  income: number;
  spending: number;
};

export type LoanKind = "lent" | "repaid";

export type LoanEntry = {
  id: number;
  borrowerId: number;
  kind: LoanKind;
  date: string;
  amount: number;
  accountId: number | null;
  walletId: number | null;
  accountName: string | null;
  walletName: string | null;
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
  code: string | null;
  listingName: string | null;
};

export type Listing = {
  kind: InstrumentKind;
  code: string;
  name: string;
  date: string;
  price: string;
};

export type PriceSource = {
  kind: InstrumentKind;
  downloadedAt: string | null;
  problem: string;
};

export type Holding = {
  instrumentId: number;
  kind: InstrumentKind;
  name: string;
  code: string | null;
  listingName: string | null;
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
  opening: boolean;
  side: TradeSide;
  date: string;
  quantity: string;
  price: string;
  charges: number;
  amount: number;
  accountId: number | null;
  walletId: number | null;
  accountName: string | null;
  walletName: string | null;
  note: string;
  fromIpo: boolean;
  fromSip: boolean;
};

export type SipChange = { month: string; amount: number };

export type Sip = {
  id: number;
  instrumentId: number;
  name: string;
  accountId: number;
  accountName: string;
  amount: number;
  currentAmount: number;
  changes: SipChange[];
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
  walletId: number | null;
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
  walletsTotal: number;
  investmentsTotal: number;
  loansTotal: number;
  borrowers: number;
  cardsTotal: number;
  income: number;
  spending: number;
  spendingFromBefore: number;
  spendingByCategory: CategoryTotal[];
  accounts: Account[];
  wallets: Wallet[];
  recent: Transaction[];
  pendingDues: number;
  pendingInstalments: number;
  openIpos: number;
  expiredOptions: number;
};
