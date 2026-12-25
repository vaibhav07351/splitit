package expenses

import (
	"context"
	"errors"
	"slices"
	"sort"
	"testing"
	"time"

	"github.com/vaibhav/splitouting-server/internal/ledger"
	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

// memStore is an in-memory Store with the same version and sequence rules as Postgres.
type memStore struct {
	seq         int64
	expenses    map[string]Expense
	settlements map[string]Settlement
}

func newMemStore() *memStore {
	return &memStore{expenses: map[string]Expense{}, settlements: map[string]Settlement{}}
}

func (m *memStore) next() int64 { m.seq++; return m.seq }

func (m *memStore) GetExpense(_ context.Context, id string) (Expense, error) {
	e, ok := m.expenses[id]
	if !ok {
		return Expense{}, ErrNotFound
	}
	return e, nil
}

func (m *memStore) InsertExpense(_ context.Context, e Expense) (Expense, error) {
	e.ServerSeq = m.next()
	m.expenses[e.ID] = e
	return e, nil
}

func (m *memStore) UpdateExpense(_ context.Context, e Expense) (Expense, error) {
	old, ok := m.expenses[e.ID]
	if !ok || old.Deleted || old.Version != e.Version-1 {
		return Expense{}, ErrVersionChanged
	}
	e.ServerSeq = m.next()
	m.expenses[e.ID] = e
	return e, nil
}

func (m *memStore) DeleteExpense(_ context.Context, id string, version int64, at time.Time) (Expense, error) {
	e, ok := m.expenses[id]
	if !ok || e.Deleted || e.Version != version {
		return Expense{}, ErrVersionChanged
	}
	e.Deleted, e.Version, e.UpdatedAt, e.ServerSeq = true, e.Version+1, at, m.next()
	m.expenses[id] = e
	return e, nil
}

func (m *memStore) GetSettlement(_ context.Context, id string) (Settlement, error) {
	s, ok := m.settlements[id]
	if !ok {
		return Settlement{}, ErrNotFound
	}
	return s, nil
}

func (m *memStore) InsertSettlement(_ context.Context, s Settlement) (Settlement, error) {
	s.ServerSeq = m.next()
	m.settlements[s.ID] = s
	return s, nil
}

func (m *memStore) UpdateSettlement(_ context.Context, s Settlement) (Settlement, error) {
	old, ok := m.settlements[s.ID]
	if !ok || old.Deleted || old.Version != s.Version-1 {
		return Settlement{}, ErrVersionChanged
	}
	s.ServerSeq = m.next()
	m.settlements[s.ID] = s
	return s, nil
}

func (m *memStore) DeleteSettlement(_ context.Context, id string, version int64, at time.Time) (Settlement, error) {
	s, ok := m.settlements[id]
	if !ok || s.Deleted || s.Version != version {
		return Settlement{}, ErrVersionChanged
	}
	s.Deleted, s.Version, s.UpdatedAt, s.ServerSeq = true, s.Version+1, at, m.next()
	m.settlements[id] = s
	return s, nil
}

func (m *memStore) Changes(_ context.Context, groupID, viewer string, after int64, limit int) ([]Expense, []Settlement, error) {
	var exps []Expense
	for _, e := range m.expenses {
		if e.GroupID == groupID && e.ServerSeq > after && (e.Kind == KindShared || e.CreatedByMember == viewer) {
			exps = append(exps, e)
		}
	}
	sort.Slice(exps, func(i, j int) bool { return exps[i].ServerSeq < exps[j].ServerSeq })
	var sets []Settlement
	for _, s := range m.settlements {
		if s.GroupID == groupID && s.ServerSeq > after {
			sets = append(sets, s)
		}
	}
	sort.Slice(sets, func(i, j int) bool { return sets[i].ServerSeq < sets[j].ServerSeq })
	return head(exps, limit), head(sets, limit), nil
}

func head[T any](list []T, n int) []T {
	if len(list) > n {
		return list[:n]
	}
	return list
}

func (m *memStore) Totals(_ context.Context, groupID string) ([]Totals, error) {
	sums := map[string]*Totals{}
	at := func(id string) *Totals {
		if sums[id] == nil {
			sums[id] = &Totals{MemberID: id}
		}
		return sums[id]
	}
	for _, e := range m.expenses {
		if e.GroupID != groupID || e.Deleted || e.Kind != KindShared {
			continue
		}
		for _, p := range e.Payers {
			at(p.Member).PaidPaise += p.Amount
		}
		for _, s := range e.Shares {
			at(s.Member).SharePaise += s.Amount
		}
	}
	for _, s := range m.settlements {
		if s.GroupID != groupID || s.Deleted {
			continue
		}
		at(s.FromMember).SentPaise += s.AmountPaise
		at(s.ToMember).ReceivedPaise += s.AmountPaise
	}
	var out []Totals
	for _, t := range sums {
		out = append(out, *t)
	}
	return out, nil
}

func (m *memStore) DeletePersonalOf(_ context.Context, memberIDs []string) error {
	for id, e := range m.expenses {
		for _, mid := range memberIDs {
			if e.Kind == KindPersonal && e.CreatedByMember == mid {
				delete(m.expenses, id)
			}
		}
	}
	return nil
}

func (m *memStore) SharedBillsOf(_ context.Context, groupID string, memberIDs []string) ([]ledger.CoverBill, error) {
	var out []ledger.CoverBill
	for _, e := range m.expenses {
		if e.GroupID != groupID || e.Deleted || e.Kind != KindShared {
			continue
		}
		bill := ledger.CoverBill{ID: e.ID, Category: e.Category}
		for _, s := range e.Shares {
			if slices.Contains(memberIDs, s.Member) {
				bill.Shares = append(bill.Shares, s)
			}
		}
		out = append(out, bill)
	}
	return out, nil
}

// trip is a membership fake: two groups, users mapped to member ids, and who is covered.
type trip struct{ covers []ledger.Cover }

var memberOf = map[string]map[string]string{ // group -> user -> member
	"g_nainital": {"u_vaibhav": "vaibhav", "u_vimal": "vimal", "u_ansh": "ansh", "u_singh": "singh"},
	"g_goa":      {"u_out": "goa_member"},
}

func (trip) RequireMember(_ context.Context, userID, groupID string) (string, error) {
	if id, ok := memberOf[groupID][userID]; ok {
		return id, nil
	}
	return "", httpx.ErrNotFound
}

func (trip) MemberIDs(_ context.Context, groupID string) (map[string]bool, error) {
	out := map[string]bool{}
	for _, id := range memberOf[groupID] {
		out[id] = true
	}
	return out, nil
}

func (t trip) Covers(context.Context, string) ([]ledger.Cover, error) { return t.covers, nil }

var spent = time.Date(2026, 12, 20, 13, 34, 0, 0, time.UTC)

func newTestService() (*Service, *memStore) {
	store := newMemStore()
	svc := NewService(store, trip{})
	svc.now = func() time.Time { return time.Date(2026, 12, 21, 9, 0, 0, 0, time.UTC) }
	return svc, store
}

// The running example: Vaibhav paid Rs 1,300 for the video, shared with Vimal.
func videoInput() ExpenseInput {
	return ExpenseInput{
		Kind: KindShared, Title: "Paragliding video + photos", Category: "adventure",
		AmountPaise: 130000, SplitMethod: ledger.MethodEqual, SpentAt: spent,
		Payers: []ledger.Portion{{Member: "vaibhav", Amount: 130000}},
		Parts:  []ledger.Portion{{Member: "vaibhav"}, {Member: "vimal"}},
	}
}

func equalSplit(title, category string, total int64, payer string, members ...string) ExpenseInput {
	parts := make([]ledger.Portion, len(members))
	for i, m := range members {
		parts[i] = ledger.Portion{Member: m}
	}
	return ExpenseInput{Kind: KindShared, Title: title, Category: category, AmountPaise: total,
		SplitMethod: ledger.MethodEqual, SpentAt: spent,
		Payers: []ledger.Portion{{Member: payer, Amount: total}}, Parts: parts}
}

func TestCreateExampleExpenseComputesShares(t *testing.T) {
	svc, _ := newTestService()
	e, created, err := svc.PutExpense(context.Background(), "u_vaibhav", "g_nainital", "e_video0001", videoInput())
	if err != nil || !created {
		t.Fatalf("create: %v created=%v", err, created)
	}
	if e.Version != 1 || e.CreatedByMember != "vaibhav" || e.ServerSeq == 0 {
		t.Fatalf("server fields: %+v", e)
	}
	if len(e.Shares) != 2 || e.Shares[0].Amount != 65000 || e.Shares[1].Amount != 65000 {
		t.Fatalf("shares = %+v, want Rs 650 each", e.Shares)
	}
}

func TestRetriedCreateIsIdempotent(t *testing.T) {
	svc, store := newTestService()
	ctx := context.Background()
	first, _, _ := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", videoInput())
	again, created, err := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", videoInput())
	if err != nil || created || again.ServerSeq != first.ServerSeq || len(store.expenses) != 1 {
		t.Fatalf("retry must return the stored copy: %v created=%v", err, created)
	}
	changed := videoInput()
	changed.AmountPaise, changed.Payers[0].Amount = 140000, 140000
	_, _, err = svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", changed)
	var conflict *ConflictError
	if !errors.As(err, &conflict) || conflict.Expense.AmountPaise != 130000 {
		t.Fatalf("a different create with the same id must conflict: %v", err)
	}
}

func TestEditNeedsTheLatestVersion(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	_, _, _ = svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", videoInput())
	edit := videoInput()
	edit.Title, edit.BaseVersion = "Video and photos", 1
	updated, created, err := svc.PutExpense(ctx, "u_vimal", "g_nainital", "e_video0001", edit)
	if err != nil || created || updated.Version != 2 || updated.CreatedByMember != "vaibhav" {
		t.Fatalf("edit: %v %+v", err, updated)
	}
	stale := videoInput()
	stale.Title, stale.BaseVersion = "Old phone edit", 1
	_, _, err = svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", stale)
	var conflict *ConflictError
	if !errors.As(err, &conflict) || conflict.Expense.Title != "Video and photos" {
		t.Fatalf("stale edit must get 409 with the server copy: %v", err)
	}
	if _, _, err := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_missing01", edit); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("editing a missing expense: %v", err)
	}
}

func TestDeleteIsVersionedAndRepeatable(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	_, _, _ = svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", videoInput())
	if _, err := svc.DeleteExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", 7); err == nil {
		t.Fatal("deleting with a stale version must conflict")
	}
	deleted, err := svc.DeleteExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", 1)
	if err != nil || !deleted.Deleted || deleted.Version != 2 {
		t.Fatalf("delete: %v %+v", err, deleted)
	}
	if again, err := svc.DeleteExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", 1); err != nil || !again.Deleted {
		t.Fatalf("deleting twice must be fine: %v", err)
	}
}

// IDOR: an outsider, or an expense id used through another group, gets a neutral 404.
func TestOtherGroupsCannotReachAnExpense(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	_, _, _ = svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", videoInput())
	if _, _, err := svc.PutExpense(ctx, "u_out", "g_nainital", "e_video0001", videoInput()); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider put: %v", err)
	}
	goa := ExpenseInput{Kind: KindShared, Title: "x", Category: "food", AmountPaise: 100,
		SplitMethod: ledger.MethodEqual, SpentAt: spent,
		Payers: []ledger.Portion{{Member: "goa_member", Amount: 100}},
		Parts:  []ledger.Portion{{Member: "goa_member"}}}
	if _, _, err := svc.PutExpense(ctx, "u_out", "g_goa", "e_video0001", goa); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("same id through another group: %v", err)
	}
	if _, err := svc.DeleteExpense(ctx, "u_out", "g_goa", "e_video0001", 1); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("delete through another group: %v", err)
	}
	if _, err := svc.Changes(ctx, "u_out", "g_nainital", 0, 0); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider changes: %v", err)
	}
	if _, err := svc.Balances(ctx, "u_out", "g_nainital"); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider balances: %v", err)
	}
}

func TestPersonalExpensesStayPrivate(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	bracelet := ExpenseInput{Kind: KindPersonal, Title: "Bracelet", Category: "shopping",
		AmountPaise: 5000, SplitMethod: ledger.MethodEqual, SpentAt: spent,
		Payers: []ledger.Portion{{Member: "vaibhav", Amount: 5000}},
		Parts:  []ledger.Portion{{Member: "vaibhav"}}}
	if _, _, err := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_bracelet1", bracelet); err != nil {
		t.Fatalf("personal: %v", err)
	}
	mine, _ := svc.Changes(ctx, "u_vaibhav", "g_nainital", 0, 0)
	theirs, _ := svc.Changes(ctx, "u_vimal", "g_nainital", 0, 0)
	if len(mine.Expenses) != 1 || len(theirs.Expenses) != 0 {
		t.Fatalf("owner sees %d, Vimal sees %d; want 1 and 0", len(mine.Expenses), len(theirs.Expenses))
	}
	edit := bracelet
	edit.BaseVersion = 1
	if _, _, err := svc.PutExpense(ctx, "u_vimal", "g_nainital", "e_bracelet1", edit); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("someone else editing a personal expense: %v", err)
	}
	b, _ := svc.Balances(ctx, "u_vaibhav", "g_nainital")
	for _, mb := range b.Balances {
		if mb.BalancePaise != 0 {
			t.Fatalf("a personal expense must not move balances: %+v", b.Balances)
		}
	}
	shared := bracelet
	shared.Parts = []ledger.Portion{{Member: "vaibhav"}, {Member: "vimal"}}
	if _, _, err := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_bracelet2", shared); err == nil {
		t.Fatal("a personal expense split with others must be refused")
	}
}

func TestExpenseValidation(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	mutate := func(f func(*ExpenseInput)) ExpenseInput { in := videoInput(); f(&in); return in }
	cases := map[string]ExpenseInput{
		"outsider in split": mutate(func(in *ExpenseInput) { in.Parts = append(in.Parts, ledger.Portion{Member: "goa_member"}) }),
		"payers short":      mutate(func(in *ExpenseInput) { in.Payers[0].Amount = 100000 }),
		"unknown category":  mutate(func(in *ExpenseInput) { in.Category = "casino" }),
		"empty title":       mutate(func(in *ExpenseInput) { in.Title = "  " }),
		"far future":        mutate(func(in *ExpenseInput) { in.SpentAt = spent.AddDate(1, 0, 0) }),
		"zero amount":       mutate(func(in *ExpenseInput) { in.AmountPaise, in.Payers[0].Amount = 0, 0 }),
		"bad kind":          mutate(func(in *ExpenseInput) { in.Kind = "loan" }),
		"percent not 100": mutate(func(in *ExpenseInput) {
			in.SplitMethod = ledger.MethodPercent
			in.Parts[0].Weight, in.Parts[1].Weight = 5000, 4000
		}),
		"control characters": mutate(func(in *ExpenseInput) { in.Title = "Video\x07" }),
	}
	for name, in := range cases {
		if _, _, err := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_case00001", in); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	if _, _, err := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "not-an-id", videoInput()); err == nil {
		t.Error("a malformed id must be refused")
	}
}

// The running example end to end: the Nainital slice plus the video gives the same balances
// and plan as fixtures/ledger-cases.json.
func TestNainitalBalancesAndSettlePlan(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	all := []string{"vaibhav", "vimal", "ansh", "singh"}
	inputs := map[string]ExpenseInput{
		"e_bus000001": equalSplit("Bus Delhi to Nainital", "travel", 420000, "vaibhav", all...),
		"e_stay00001": equalSplit("Stay room", "stay", 96000, "singh", all...),
		"e_food00001": equalSplit("Food", "food", 181500, "singh", all...),
		"e_bhimtal01": equalSplit("Bhimtal", "sightseeing", 350000, "ansh", all...),
		"e_subway001": equalSplit("Subway", "food", 105300, "vimal", all...),
		"e_paraglid1": equalSplit("Paragliding", "adventure", 400000, "vimal", "vaibhav", "vimal"),
		"e_busback01": equalSplit("Bus Nainital to Noida", "travel", 369100, "vimal", "vimal", "vaibhav", "ansh"),
		"e_eggroll01": equalSplit("Egg roll", "food", 8000, "ansh", "ansh", "singh"),
		"e_video0001": videoInput(),
	}
	for id, in := range inputs {
		if _, _, err := svc.PutExpense(ctx, "u_vaibhav", "g_nainital", id, in); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
	b, err := svc.Balances(ctx, "u_vimal", "g_nainital")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int64{"vaibhav": -126233, "vimal": 198166, "ansh": -57233, "singh": -14700}
	for _, mb := range b.Balances {
		if mb.BalancePaise != want[mb.MemberID] {
			t.Errorf("%s = %d, want %d", mb.MemberID, mb.BalancePaise, want[mb.MemberID])
		}
	}
	if len(b.Plan) != 3 || b.Plan[0] != (ledger.Transfer{From: "vaibhav", To: "vimal", Amount: 126233}) {
		t.Fatalf("plan = %+v", b.Plan)
	}

	// Vaibhav pays Vimal: his balance clears and the plan shrinks to two transfers.
	paid := SettlementInput{FromMember: "vaibhav", ToMember: "vimal", AmountPaise: 126233, PaidAt: spent}
	if _, _, err := svc.PutSettlement(ctx, "u_vaibhav", "g_nainital", "st_pay00001", paid); err != nil {
		t.Fatalf("settle: %v", err)
	}
	b, _ = svc.Balances(ctx, "u_vaibhav", "g_nainital")
	if len(b.Plan) != 2 {
		t.Fatalf("plan after paying = %+v", b.Plan)
	}
}

// Singh isn't paying: Vimal takes the food, Vaibhav and Ansh halve the rest. Personal expenses
// stay out of it.
func TestBalancesCountWhoIsCovered(t *testing.T) {
	store := newMemStore()
	svc := NewService(store, trip{covers: []ledger.Cover{{Member: "singh", Payers: []string{"vaibhav", "ansh"},
		Exceptions: []ledger.CoverRule{{Categories: []string{"food"}, Payers: []string{"vimal"}}}}}})
	svc.now = func() time.Time { return spent }
	ctx := context.Background()
	all := []string{"vaibhav", "vimal", "ansh", "singh"}
	own := equalSplit("Bracelet", "shopping", 5000, "singh", "singh")
	own.Kind = KindPersonal
	for id, in := range map[string]ExpenseInput{
		"e_hotel0001": equalSplit("Hotel", "stay", 400000, "vaibhav", all...),
		"e_dinner001": equalSplit("Dinner", "food", 80000, "vimal", all...),
		"e_bracelet1": own,
	} {
		if _, _, err := svc.PutExpense(ctx, "u_singh", "g_nainital", id, in); err != nil {
			t.Fatalf("%s: %v", id, err)
		}
	}
	b, err := svc.Balances(ctx, "u_vaibhav", "g_nainital")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int64{"vaibhav": 230000, "vimal": -60000, "ansh": -170000, "singh": 0}
	for _, mb := range b.Balances {
		if mb.BalancePaise != want[mb.MemberID] {
			t.Errorf("%s = %d, want %d", mb.MemberID, mb.BalancePaise, want[mb.MemberID])
		}
	}
}

func TestSettlementRules(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	in := SettlementInput{FromMember: "ansh", ToMember: "vimal", AmountPaise: 57233, PaidAt: spent}
	if _, _, err := svc.PutSettlement(ctx, "u_vaibhav", "g_nainital", "st_pay00002", in); err == nil {
		t.Fatal("a bystander must not record someone else's payment")
	}
	if _, _, err := svc.PutSettlement(ctx, "u_ansh", "g_nainital", "st_pay00002", in); err != nil {
		t.Fatalf("payer records: %v", err)
	}
	if _, err := svc.DeleteSettlement(ctx, "u_singh", "g_nainital", "st_pay00002", 1); !errors.Is(err, httpx.ErrForbidden) {
		t.Fatalf("a bystander deleting a payment: %v", err)
	}
	self := SettlementInput{FromMember: "ansh", ToMember: "ansh", AmountPaise: 100, PaidAt: spent}
	if _, _, err := svc.PutSettlement(ctx, "u_ansh", "g_nainital", "st_pay00003", self); err == nil {
		t.Fatal("paying yourself must be refused")
	}
}

func TestChangeFeedPagesAcrossBothKinds(t *testing.T) {
	svc, _ := newTestService()
	ctx := context.Background()
	_, _, _ = svc.PutExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", videoInput())
	pay := SettlementInput{FromMember: "vaibhav", ToMember: "vimal", AmountPaise: 65000, PaidAt: spent}
	_, _, _ = svc.PutSettlement(ctx, "u_vaibhav", "g_nainital", "st_pay00001", pay)
	_, _ = svc.DeleteExpense(ctx, "u_vaibhav", "g_nainital", "e_video0001", 1)

	page1, err := svc.Changes(ctx, "u_vimal", "g_nainital", 0, 1)
	if err != nil || !page1.HasMore || len(page1.Settlements) != 1 || len(page1.Expenses) != 0 {
		t.Fatalf("page 1 = %+v, %v", page1, err)
	}
	page2, _ := svc.Changes(ctx, "u_vimal", "g_nainital", page1.Cursor, 1)
	if len(page2.Expenses) != 1 || !page2.Expenses[0].Deleted || page2.HasMore {
		t.Fatalf("page 2 must carry the delete: %+v", page2)
	}
	empty, _ := svc.Changes(ctx, "u_vimal", "g_nainital", page2.Cursor, 10)
	if len(empty.Expenses)+len(empty.Settlements) != 0 || empty.Cursor != page2.Cursor {
		t.Fatalf("nothing new must keep the cursor: %+v", empty)
	}
}
