package expenses

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/vaibhav/splitouting-server/internal/ledger"
	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

const (
	maxTitle          = 80
	maxNote           = 500
	defaultChangePage = 200
	maxChangePage     = 500
	futureAllowance   = 48 * time.Hour
)

// Ids are made on the phone ("e_" expenses, "st_" settlements) so retries are idempotent.
var (
	expenseIDPattern    = regexp.MustCompile(`^e_[0-9A-Za-z]{8,40}$`)
	settlementIDPattern = regexp.MustCompile(`^st_[0-9A-Za-z]{8,40}$`)
	earliestDate        = time.Date(2000, 1, 1, 0, 0, 0, 0, time.UTC)
)

// Membership answers who the caller is in a group (the groups module provides it).
type Membership interface {
	// RequireMember returns the caller's member id, or a neutral 404 error.
	RequireMember(ctx context.Context, userID, groupID string) (string, error)
	// MemberIDs lists every member id of the group, removed ones included.
	MemberIDs(ctx context.Context, groupID string) (map[string]bool, error)
	// Covers lists who pays for members who aren't paying.
	Covers(ctx context.Context, groupID string) ([]ledger.Cover, error)
}

// ConflictError means the row changed since the phone last saw it. The handler answers 409
// with the server's copy so the person can choose which to keep.
type ConflictError struct {
	Expense    *Expense
	Settlement *Settlement
}

func (e *ConflictError) Error() string { return "version conflict" }

// Service holds the expense and settlement rules.
type Service struct {
	store   Store
	members Membership
	now     func() time.Time
}

// NewService wires the expenses service.
func NewService(store Store, members Membership) *Service {
	return &Service{store: store, members: members, now: time.Now}
}

// ExpenseInput is what the phone sends. Server-owned fields (version, server_seq, created
// by, timestamps) are not in it, so the decoder rejects them.
type ExpenseInput struct {
	Kind        Kind             `json:"kind"`
	Title       string           `json:"title"`
	Category    string           `json:"category"`
	AmountPaise int64            `json:"amountPaise"`
	SplitMethod ledger.Method    `json:"splitMethod"`
	SpentAt     time.Time        `json:"spentAt"`
	Note        string           `json:"note"`
	Payers      []ledger.Portion `json:"payers"` // member + amount
	Parts       []ledger.Portion `json:"parts"`  // member + weight; shares are computed here
	// BaseVersion is the version the edit started from; 0 creates.
	BaseVersion int64 `json:"baseVersion"`
}

// PutExpense creates or updates an expense by its phone-made id. Creating twice with the
// same content returns the stored copy (created=false); any other clash is a ConflictError.
func (s *Service) PutExpense(ctx context.Context, userID, groupID, id string, in ExpenseInput) (Expense, bool, error) {
	if !expenseIDPattern.MatchString(id) {
		return Expense{}, false, httpx.BadRequest("Invalid expense id.")
	}
	me, err := s.members.RequireMember(ctx, userID, groupID)
	if err != nil {
		return Expense{}, false, err
	}
	// Existence and privacy first: someone who may not see the expense learns nothing,
	// not even through a validation message.
	existing, err := s.store.GetExpense(ctx, id)
	found := err == nil
	switch {
	case errors.Is(err, ErrNotFound):
		if in.BaseVersion != 0 {
			return Expense{}, false, httpx.ErrNotFound
		}
	case err != nil:
		return Expense{}, false, err
	case !visibleTo(existing, groupID, me):
		return Expense{}, false, httpx.ErrNotFound
	}
	candidate, err := s.buildExpense(ctx, me, groupID, id, in)
	if err != nil {
		return Expense{}, false, err
	}
	if !found {
		created, err := s.store.InsertExpense(ctx, candidate)
		return created, true, err
	}
	if in.BaseVersion == 0 {
		if !existing.Deleted && sameExpense(existing, candidate) {
			return existing, false, nil // a retried create: idempotent
		}
		return Expense{}, false, &ConflictError{Expense: &existing}
	}
	if existing.Deleted || existing.Version != in.BaseVersion {
		return Expense{}, false, &ConflictError{Expense: &existing}
	}
	candidate.CreatedByMember = existing.CreatedByMember
	candidate.CreatedAt = existing.CreatedAt
	candidate.Version = existing.Version + 1
	updated, err := s.store.UpdateExpense(ctx, candidate)
	if errors.Is(err, ErrVersionChanged) {
		return s.conflictExpense(ctx, id)
	}
	return updated, false, err
}

// DeleteExpense soft-deletes an expense if the phone saw its latest version.
func (s *Service) DeleteExpense(ctx context.Context, userID, groupID, id string, version int64) (Expense, error) {
	me, err := s.members.RequireMember(ctx, userID, groupID)
	if err != nil {
		return Expense{}, err
	}
	existing, err := s.store.GetExpense(ctx, id)
	if errors.Is(err, ErrNotFound) || (err == nil && !visibleTo(existing, groupID, me)) {
		return Expense{}, httpx.ErrNotFound
	}
	if err != nil {
		return Expense{}, err
	}
	if existing.Deleted {
		return existing, nil // deleting twice is fine
	}
	if existing.Version != version {
		return Expense{}, &ConflictError{Expense: &existing}
	}
	deleted, err := s.store.DeleteExpense(ctx, id, version, s.now().UTC())
	if errors.Is(err, ErrVersionChanged) {
		e, _, cerr := s.conflictExpense(ctx, id)
		return e, cerr
	}
	return deleted, err
}

func (s *Service) conflictExpense(ctx context.Context, id string) (Expense, bool, error) {
	latest, err := s.store.GetExpense(ctx, id)
	if err != nil {
		return Expense{}, false, err
	}
	return Expense{}, false, &ConflictError{Expense: &latest}
}

// buildExpense validates the input and computes the shares with the ledger rules.
func (s *Service) buildExpense(ctx context.Context, me, groupID, id string, in ExpenseInput) (Expense, error) {
	title, err := cleanText(in.Title, maxTitle, "Title", true)
	if err != nil {
		return Expense{}, err
	}
	note, err := cleanText(in.Note, maxNote, "Note", false)
	if err != nil {
		return Expense{}, err
	}
	if !Categories[in.Category] {
		return Expense{}, httpx.BadRequest("Unknown category.")
	}
	if err := s.checkTime(in.SpentAt, "Date"); err != nil {
		return Expense{}, err
	}
	switch in.Kind {
	case KindShared:
	case KindPersonal:
		if !onlyMember(in.Payers, me) || !onlyMember(in.Parts, me) {
			return Expense{}, httpx.BadRequest("A personal expense is paid by you and only yours.")
		}
	default:
		return Expense{}, httpx.BadRequest("Kind must be shared or personal.")
	}
	members, err := s.members.MemberIDs(ctx, groupID)
	if err != nil {
		return Expense{}, err
	}
	for _, p := range append(append([]ledger.Portion{}, in.Payers...), in.Parts...) {
		if !members[p.Member] {
			return Expense{}, httpx.BadRequest("Everyone in an expense must be in this group.")
		}
	}
	if err := ledger.CheckPayers(in.AmountPaise, in.Payers); err != nil {
		return Expense{}, ruleError(err)
	}
	payers := make([]ledger.Portion, len(in.Payers))
	for i, p := range in.Payers {
		payers[i] = ledger.Portion{Member: p.Member, Amount: p.Amount}
	}
	// Stored in member order, so a retried create compares equal to what was stored.
	sort.Slice(payers, func(i, j int) bool { return payers[i].Member < payers[j].Member })
	shares, err := ledger.Split(in.AmountPaise, in.SplitMethod, in.Parts, in.Payers[0].Member)
	if err != nil {
		return Expense{}, ruleError(err)
	}
	now := s.now().UTC()
	return Expense{
		ID: id, GroupID: groupID, Kind: in.Kind, Title: title, Category: in.Category,
		AmountPaise: in.AmountPaise, SplitMethod: in.SplitMethod, SpentAt: in.SpentAt.UTC(),
		Note: note, Payers: payers, Shares: shares, CreatedByMember: me, Version: 1,
		CreatedAt: now, UpdatedAt: now,
	}, nil
}

// SettlementInput is a payment the phone records.
type SettlementInput struct {
	FromMember  string    `json:"fromMember"`
	ToMember    string    `json:"toMember"`
	AmountPaise int64     `json:"amountPaise"`
	PaidAt      time.Time `json:"paidAt"`
	Note        string    `json:"note"`
	BaseVersion int64     `json:"baseVersion"`
}

// PutSettlement records or edits a payment. Only the two people in it may record it.
func (s *Service) PutSettlement(ctx context.Context, userID, groupID, id string, in SettlementInput) (Settlement, bool, error) {
	if !settlementIDPattern.MatchString(id) {
		return Settlement{}, false, httpx.BadRequest("Invalid payment id.")
	}
	me, err := s.members.RequireMember(ctx, userID, groupID)
	if err != nil {
		return Settlement{}, false, err
	}
	existing, err := s.store.GetSettlement(ctx, id)
	found := err == nil
	switch {
	case errors.Is(err, ErrNotFound):
		if in.BaseVersion != 0 {
			return Settlement{}, false, httpx.ErrNotFound
		}
	case err != nil:
		return Settlement{}, false, err
	case existing.GroupID != groupID:
		return Settlement{}, false, httpx.ErrNotFound
	}
	candidate, err := s.buildSettlement(ctx, me, groupID, id, in)
	if err != nil {
		return Settlement{}, false, err
	}
	if !found {
		created, err := s.store.InsertSettlement(ctx, candidate)
		return created, true, err
	}
	if in.BaseVersion == 0 {
		if !existing.Deleted && sameSettlement(existing, candidate) {
			return existing, false, nil
		}
		return Settlement{}, false, &ConflictError{Settlement: &existing}
	}
	if existing.Deleted || existing.Version != in.BaseVersion {
		return Settlement{}, false, &ConflictError{Settlement: &existing}
	}
	candidate.CreatedByMember = existing.CreatedByMember
	candidate.CreatedAt = existing.CreatedAt
	candidate.Version = existing.Version + 1
	updated, err := s.store.UpdateSettlement(ctx, candidate)
	if errors.Is(err, ErrVersionChanged) {
		latest, gerr := s.store.GetSettlement(ctx, id)
		if gerr != nil {
			return Settlement{}, false, gerr
		}
		return Settlement{}, false, &ConflictError{Settlement: &latest}
	}
	return updated, false, err
}

// DeleteSettlement removes a recorded payment (one of its two people only).
func (s *Service) DeleteSettlement(ctx context.Context, userID, groupID, id string, version int64) (Settlement, error) {
	me, err := s.members.RequireMember(ctx, userID, groupID)
	if err != nil {
		return Settlement{}, err
	}
	existing, err := s.store.GetSettlement(ctx, id)
	if errors.Is(err, ErrNotFound) || (err == nil && existing.GroupID != groupID) {
		return Settlement{}, httpx.ErrNotFound
	}
	if err != nil {
		return Settlement{}, err
	}
	if existing.FromMember != me && existing.ToMember != me {
		return Settlement{}, httpx.ErrForbidden
	}
	if existing.Deleted {
		return existing, nil
	}
	if existing.Version != version {
		return Settlement{}, &ConflictError{Settlement: &existing}
	}
	deleted, err := s.store.DeleteSettlement(ctx, id, version, s.now().UTC())
	if errors.Is(err, ErrVersionChanged) {
		latest, gerr := s.store.GetSettlement(ctx, id)
		if gerr != nil {
			return Settlement{}, gerr
		}
		return Settlement{}, &ConflictError{Settlement: &latest}
	}
	return deleted, err
}

func (s *Service) buildSettlement(ctx context.Context, me, groupID, id string, in SettlementInput) (Settlement, error) {
	note, err := cleanText(in.Note, maxNote, "Note", false)
	if err != nil {
		return Settlement{}, err
	}
	if err := s.checkTime(in.PaidAt, "Payment date"); err != nil {
		return Settlement{}, err
	}
	members, err := s.members.MemberIDs(ctx, groupID)
	if err != nil {
		return Settlement{}, err
	}
	if err := ledger.CheckSettlement(ledger.Settlement{From: in.FromMember, To: in.ToMember,
		Amount: in.AmountPaise}, members); err != nil {
		return Settlement{}, ruleError(err)
	}
	if in.FromMember != me && in.ToMember != me {
		return Settlement{}, httpx.BadRequest("Only the payer or the person paid can record a payment.")
	}
	now := s.now().UTC()
	return Settlement{ID: id, GroupID: groupID, FromMember: in.FromMember, ToMember: in.ToMember,
		AmountPaise: in.AmountPaise, PaidAt: in.PaidAt.UTC(), Note: note, CreatedByMember: me,
		Version: 1, CreatedAt: now, UpdatedAt: now}, nil
}

// Changes returns what changed in the group after `after`, oldest first.
func (s *Service) Changes(ctx context.Context, userID, groupID string, after int64, limit int) (Changes, error) {
	me, err := s.members.RequireMember(ctx, userID, groupID)
	if err != nil {
		return Changes{}, err
	}
	if after < 0 {
		return Changes{}, httpx.BadRequest("Invalid cursor.")
	}
	if limit <= 0 {
		limit = defaultChangePage
	}
	limit = min(limit, maxChangePage)
	exps, sets, err := s.store.Changes(ctx, groupID, me, after, limit+1)
	if err != nil {
		return Changes{}, err
	}
	return mergeChanges(exps, sets, after, limit), nil
}

// mergeChanges keeps the first `limit` rows by server_seq across both kinds, so a page never
// skips a row: the cursor is the last sequence returned.
func mergeChanges(exps []Expense, sets []Settlement, after int64, limit int) Changes {
	type row struct {
		seq int64
		exp *Expense
		set *Settlement
	}
	rows := make([]row, 0, len(exps)+len(sets))
	for i := range exps {
		rows = append(rows, row{seq: exps[i].ServerSeq, exp: &exps[i]})
	}
	for i := range sets {
		rows = append(rows, row{seq: sets[i].ServerSeq, set: &sets[i]})
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].seq < rows[j].seq })
	out := Changes{Expenses: []Expense{}, Settlements: []Settlement{}, Cursor: after}
	if len(rows) > limit {
		rows = rows[:limit]
		out.HasMore = true
	}
	for _, r := range rows {
		if r.exp != nil {
			out.Expenses = append(out.Expenses, *r.exp)
		} else {
			out.Settlements = append(out.Settlements, *r.set)
		}
		out.Cursor = r.seq
	}
	return out
}

// Balances returns each member's position and the settle-up plan.
func (s *Service) Balances(ctx context.Context, userID, groupID string) (Balances, error) {
	if _, err := s.members.RequireMember(ctx, userID, groupID); err != nil {
		return Balances{}, err
	}
	members, err := s.members.MemberIDs(ctx, groupID)
	if err != nil {
		return Balances{}, err
	}
	totals, err := s.store.Totals(ctx, groupID)
	if err != nil {
		return Balances{}, err
	}
	byMember := make(map[string]int64, len(members))
	for id := range members {
		byMember[id] = 0
	}
	for _, t := range totals {
		byMember[t.MemberID] = ledger.Net(t.PaidPaise, t.SharePaise, t.SentPaise, t.ReceivedPaise)
	}
	moved, err := s.coverTransfers(ctx, groupID)
	if err != nil {
		return Balances{}, err
	}
	for _, t := range moved {
		byMember[t.From] += t.Amount
		byMember[t.To] -= t.Amount
	}
	ids := make([]string, 0, len(byMember))
	for id := range byMember {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	out := Balances{Balances: make([]MemberBalance, 0, len(ids)), Plan: ledger.SettlePlan(byMember)}
	for _, id := range ids {
		out.Balances = append(out.Balances, MemberBalance{MemberID: id, BalancePaise: byMember[id]})
	}
	if out.Plan == nil {
		out.Plan = []ledger.Transfer{}
	}
	return out, nil
}

// coverTransfers works out what covering moves in this group (nothing when nobody is covered).
func (s *Service) coverTransfers(ctx context.Context, groupID string) ([]ledger.Transfer, error) {
	covers, err := s.members.Covers(ctx, groupID)
	if err != nil || len(covers) == 0 {
		return nil, err
	}
	covered := make([]string, len(covers))
	for i, c := range covers {
		covered[i] = c.Member
	}
	bills, err := s.store.SharedBillsOf(ctx, groupID, covered)
	if err != nil {
		return nil, err
	}
	return ledger.CoverTransfers(covers, bills), nil
}

// ErasePersonal removes the personal expenses of a deleted account's members.
func (s *Service) ErasePersonal(ctx context.Context, memberIDs []string) error {
	if len(memberIDs) == 0 {
		return nil
	}
	return s.store.DeletePersonalOf(ctx, memberIDs)
}

func (s *Service) checkTime(t time.Time, label string) error {
	if t.Before(earliestDate) || t.After(s.now().Add(futureAllowance)) {
		return httpx.BadRequest(label + " is out of range.")
	}
	return nil
}

// visibleTo: the expense is in this group, and a personal one belongs to the caller.
func visibleTo(e Expense, groupID, me string) bool {
	return e.GroupID == groupID && (e.Kind != KindPersonal || e.CreatedByMember == me)
}

func onlyMember(portions []ledger.Portion, me string) bool {
	return len(portions) == 1 && portions[0].Member == me
}

func sameExpense(a, b Expense) bool {
	return a.Kind == b.Kind && a.Title == b.Title && a.Category == b.Category &&
		a.AmountPaise == b.AmountPaise && a.SplitMethod == b.SplitMethod &&
		a.SpentAt.Equal(b.SpentAt) && a.Note == b.Note &&
		reflect.DeepEqual(a.Payers, b.Payers) && reflect.DeepEqual(a.Shares, b.Shares)
}

func sameSettlement(a, b Settlement) bool {
	return a.FromMember == b.FromMember && a.ToMember == b.ToMember &&
		a.AmountPaise == b.AmountPaise && a.PaidAt.Equal(b.PaidAt) && a.Note == b.Note
}

// ruleError turns a ledger rule failure into a 400 the person can read.
func ruleError(err error) error {
	return &httpx.APIError{Status: http.StatusBadRequest, Code: "invalid_amounts", Message: err.Error()}
}

func cleanText(raw string, maxLen int, label string, required bool) (string, error) {
	text := strings.TrimSpace(raw)
	if required && text == "" {
		return "", httpx.BadRequest(label + " can't be empty.")
	}
	if utf8.RuneCountInString(text) > maxLen {
		return "", httpx.BadRequest(label + " is too long.")
	}
	for _, r := range text {
		if unicode.IsControl(r) && r != '\n' {
			return "", httpx.BadRequest(label + " has characters that aren't allowed.")
		}
	}
	return text, nil
}
