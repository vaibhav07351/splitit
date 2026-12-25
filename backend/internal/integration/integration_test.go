//go:build integration

// Package integration runs the real Postgres stores end to end. It needs a throwaway
// database: TEST_DATABASE_URL (CI starts one; there is no local database).
//
//	go test -tags integration -count=1 ./internal/integration
package integration

import (
	"context"
	"errors"
	"os"
	"reflect"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/splitouting-server/internal/auth"
	"github.com/vaibhav/splitouting-server/internal/expenses"
	"github.com/vaibhav/splitouting-server/internal/groups"
	"github.com/vaibhav/splitouting-server/internal/ledger"
	"github.com/vaibhav/splitouting-server/internal/platform/db"
	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

func openDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := db.Open(ctx, url)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`); err != nil {
		t.Fatalf("reset schema: %v", err)
	}
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	return pool
}

type names map[string]string

func (n names) DisplayName(_ context.Context, id string) (string, error) { return n[id], nil }

type membership struct{ g *groups.Service }

func (m membership) RequireMember(ctx context.Context, userID, groupID string) (string, error) {
	member, err := m.g.RequireMember(ctx, userID, groupID)
	return member.ID, err
}

func (m membership) MemberIDs(ctx context.Context, groupID string) (map[string]bool, error) {
	return m.g.MemberIDs(ctx, groupID)
}

func (m membership) Covers(ctx context.Context, groupID string) ([]ledger.Cover, error) {
	return m.g.Covers(ctx, groupID)
}

// TestNainitalTripOnRealPostgres walks the running example through the real SQL: create the
// trip, join by invite claiming placeholders, add expenses (with a retry and a stale edit),
// read the change feed, and check balances and the settle plan.
func TestNainitalTripOnRealPostgres(t *testing.T) {
	pool := openDB(t)
	ctx := context.Background()
	users := auth.NewPGUsers(pool)
	people := names{"u_vaibhav": "Vaibhav", "u_vimal": "Vimal", "u_ansh": "Ansh", "u_singh": "Singh", "u_out": "Out"}
	for id, name := range people {
		if err := users.Create(ctx, auth.User{ID: id, GoogleSub: "sub-" + id, Email: id + "@example.com",
			DisplayName: name, CreatedAt: time.Now()}); err != nil {
			t.Fatalf("user %s: %v", id, err)
		}
	}
	expStore := expenses.NewPGStore(pool)
	groupsSvc := groups.NewService(groups.NewPGStore(pool), people, expStore, "https://split.example")
	expSvc := expenses.NewService(expStore, membership{groupsSvc})

	trip, err := groupsSvc.Create(ctx, "u_vaibhav", groups.CreateInput{
		Name: "Nainital", Members: []string{"Vimal", "Ansh", "Singh"}})
	if err != nil {
		t.Fatalf("create group: %v", err)
	}
	// Trip dates round-trip through the DATE columns, and a stale edit is refused.
	dated, err := groupsSvc.Update(ctx, "u_vaibhav", trip.Group.ID, groups.UpdateInput{
		Name: "Nainital", StartsOn: ptr("2026-12-19"), EndsOn: ptr("2026-12-22"), Version: 1})
	if err != nil || dated.StartsOn == nil || *dated.StartsOn != "2026-12-19" ||
		dated.EndsOn == nil || *dated.EndsOn != "2026-12-22" || dated.Version != 2 {
		t.Fatalf("update dates: %+v %v", dated, err)
	}
	var stale *groups.ConflictError
	if _, err := groupsSvc.Update(ctx, "u_vaibhav", trip.Group.ID,
		groups.UpdateInput{Name: "Old", Version: 1}); !errors.As(err, &stale) || stale.Group.Version != 2 {
		t.Fatalf("stale update: %v", err)
	}
	inv, err := groupsSvc.CreateInvite(ctx, "u_vaibhav", trip.Group.ID)
	if err != nil {
		t.Fatalf("invite: %v", err)
	}
	preview, err := groupsSvc.PreviewInvite(ctx, inv.Token)
	if err != nil || len(preview.Placeholders) != 3 {
		t.Fatalf("preview: %+v %v", preview, err)
	}
	ids := map[string]string{"vaibhav": trip.MyMemberID}
	for _, ph := range preview.Placeholders {
		user := map[string]string{"Vimal": "u_vimal", "Ansh": "u_ansh", "Singh": "u_singh"}[ph.DisplayName]
		joined, err := groupsSvc.Join(ctx, user, inv.Token, ph.ID)
		if err != nil {
			t.Fatalf("join %s: %v", ph.DisplayName, err)
		}
		ids[map[string]string{"Vimal": "vimal", "Ansh": "ansh", "Singh": "singh"}[ph.DisplayName]] = joined.MyMemberID
	}
	if again, err := groupsSvc.Join(ctx, "u_vimal", inv.Token, ""); err != nil || again.MyMemberID != ids["vimal"] {
		t.Fatalf("joining twice: %v", err)
	}
	if _, err := groupsSvc.Get(ctx, "u_out", trip.Group.ID); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider: %v", err)
	}
	page, err := groupsSvc.List(ctx, "u_vimal", "", 10)
	if err != nil || len(page.Items) != 1 {
		t.Fatalf("list: %+v %v", page, err)
	}

	spent := time.Date(2026, 12, 20, 13, 34, 0, 0, time.UTC)
	equal := func(title, category string, total int64, payer string, members ...string) expenses.ExpenseInput {
		parts := make([]ledger.Portion, len(members))
		for i, m := range members {
			parts[i] = ledger.Portion{Member: ids[m]}
		}
		return expenses.ExpenseInput{Kind: expenses.KindShared, Title: title, Category: category,
			AmountPaise: total, SplitMethod: ledger.MethodEqual, SpentAt: spent,
			Payers: []ledger.Portion{{Member: ids[payer], Amount: total}}, Parts: parts}
	}
	all := []string{"vaibhav", "vimal", "ansh", "singh"}
	inputs := []struct {
		id string
		in expenses.ExpenseInput
	}{
		{"e_bus000001", equal("Bus Delhi to Nainital", "travel", 420000, "vaibhav", all...)},
		{"e_stay00001", equal("Stay room", "stay", 96000, "singh", all...)},
		{"e_food00001", equal("Food", "food", 181500, "singh", all...)},
		{"e_bhimtal01", equal("Bhimtal", "sightseeing", 350000, "ansh", all...)},
		{"e_subway001", equal("Subway", "food", 105300, "vimal", all...)},
		{"e_paraglid1", equal("Paragliding", "adventure", 400000, "vimal", "vaibhav", "vimal")},
		{"e_busback01", equal("Bus Nainital to Noida", "travel", 369100, "vimal", "vimal", "vaibhav", "ansh")},
		{"e_eggroll01", equal("Egg roll", "food", 8000, "ansh", "ansh", "singh")},
		{"e_video0001", equal("Paragliding video + photos", "adventure", 130000, "vaibhav", "vaibhav", "vimal")},
	}
	for _, c := range inputs {
		if _, created, err := expSvc.PutExpense(ctx, "u_vaibhav", trip.Group.ID, c.id, c.in); err != nil || !created {
			t.Fatalf("%s: %v created=%v", c.id, err, created)
		}
	}
	// A retried upload returns the stored copy; nothing is duplicated.
	video := inputs[len(inputs)-1]
	if _, created, err := expSvc.PutExpense(ctx, "u_vaibhav", trip.Group.ID, video.id, video.in); err != nil || created {
		t.Fatalf("retry: %v created=%v", err, created)
	}
	// An edit, then a stale edit from another phone.
	edit := video.in
	edit.Title, edit.BaseVersion = "Video and photos", 1
	if _, _, err := expSvc.PutExpense(ctx, "u_vimal", trip.Group.ID, video.id, edit); err != nil {
		t.Fatalf("edit: %v", err)
	}
	var conflict *expenses.ConflictError
	if _, _, err := expSvc.PutExpense(ctx, "u_ansh", trip.Group.ID, video.id, edit); !errors.As(err, &conflict) {
		t.Fatalf("stale edit: %v", err)
	}
	stored, err := expenses.NewPGStore(pool).GetExpense(ctx, video.id)
	if err != nil || stored.Version != 2 || len(stored.Shares) != 2 || stored.Shares[0].Amount != 65000 {
		t.Fatalf("stored video: %+v %v", stored, err)
	}

	b, err := expSvc.Balances(ctx, "u_singh", trip.Group.ID)
	if err != nil {
		t.Fatalf("balances: %v", err)
	}
	want := map[string]int64{ids["vaibhav"]: -126233, ids["vimal"]: 198166, ids["ansh"]: -57233, ids["singh"]: -14700}
	for _, mb := range b.Balances {
		if mb.BalancePaise != want[mb.MemberID] {
			t.Errorf("balance %s = %d, want %d", mb.MemberID, mb.BalancePaise, want[mb.MemberID])
		}
	}
	if len(b.Plan) != 3 || b.Plan[0].Amount != 126233 || b.Plan[0].To != ids["vimal"] {
		t.Fatalf("plan: %+v", b.Plan)
	}

	// Singh is covered: Vimal takes Singh's food, Vaibhav and Ansh halve the rest. The rules
	// round-trip through JSONB and move the balances; a stale save is refused; then cleared.
	covers := []ledger.Cover{{Member: ids["singh"], Payers: []string{ids["vaibhav"], ids["ansh"]},
		Exceptions: []ledger.CoverRule{{Categories: []string{"food"}, ExpenseIDs: []string{"e_bhimtal01"},
			Payers: []string{ids["vimal"]}}}}}
	covered, err := groupsSvc.SetCovers(ctx, "u_vaibhav", trip.Group.ID, groups.CoversInput{Covers: covers, Version: 2})
	if err != nil || covered.Version != 3 || covered.StartsOn == nil {
		t.Fatalf("set covers: %+v %v", covered, err)
	}
	listed0, err := groupsSvc.List(ctx, "u_vimal", "", 10)
	if err != nil || !reflect.DeepEqual(listed0.Items[0].Covers, covers) {
		t.Fatalf("covers in the list: %+v %v", listed0, err)
	}
	if _, err := groupsSvc.SetCovers(ctx, "u_vimal", trip.Group.ID,
		groups.CoversInput{Version: 2}); !errors.As(err, &stale) || len(stale.Group.Covers) != 1 {
		t.Fatalf("stale covers: %v", err)
	}
	b, err = expSvc.Balances(ctx, "u_singh", trip.Group.ID)
	if err != nil {
		t.Fatalf("balances with covers: %v", err)
	}
	// Singh's 292200: food 75700 + Bhimtal 87500 to Vimal; bus 105000 + stay 24000 halved.
	want = map[string]int64{ids["vaibhav"]: -190733, ids["vimal"]: 34966, ids["ansh"]: -121733, ids["singh"]: 277500}
	for _, mb := range b.Balances {
		if mb.BalancePaise != want[mb.MemberID] {
			t.Errorf("covered balance %s = %d, want %d", mb.MemberID, mb.BalancePaise, want[mb.MemberID])
		}
	}
	if cleared, err := groupsSvc.SetCovers(ctx, "u_vaibhav", trip.Group.ID,
		groups.CoversInput{Version: 3}); err != nil || len(cleared.Covers) != 0 {
		t.Fatalf("clear covers: %+v %v", cleared, err)
	}

	pay := expenses.SettlementInput{FromMember: ids["vaibhav"], ToMember: ids["vimal"], AmountPaise: 126233, PaidAt: spent}
	if _, _, err := expSvc.PutSettlement(ctx, "u_vaibhav", trip.Group.ID, "st_pay00001", pay); err != nil {
		t.Fatalf("settle: %v", err)
	}
	if _, err := expSvc.DeleteExpense(ctx, "u_ansh", trip.Group.ID, "e_eggroll01", 1); err != nil {
		t.Fatalf("delete: %v", err)
	}

	// The change feed returns every row once, in order, deletes included, across pages.
	seen := map[string]int{}
	var cursor int64
	for pages := 0; pages < 20; pages++ {
		ch, err := expSvc.Changes(ctx, "u_vimal", trip.Group.ID, cursor, 4)
		if err != nil {
			t.Fatalf("changes: %v", err)
		}
		for _, e := range ch.Expenses {
			seen[e.ID]++
			if e.ID == "e_eggroll01" && !e.Deleted {
				t.Fatal("the delete must reach the feed")
			}
		}
		for _, s := range ch.Settlements {
			seen[s.ID]++
		}
		cursor = ch.Cursor
		if !ch.HasMore {
			break
		}
	}
	if len(seen) != 10 {
		t.Fatalf("feed saw %d rows, want 10 (9 expenses + 1 payment): %v", len(seen), seen)
	}
	for id, n := range seen {
		if n != 1 {
			t.Fatalf("%s came %d times", id, n)
		}
	}

	// Vaibhav's personal bracelet comes last. Vimal never sees it, so it must not count
	// for him; for Vaibhav it does.
	bracelet := expenses.ExpenseInput{Kind: expenses.KindPersonal, Title: "Bracelet",
		Category: "shopping", AmountPaise: 5000, SplitMethod: ledger.MethodEqual, SpentAt: spent,
		Payers: []ledger.Portion{{Member: ids["vaibhav"], Amount: 5000}},
		Parts:  []ledger.Portion{{Member: ids["vaibhav"]}}}
	if _, _, err := expSvc.PutExpense(ctx, "u_vaibhav", trip.Group.ID, "e_bracelet1", bracelet); err != nil {
		t.Fatalf("personal: %v", err)
	}
	mine, err := groupsSvc.List(ctx, "u_vaibhav", "", 10)
	if err != nil || len(mine.Items) != 1 || mine.Items[0].LastSeq <= cursor {
		t.Fatalf("Vaibhav's list must count his own personal expense: %+v %v", mine, err)
	}

	// The trips list says how far the trip has changed, so a phone at that cursor is current.
	listed, err := groupsSvc.List(ctx, "u_vimal", "", 10)
	if err != nil || len(listed.Items) != 1 {
		t.Fatalf("list after changes: %+v %v", listed, err)
	}
	// It counts only what Vimal's feed shows, so his cursor matches it exactly.
	if got := listed.Items[0]; got.LastSeq != cursor || got.MyMemberID == "" {
		t.Fatalf("listed trip = %+v, want lastSeq %d (Vimal's feed cursor) and a member id", got, cursor)
	}
}

// TestLeavingAndDeletingOnRealPostgres checks the SQL behind removing people, turning off
// links and deleting a trip, including a removed person coming back.
func TestLeavingAndDeletingOnRealPostgres(t *testing.T) {
	pool := openDB(t)
	ctx := context.Background()
	users := auth.NewPGUsers(pool)
	people := names{"u_vaibhav": "Vaibhav", "u_vimal": "Vimal"}
	for id, name := range people {
		if err := users.Create(ctx, auth.User{ID: id, GoogleSub: "sub-" + id, Email: id + "@example.com",
			DisplayName: name, CreatedAt: time.Now()}); err != nil {
			t.Fatalf("user %s: %v", id, err)
		}
	}
	svc := groups.NewService(groups.NewPGStore(pool), people, expenses.NewPGStore(pool), "https://split.example")
	trip, err := svc.Create(ctx, "u_vaibhav", groups.CreateInput{Name: "Goa"})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	id := trip.Group.ID
	join := func() groups.Detail {
		t.Helper()
		inv, err := svc.CreateInvite(ctx, "u_vaibhav", id)
		if err != nil {
			t.Fatalf("invite: %v", err)
		}
		joined, err := svc.Join(ctx, "u_vimal", inv.Token, "")
		if err != nil {
			t.Fatalf("join: %v", err)
		}
		return joined
	}
	first := join()
	if first.ManagerMemberID != trip.MyMemberID {
		t.Fatalf("manager = %q, want the creator %q", first.ManagerMemberID, trip.MyMemberID)
	}
	if err := svc.RemoveMember(ctx, "u_vaibhav", id, first.MyMemberID); err != nil {
		t.Fatalf("remove: %v", err)
	}
	if page, err := svc.List(ctx, "u_vimal", "", 10); err != nil || len(page.Items) != 0 {
		t.Fatalf("a removed person still lists the trip: %+v %v", page, err)
	}
	// Invited again, he gets his old place back, not a second one.
	if again := join(); again.MyMemberID != first.MyMemberID || len(again.Members) != 2 {
		t.Fatalf("rejoined as %q, want %q", again.MyMemberID, first.MyMemberID)
	}
	inv, err := svc.CreateInvite(ctx, "u_vaibhav", id)
	if err != nil {
		t.Fatalf("invite: %v", err)
	}
	if err := svc.Delete(ctx, "u_vaibhav", id); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := svc.Get(ctx, "u_vimal", id); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("deleted trip: %v", err)
	}
	var gone *httpx.APIError
	if _, err := svc.PreviewInvite(ctx, inv.Token); !errors.As(err, &gone) || gone.Code != "invite_expired" {
		t.Fatalf("invite of a deleted trip: %v", err)
	}
}

func ptr(s string) *string { return &s }
