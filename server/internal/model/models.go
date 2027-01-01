package model

import (
	"time"

	"github.com/shopspring/decimal"
)

const (
	KindExpense     = "expense"
	KindIncome      = "income"
	KindTransfer    = "transfer"
	KindAdjustment  = "adjustment"
	KindInvestment  = "investment"
	KindLoan        = "loan"
	KindCardPayment = "card_payment"

	LoanLent   = "lent"
	LoanRepaid = "repaid"

	CategorySalary = "salary"

	InstrumentStock      = "stock"
	InstrumentMutualFund = "mutual_fund"

	SideBuy  = "buy"
	SideSell = "sell"

	IpoApplied  = "applied"
	IpoAllotted = "allotted"
	IpoReleased = "released"

	OptionCall = "call"
	OptionPut  = "put"

	OptionBought  = "bought"
	OptionWritten = "written"

	OutcomeSquaredOff = "squared_off"
	OutcomeExpired    = "expired"
)

type Account struct {
	ID             int64     `json:"id"`
	Name           string    `json:"name"`
	OpeningBalance int64     `json:"openingBalance"`
	OpeningDate    Date      `json:"openingDate"`
	Archived       bool      `json:"archived"`
	CreatedAt      time.Time `json:"-"`
}

type Wallet struct {
	ID             int64     `json:"id"`
	Name           string    `json:"name"`
	OpeningBalance int64     `json:"openingBalance"`
	OpeningDate    Date      `json:"openingDate"`
	CreatedAt      time.Time `json:"-"`
}

type Category struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Kind      string    `json:"kind"`
	Code      *string   `json:"code"`
	Archived  bool      `json:"archived"`
	CreatedAt time.Time `json:"-"`
}

type Transaction struct {
	ID          int64     `json:"id"`
	Kind        string    `json:"kind"`
	Date        Date      `json:"date"`
	Amount      int64     `json:"amount"`
	AccountID   *int64    `json:"accountId"`
	WalletID    *int64    `json:"walletId"`
	ToAccountID *int64    `json:"toAccountId"`
	ToWalletID  *int64    `json:"toWalletId"`
	CategoryID  *int64    `json:"categoryId"`
	BillID      *int64    `json:"billId"`
	Note        string    `json:"note"`
	CreatedAt   time.Time `json:"-"`
}

type Card struct {
	ID           int64     `json:"id"`
	Name         string    `json:"name"`
	StatementDay int       `json:"statementDay"`
	DueDay       int       `json:"dueDay"`
	OpeningDate  Date      `json:"openingDate"`
	Archived     bool      `json:"archived"`
	CreatedAt    time.Time `json:"-"`
}

type CardBill struct {
	ID            int64     `json:"id"`
	CardID        int64     `json:"cardId"`
	StatementDate Date      `json:"statementDate"`
	DueDate       Date      `json:"dueDate"`
	OpeningAmount int64     `json:"openingAmount"`
	CreatedAt     time.Time `json:"-"`
}

type Salary struct {
	ID            int64     `json:"id"`
	EffectiveFrom Date      `json:"effectiveFrom"`
	Amount        int64     `json:"amount"`
	Payday        int       `json:"payday"`
	AccountID     int64     `json:"accountId"`
	CreatedAt     time.Time `json:"-"`
}

type SalaryPosting struct {
	Month         Date `gorm:"primaryKey"`
	TransactionID *int64
}

type Borrower struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"-"`
}

type LoanEntry struct {
	ID            int64     `json:"id"`
	BorrowerID    int64     `json:"borrowerId"`
	Kind          string    `json:"kind"`
	Date          Date      `json:"date"`
	Amount        int64     `json:"amount"`
	AccountID     *int64    `json:"accountId"`
	WalletID      *int64    `json:"walletId"`
	TransactionID *int64    `json:"-"`
	Note          string    `json:"note"`
	CreatedAt     time.Time `json:"-"`
}

type Instrument struct {
	ID        int64     `json:"id"`
	Kind      string    `json:"kind"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"-"`
}

type Trade struct {
	ID            int64           `json:"id"`
	InstrumentID  int64           `json:"instrumentId"`
	Side          string          `json:"side"`
	Date          Date            `json:"date"`
	Quantity      decimal.Decimal `json:"quantity"`
	Price         decimal.Decimal `json:"price"`
	Charges       int64           `json:"charges"`
	Amount        int64           `json:"amount"`
	AccountID     *int64          `json:"accountId"`
	TransactionID *int64          `json:"-"`
	Note          string          `json:"note"`
	CreatedAt     time.Time       `json:"-"`
}

type Sip struct {
	ID           int64     `json:"id"`
	InstrumentID int64     `json:"instrumentId"`
	AccountID    int64     `json:"accountId"`
	Amount       int64     `json:"amount"`
	Day          int       `json:"day"`
	StartDate    Date      `json:"startDate"`
	EndDate      *Date     `json:"endDate"`
	CreatedAt    time.Time `json:"-"`
}

type SipInstalment struct {
	ID      int64  `json:"id"`
	SipID   int64  `json:"sipId"`
	Month   Date   `json:"month"`
	DueDate Date   `json:"dueDate"`
	Skipped bool   `json:"skipped"`
	TradeID *int64 `json:"tradeId"`
}

type Ipo struct {
	ID         int64           `json:"id"`
	Name       string          `json:"name"`
	AccountID  int64           `json:"accountId"`
	AppliedOn  Date            `json:"appliedOn"`
	Quantity   int64           `json:"quantity"`
	Price      decimal.Decimal `json:"price"`
	Amount     int64           `json:"amount"`
	Status     string          `json:"status"`
	ResolvedOn *Date           `json:"resolvedOn"`
	TradeID    *int64          `json:"-"`
	Note       string          `json:"note"`
	CreatedAt  time.Time       `json:"-"`
}

type OptionPosition struct {
	ID                 int64            `json:"id"`
	Underlying         string           `json:"underlying"`
	OptionType         string           `json:"optionType"`
	Side               string           `json:"side"`
	Strike             decimal.Decimal  `json:"strike"`
	Expiry             Date             `json:"expiry"`
	LotSize            int64            `json:"lotSize"`
	Lots               int64            `json:"lots"`
	OpenedOn           Date             `json:"openedOn"`
	OpenPremium        decimal.Decimal  `json:"openPremium"`
	OpenCharges        int64            `json:"openCharges"`
	Outcome            *string          `json:"outcome"`
	ClosedOn           *Date            `json:"closedOn"`
	ClosePremium       *decimal.Decimal `json:"closePremium"`
	CloseCharges       int64            `json:"closeCharges"`
	AccountID          *int64           `json:"accountId"`
	OpenTransactionID  *int64           `json:"-"`
	CloseTransactionID *int64           `json:"-"`
	Note               string           `json:"note"`
	CreatedAt          time.Time        `json:"-"`
}
