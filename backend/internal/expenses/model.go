// Package expenses stores expenses and settlements, enforces their rules (amounts add up,
// only group members, versions, personal privacy), serves the change feed phones sync from,
// and computes balances with the ledger rules.
package expenses

import (
	"context"
	"errors"
	"time"

	"github.com/vaibhav/splitouting-server/internal/ledger"
)

// Kind says whether an expense is split with the group or is the owner's alone.
type Kind string

const (
	KindShared   Kind = "shared"
	KindPersonal Kind = "personal"
)

// Categories a person can pick. Spending insights group by these.
var Categories = map[string]bool{
	"travel": true, "local_transport": true, "stay": true, "food": true, "snacks": true,
	"sightseeing": true, "adventure": true, "shopping": true, "entertainment": true,
	"religious": true, "fuel": true, "fees": true, "drinks": true, "other": true,
}

// Expense is one bill. Payers and Shares always add up to AmountPaise.
type Expense struct {
	ID              string           `json:"id"`
	GroupID         string           `json:"groupId"`
	Kind            Kind             `json:"kind"`
	Title           string           `json:"title"`
	Category        string           `json:"category"`
	AmountPaise     int64            `json:"amountPaise"`
	SplitMethod     ledger.Method    `json:"splitMethod"`
	SpentAt         time.Time        `json:"spentAt"`
	Note            string           `json:"note"`
	Payers          []ledger.Portion `json:"payers"`
	Shares          []ledger.Portion `json:"shares"`
	CreatedByMember string           `json:"createdByMember"`
	Version         int64            `json:"version"`
	ServerSeq       int64            `json:"serverSeq"`
	CreatedAt       time.Time        `json:"createdAt"`
	UpdatedAt       time.Time        `json:"updatedAt"`
	Deleted         bool             `json:"deleted"`
}

// Settlement is a payment one member made to another outside the app.
type Settlement struct {
	ID              string    `json:"id"`
	GroupID         string    `json:"groupId"`
	FromMember      string    `json:"fromMember"`
	ToMember        string    `json:"toMember"`
	AmountPaise     int64     `json:"amountPaise"`
	PaidAt          time.Time `json:"paidAt"`
	Note            string    `json:"note"`
	CreatedByMember string    `json:"createdByMember"`
	Version         int64     `json:"version"`
	ServerSeq       int64     `json:"serverSeq"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`
	Deleted         bool      `json:"deleted"`
}

// Changes is one page of the change feed: everything changed after a cursor, in order.
type Changes struct {
	Expenses    []Expense    `json:"expenses"`
	Settlements []Settlement `json:"settlements"`
	// Cursor to ask from next time (the highest server_seq returned, or the one asked for).
	Cursor  int64 `json:"cursor"`
	HasMore bool  `json:"hasMore"`
}

// MemberBalance is one member's position: positive gets money back, negative owes.
type MemberBalance struct {
	MemberID     string `json:"memberId"`
	BalancePaise int64  `json:"balancePaise"`
}

// Balances is a group's positions and the settle-up plan.
type Balances struct {
	Balances []MemberBalance   `json:"balances"`
	Plan     []ledger.Transfer `json:"plan"`
}

// Totals is what one member paid and was charged across a group's shared expenses, plus the
// settlements they sent and received. Balances are computed from these.
type Totals struct {
	MemberID      string
	PaidPaise     int64
	SharePaise    int64
	SentPaise     int64
	ReceivedPaise int64
}

// ErrNotFound is returned by the store when a row does not exist.
var ErrNotFound = errors.New("not found")

// ErrVersionChanged is returned by the store when a row's version moved under an update.
var ErrVersionChanged = errors.New("version changed")

// Store persists expenses and settlements.
type Store interface {
	// GetExpense reads an expense by id in any group (the service checks the group).
	GetExpense(ctx context.Context, id string) (Expense, error)
	InsertExpense(ctx context.Context, e Expense) (Expense, error)
	// UpdateExpense replaces the expense if its stored version is still e.Version-1.
	UpdateExpense(ctx context.Context, e Expense) (Expense, error)
	// DeleteExpense soft-deletes it if its version is still `version`; returns the new row.
	DeleteExpense(ctx context.Context, id string, version int64, at time.Time) (Expense, error)

	GetSettlement(ctx context.Context, id string) (Settlement, error)
	InsertSettlement(ctx context.Context, s Settlement) (Settlement, error)
	UpdateSettlement(ctx context.Context, s Settlement) (Settlement, error)
	DeleteSettlement(ctx context.Context, id string, version int64, at time.Time) (Settlement, error)

	// Changes returns rows of the group with server_seq > after, oldest first, at most
	// limit of each. Personal expenses are only included for viewerMember.
	Changes(ctx context.Context, groupID, viewerMember string, after int64, limit int) ([]Expense, []Settlement, error)
	// Totals sums every member's paid, share, sent and received paise (deleted rows and
	// personal expenses excluded).
	Totals(ctx context.Context, groupID string) ([]Totals, error)
	// SharedBillsOf returns the live shared expenses any of these members has a part in, with
	// only their shares: what covering someone is worked out from.
	SharedBillsOf(ctx context.Context, groupID string, memberIDs []string) ([]ledger.CoverBill, error)
	// DeletePersonalOf erases (hard delete) the personal expenses of these members.
	DeletePersonalOf(ctx context.Context, memberIDs []string) error
}
