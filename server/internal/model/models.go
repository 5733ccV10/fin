package model

import (
	"time"

	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

const (
	KindExpense     = "expense"
	KindIncome      = "income"
	KindTransfer    = "transfer"
	KindAdjustment  = "adjustment"
	KindInvestment  = "investment"
	KindLoan        = "loan"
	KindCardPayment = "card_payment"

	WalletCash   = "cash"
	WalletBroker = "broker"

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

	DeletedAccount     = "account"
	DeletedWallet      = "wallet"
	DeletedCard        = "card"
	DeletedCategory    = "category"
	DeletedTransaction = "transaction"
	DeletedSalary      = "salary"
	DeletedRecurring   = "recurring"
	DeletedLoan        = "loan"
	DeletedTrade       = "trade"
	DeletedSip         = "sip"
	DeletedIpo         = "ipo"
	DeletedOption      = "option"
)

type SoftDelete struct {
	DeletedAt gorm.DeletedAt `json:"-"`
}

type Deletion struct {
	ID        int64     `json:"id"`
	Kind      string    `json:"kind"`
	Label     string    `json:"label"`
	Date      *Date     `json:"date"`
	Amount    *int64    `json:"amount"`
	DeletedAt time.Time `json:"deletedAt"`
}

type Account struct {
	ID             int64     `json:"id"`
	Name           string    `json:"name"`
	OpeningBalance int64     `json:"openingBalance"`
	OpeningDate    Date      `json:"openingDate"`
	Archived       bool      `json:"archived"`
	CreatedAt      time.Time `json:"-"`
	SoftDelete
}

type Wallet struct {
	ID             int64     `json:"id"`
	Kind           string    `json:"kind"`
	Name           string    `json:"name"`
	OpeningBalance int64     `json:"openingBalance"`
	OpeningDate    Date      `json:"openingDate"`
	CreatedAt      time.Time `json:"-"`
	SoftDelete
}

type Category struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Kind      string    `json:"kind"`
	Code      *string   `json:"code"`
	Archived  bool      `json:"archived"`
	CreatedAt time.Time `json:"-"`
	SoftDelete
}

type Transaction struct {
	ID           int64     `json:"id"`
	Kind         string    `json:"kind"`
	Date         Date      `json:"date"`
	Amount       int64     `json:"amount"`
	AccountID    *int64    `json:"accountId"`
	WalletID     *int64    `json:"walletId"`
	ToAccountID  *int64    `json:"toAccountId"`
	ToWalletID   *int64    `json:"toWalletId"`
	CategoryID   *int64    `json:"categoryId"`
	BillID       *int64    `json:"billId"`
	SpreadMonths int       `json:"spreadMonths" gorm:"default:1"`
	Note         string    `json:"note"`
	CreatedAt    time.Time `json:"-"`
	SoftDelete
}

type Card struct {
	ID           int64     `json:"id"`
	Name         string    `json:"name"`
	StatementDay int       `json:"statementDay"`
	DueDay       int       `json:"dueDay"`
	OpeningDate  Date      `json:"openingDate"`
	Archived     bool      `json:"archived"`
	CreatedAt    time.Time `json:"-"`
	SoftDelete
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
	SoftDelete
}

type SalaryPosting struct {
	Month         Date `gorm:"primaryKey"`
	TransactionID *int64
}

type RecurringBill struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	Amount     int64     `json:"amount"`
	Months     int       `json:"months"`
	Spread     bool      `json:"spread"`
	StartDate  Date      `json:"startDate"`
	EndDate    *Date     `json:"endDate"`
	Automatic  bool      `json:"automatic"`
	CategoryID int64     `json:"categoryId"`
	AccountID  *int64    `json:"accountId"`
	WalletID   *int64    `json:"walletId"`
	CardID     *int64    `json:"cardId"`
	CreatedAt  time.Time `json:"-"`
	SoftDelete
}

type RecurringDue struct {
	ID            int64  `json:"id"`
	RecurringID   int64  `json:"recurringId"`
	Month         Date   `json:"month"`
	DueDate       Date   `json:"dueDate"`
	Skipped       bool   `json:"skipped"`
	TransactionID *int64 `json:"-"`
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
	SoftDelete
}

type Instrument struct {
	ID        int64     `json:"id"`
	Kind      string    `json:"kind"`
	Name      string    `json:"name"`
	Code      *string   `json:"code"`
	CreatedAt time.Time `json:"-"`
}

type Listing struct {
	Kind  string          `json:"kind" gorm:"primaryKey"`
	Code  string          `json:"code" gorm:"primaryKey"`
	Name  string          `json:"name"`
	Date  Date            `json:"date"`
	Price decimal.Decimal `json:"price"`
}

type PriceDownload struct {
	Kind         string `gorm:"primaryKey"`
	DownloadedAt time.Time
}

type Trade struct {
	ID            int64           `json:"id"`
	InstrumentID  int64           `json:"instrumentId"`
	Opening       bool            `json:"opening"`
	Side          string          `json:"side"`
	Date          Date            `json:"date"`
	Quantity      decimal.Decimal `json:"quantity"`
	Price         decimal.Decimal `json:"price"`
	Charges       int64           `json:"charges"`
	Amount        int64           `json:"amount"`
	AccountID     *int64          `json:"accountId"`
	WalletID      *int64          `json:"walletId"`
	TransactionID *int64          `json:"-"`
	Note          string          `json:"note"`
	CreatedAt     time.Time       `json:"-"`
	SoftDelete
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
	SoftDelete
}

type SipChange struct {
	SipID  int64 `json:"-" gorm:"primaryKey"`
	Month  Date  `json:"month" gorm:"primaryKey"`
	Amount int64 `json:"amount"`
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
	SoftDelete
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
	WalletID           *int64           `json:"walletId"`
	OpenTransactionID  *int64           `json:"-"`
	CloseTransactionID *int64           `json:"-"`
	Note               string           `json:"note"`
	CreatedAt          time.Time        `json:"-"`
	SoftDelete
}
