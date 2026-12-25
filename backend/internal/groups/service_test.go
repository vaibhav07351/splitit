package groups

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/vaibhav/splitouting-server/internal/ledger"
	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

// memStore is an in-memory Store with the same rules as the Postgres one.
type memStore struct {
	groups  map[string]Group
	members []Member
	invites []Invite
}

func newMemStore() *memStore { return &memStore{groups: map[string]Group{}} }

func (m *memStore) CreateGroup(_ context.Context, g Group, members []Member) error {
	m.groups[g.ID] = g
	m.members = append(m.members, members...)
	return nil
}

func (m *memStore) ListForUser(_ context.Context, userID string, after *ListCursor, limit int) ([]ListedGroup, error) {
	var out []ListedGroup
	for _, mem := range m.members {
		if mem.UserID != nil && *mem.UserID == userID && mem.RemovedAt == nil {
			out = append(out, ListedGroup{Group: m.groups[mem.GroupID], MyMemberID: mem.ID})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if !out[i].CreatedAt.Equal(out[j].CreatedAt) {
			return out[i].CreatedAt.After(out[j].CreatedAt)
		}
		return out[i].ID > out[j].ID
	})
	var page []ListedGroup
	for _, g := range out {
		if after != nil && !(g.CreatedAt.Before(after.CreatedAt) ||
			(g.CreatedAt.Equal(after.CreatedAt) && g.ID < after.ID)) {
			continue
		}
		page = append(page, g)
	}
	if len(page) > limit {
		page = page[:limit]
	}
	return page, nil
}

func (m *memStore) GetGroup(_ context.Context, id string) (Group, error) {
	g, ok := m.groups[id]
	if !ok {
		return Group{}, ErrNotFound
	}
	return g, nil
}

func (m *memStore) UpdateGroup(_ context.Context, g Group, expected int64) (Group, error) {
	cur, ok := m.groups[g.ID]
	if !ok {
		return Group{}, ErrNotFound
	}
	if cur.Version != expected {
		return Group{}, ErrVersionConflict
	}
	cur.Name, cur.StartsOn, cur.EndsOn, cur.UpdatedAt = g.Name, g.StartsOn, g.EndsOn, g.UpdatedAt
	cur.Version++
	m.groups[g.ID] = cur
	return cur, nil
}

func (m *memStore) UpdateCovers(_ context.Context, id string, covers []ledger.Cover, expected int64, at time.Time) (Group, error) {
	cur, ok := m.groups[id]
	if !ok {
		return Group{}, ErrNotFound
	}
	if cur.Version != expected {
		return Group{}, ErrVersionConflict
	}
	cur.Covers, cur.UpdatedAt = covers, at
	cur.Version++
	m.groups[id] = cur
	return cur, nil
}

func (m *memStore) ListMembers(_ context.Context, groupID string) ([]Member, error) {
	var out []Member
	for _, mem := range m.members {
		if mem.GroupID == groupID {
			out = append(out, mem)
		}
	}
	return out, nil
}

func (m *memStore) FindActiveMember(_ context.Context, groupID, userID string) (Member, error) {
	for _, mem := range m.members {
		if _, live := m.groups[groupID]; live && mem.GroupID == groupID && mem.UserID != nil &&
			*mem.UserID == userID && mem.RemovedAt == nil {
			return mem, nil
		}
	}
	return Member{}, ErrNotFound
}

func (m *memStore) CountActiveMembers(_ context.Context, groupID string) (int, error) {
	n := 0
	for _, mem := range m.members {
		if mem.GroupID == groupID && mem.RemovedAt == nil {
			n++
		}
	}
	return n, nil
}

func (m *memStore) AddMember(_ context.Context, mem Member) (Member, error) {
	m.members = append(m.members, mem)
	return mem, nil
}

func (m *memStore) DeleteGroup(_ context.Context, id string, _ time.Time) error {
	delete(m.groups, id)
	return nil
}

func (m *memStore) RemoveMember(_ context.Context, groupID, memberID string, at time.Time) error {
	for i, mem := range m.members {
		if mem.ID == memberID && mem.GroupID == groupID {
			m.members[i].RemovedAt = &at
		}
	}
	return nil
}

func (m *memStore) RevokeInvites(_ context.Context, groupID string, at time.Time) error {
	for i, inv := range m.invites {
		if inv.GroupID == groupID && inv.RevokedAt == nil {
			m.invites[i].RevokedAt = &at
		}
	}
	return nil
}

func (m *memStore) CreateInvite(_ context.Context, inv Invite) error {
	m.invites = append(m.invites, inv)
	return nil
}

func (m *memStore) FindInviteByHash(_ context.Context, hash string) (Invite, error) {
	for _, inv := range m.invites {
		if inv.TokenHash == hash {
			return inv, nil
		}
	}
	return Invite{}, ErrNotFound
}

func (m *memStore) ClaimMember(_ context.Context, groupID, memberID, userID string) (Member, error) {
	for i, mem := range m.members {
		if mem.ID == memberID && mem.GroupID == groupID && mem.RemovedAt == nil {
			if mem.UserID != nil {
				return Member{}, ErrAlreadyClaimed
			}
			uid := userID
			m.members[i].UserID = &uid
			m.members[i].Joined = true
			return m.members[i], nil
		}
	}
	return Member{}, ErrNotFound
}

func (m *memStore) MemberIDsOfUser(_ context.Context, userID string) ([]string, error) {
	var ids []string
	for _, mem := range m.members {
		if mem.UserID != nil && *mem.UserID == userID {
			ids = append(ids, mem.ID)
		}
	}
	return ids, nil
}

func (m *memStore) AnonymiseUser(_ context.Context, userID, newName string) error {
	for i, mem := range m.members {
		if mem.UserID != nil && *mem.UserID == userID {
			m.members[i].UserID, m.members[i].Joined, m.members[i].DisplayName = nil, false, newName
		}
	}
	return nil
}

type names map[string]string

func (n names) DisplayName(_ context.Context, id string) (string, error) { return n[id], nil }

// seqs is a fake change counter: group id to its latest change number.
type seqs map[string]int64

func (s seqs) LastSeqs(_ context.Context, viewerOf map[string]string) (map[string]int64, error) {
	out := map[string]int64{}
	for id := range viewerOf {
		if v, ok := s[id]; ok {
			out[id] = v
		}
	}
	return out, nil
}

func newTestService(t *testing.T) (*Service, *memStore, *time.Time) {
	t.Helper()
	store := newMemStore()
	svc := NewService(store, names{"u_vaibhav": "Vaibhav", "u_vimal": "Vimal", "u_ansh": "Ansh", "u_out": "Outsider"}, seqs{}, "https://split.example")
	now := time.Date(2026, 12, 19, 9, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return now }
	return svc, store, &now
}

func ptr(s string) *string { return &s }

func nainital(t *testing.T, svc *Service) Detail {
	t.Helper()
	d, err := svc.Create(context.Background(), "u_vaibhav", CreateInput{
		Name: "  Amritsar / Nainital ", StartsOn: ptr("2026-12-19"), EndsOn: ptr("2026-12-20"),
		Members: []string{"Vimal", "Ansh", "Singh"},
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	return d
}

func TestCreateAddsCreatorAndPlaceholders(t *testing.T) {
	svc, _, _ := newTestService(t)
	d := nainital(t, svc)
	if d.Group.Name != "Amritsar / Nainital" || d.Group.Currency != "INR" || d.Group.Version != 1 {
		t.Fatalf("group = %+v", d.Group)
	}
	if len(d.Members) != 4 || d.Members[0].DisplayName != "Vaibhav" || !d.Members[0].Joined {
		t.Fatalf("members = %+v", d.Members)
	}
	if d.MyMemberID != d.Members[0].ID {
		t.Fatalf("my member id %q, want creator %q", d.MyMemberID, d.Members[0].ID)
	}
	for _, m := range d.Members[1:] {
		if m.Joined || m.UserID != nil {
			t.Fatalf("placeholder %q should not be joined", m.DisplayName)
		}
	}
}

func TestCreateValidatesInput(t *testing.T) {
	svc, _, _ := newTestService(t)
	tooMany := make([]string, MaxMembers)
	for i := range tooMany {
		tooMany[i] = fmt.Sprintf("Friend %d", i)
	}
	cases := []struct {
		name string
		in   CreateInput
	}{
		{"empty name", CreateInput{Name: "   "}},
		{"long name", CreateInput{Name: strings.Repeat("x", 61)}},
		{"bad date", CreateInput{Name: "Trip", StartsOn: ptr("19/12/2026")}},
		{"ends before start", CreateInput{Name: "Trip", StartsOn: ptr("2026-12-20"), EndsOn: ptr("2026-12-19")}},
		{"control char", CreateInput{Name: "Trip\x00"}},
		{"empty member", CreateInput{Name: "Trip", Members: []string{"Vimal", " "}}},
		{"too many members", CreateInput{Name: "Trip", Members: tooMany}},
	}
	for _, c := range cases {
		if _, err := svc.Create(context.Background(), "u_vaibhav", c.in); err == nil {
			t.Errorf("%s: expected an error", c.name)
		}
	}
}

// IDOR: someone outside the group gets the same 404 as for a group that does not exist.
func TestOutsiderGetsNeutralNotFound(t *testing.T) {
	svc, _, _ := newTestService(t)
	d := nainital(t, svc)
	ctx := context.Background()
	if _, err := svc.Get(ctx, "u_out", d.Group.ID); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider get: %v", err)
	}
	if _, err := svc.Get(ctx, "u_out", "g_missing"); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("missing get: %v", err)
	}
	if _, err := svc.AddPlaceholder(ctx, "u_out", d.Group.ID, "Sneaky"); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider add member: %v", err)
	}
	if _, err := svc.CreateInvite(ctx, "u_out", d.Group.ID); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider invite: %v", err)
	}
}

func TestInviteClaimPlaceholderAndJoinTwice(t *testing.T) {
	svc, store, _ := newTestService(t)
	d := nainital(t, svc)
	ctx := context.Background()
	inv, err := svc.CreateInvite(ctx, "u_vaibhav", d.Group.ID)
	if err != nil {
		t.Fatalf("invite: %v", err)
	}
	if len(inv.Token) != 43 || strings.Contains(store.invites[0].TokenHash, inv.Token) {
		t.Fatalf("token must be 256-bit and stored only as a hash")
	}
	preview, err := svc.PreviewInvite(ctx, inv.Token)
	if err != nil {
		t.Fatalf("preview: %v", err)
	}
	if preview.GroupName != "Amritsar / Nainital" || preview.MemberCount != 4 || len(preview.Placeholders) != 3 {
		t.Fatalf("preview = %+v", preview)
	}
	vimal := preview.Placeholders[0]
	joined, err := svc.Join(ctx, "u_vimal", inv.Token, vimal.ID)
	if err != nil {
		t.Fatalf("join: %v", err)
	}
	if joined.MyMemberID != vimal.ID {
		t.Fatalf("claimed member %q, want %q", joined.MyMemberID, vimal.ID)
	}
	again, err := svc.Join(ctx, "u_vimal", inv.Token, "")
	if err != nil || again.MyMemberID != vimal.ID {
		t.Fatalf("joining twice must return the same member: %v %q", err, again.MyMemberID)
	}
	if _, err := svc.Join(ctx, "u_ansh", inv.Token, vimal.ID); err == nil {
		t.Fatal("claiming a taken placeholder must fail")
	}
	asNew, err := svc.Join(ctx, "u_ansh", inv.Token, "")
	if err != nil {
		t.Fatalf("join as new: %v", err)
	}
	if n, _ := store.CountActiveMembers(ctx, d.Group.ID); n != 5 {
		t.Fatalf("members = %d, want 5 (Ansh joined as new, his placeholder stays)", n)
	}
	if asNew.MyMemberID == "" {
		t.Fatal("new member id missing")
	}
}

func TestInviteExpiryAndUnknownTokens(t *testing.T) {
	svc, _, now := newTestService(t)
	d := nainital(t, svc)
	ctx := context.Background()
	inv, _ := svc.CreateInvite(ctx, "u_vaibhav", d.Group.ID)
	if _, err := svc.PreviewInvite(ctx, "not-a-real-token"); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("unknown token: %v", err)
	}
	*now = now.Add(inviteLifetime)
	_, err := svc.Join(ctx, "u_vimal", inv.Token, "")
	var apiErr *httpx.APIError
	if !errors.As(err, &apiErr) || apiErr.Code != "invite_expired" {
		t.Fatalf("expired invite: %v", err)
	}
}

func TestGroupFullStopsNewMembers(t *testing.T) {
	svc, _, _ := newTestService(t)
	ctx := context.Background()
	friends := make([]string, MaxMembers-1)
	for i := range friends {
		friends[i] = fmt.Sprintf("Friend %d", i)
	}
	d, err := svc.Create(ctx, "u_vaibhav", CreateInput{Name: "Big trip", Members: friends})
	if err != nil {
		t.Fatalf("create full group: %v", err)
	}
	if _, err := svc.AddPlaceholder(ctx, "u_vaibhav", d.Group.ID, "One more"); err == nil {
		t.Fatal("21st member must be refused")
	}
	inv, _ := svc.CreateInvite(ctx, "u_vaibhav", d.Group.ID)
	if _, err := svc.Join(ctx, "u_vimal", inv.Token, ""); err == nil {
		t.Fatal("joining a full group as new must be refused")
	}
}

func TestListPagesNewestFirst(t *testing.T) {
	svc, _, now := newTestService(t)
	ctx := context.Background()
	for i := 0; i < 3; i++ {
		if _, err := svc.Create(ctx, "u_vaibhav", CreateInput{Name: fmt.Sprintf("Trip %d", i)}); err != nil {
			t.Fatal(err)
		}
		*now = now.Add(time.Hour)
	}
	first, err := svc.List(ctx, "u_vaibhav", "", 2)
	if err != nil || len(first.Items) != 2 || first.Items[0].Name != "Trip 2" || first.NextCursor == "" {
		t.Fatalf("first page = %+v, %v", first, err)
	}
	second, err := svc.List(ctx, "u_vaibhav", first.NextCursor, 2)
	if err != nil || len(second.Items) != 1 || second.Items[0].Name != "Trip 0" || second.NextCursor != "" {
		t.Fatalf("second page = %+v, %v", second, err)
	}
	if _, err := svc.List(ctx, "u_vaibhav", "%%%", 2); err == nil {
		t.Fatal("garbage cursor must be refused")
	}
	others, _ := svc.List(ctx, "u_out", "", 10)
	if len(others.Items) != 0 {
		t.Fatalf("outsider sees %d groups", len(others.Items))
	}
}

func TestListCarriesMyMemberAndLastChange(t *testing.T) {
	svc, _, now := newTestService(t)
	ctx := context.Background()
	quiet, err := svc.Create(ctx, "u_vaibhav", CreateInput{Name: "Goa"})
	if err != nil {
		t.Fatal(err)
	}
	*now = now.Add(time.Hour)
	busy, err := svc.Create(ctx, "u_vaibhav", CreateInput{Name: "Nainital"})
	if err != nil {
		t.Fatal(err)
	}
	svc.changes = seqs{busy.Group.ID: 42}

	page, err := svc.List(ctx, "u_vaibhav", "", 10)
	if err != nil || len(page.Items) != 2 {
		t.Fatalf("list = %+v, %v", page, err)
	}
	got := map[string]ListedGroup{}
	for _, g := range page.Items {
		got[g.ID] = g
	}
	if g := got[busy.Group.ID]; g.LastSeq != 42 || g.MyMemberID != busy.MyMemberID {
		t.Fatalf("busy trip = %+v, want seq 42 and member %s", g, busy.MyMemberID)
	}
	if g := got[quiet.Group.ID]; g.LastSeq != 0 || g.MyMemberID != quiet.MyMemberID {
		t.Fatalf("quiet trip = %+v, want seq 0 and member %s", g, quiet.MyMemberID)
	}
}

func TestUpdateTripDates(t *testing.T) {
	svc, _, _ := newTestService(t)
	ctx := context.Background()
	trip, err := svc.Create(ctx, "u_vaibhav", CreateInput{Name: "Nainital"})
	if err != nil {
		t.Fatal(err)
	}
	id := trip.Group.ID

	got, err := svc.Update(ctx, "u_vaibhav", id, UpdateInput{Name: " Nainital trip ",
		StartsOn: ptr("2026-12-19"), EndsOn: ptr("2026-12-22"), Version: 1})
	if err != nil || got.Name != "Nainital trip" || *got.StartsOn != "2026-12-19" ||
		*got.EndsOn != "2026-12-22" || got.Version != 2 {
		t.Fatalf("update = %+v, %v", got, err)
	}

	// A second phone still on version 1 gets the current trip back, not an overwrite.
	_, err = svc.Update(ctx, "u_vaibhav", id, UpdateInput{Name: "Old", Version: 1})
	var conflict *ConflictError
	if !errors.As(err, &conflict) || conflict.Group.Version != 2 || conflict.Group.Name != "Nainital trip" {
		t.Fatalf("stale update = %v, want a conflict carrying version 2", err)
	}

	cases := map[string]struct {
		user string
		in   UpdateInput
		want int
	}{
		"outsider":       {"u_out", UpdateInput{Name: "Mine", Version: 2}, http.StatusNotFound},
		"empty name":     {"u_vaibhav", UpdateInput{Name: "  ", Version: 2}, http.StatusBadRequest},
		"ends before":    {"u_vaibhav", UpdateInput{Name: "N", StartsOn: ptr("2026-12-22"), EndsOn: ptr("2026-12-19"), Version: 2}, http.StatusBadRequest},
		"not a date":     {"u_vaibhav", UpdateInput{Name: "N", StartsOn: ptr("19/12/2026"), Version: 2}, http.StatusBadRequest},
		"clearing is ok": {"u_vaibhav", UpdateInput{Name: "N", Version: 2}, 0},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := svc.Update(ctx, c.user, id, c.in)
			if c.want == 0 {
				if err != nil {
					t.Fatalf("want ok, got %v", err)
				}
				return
			}
			var apiErr *httpx.APIError
			if !errors.As(err, &apiErr) || apiErr.Status != c.want {
				t.Fatalf("got %v, want status %d", err, c.want)
			}
		})
	}
}

func TestForgetUserKeepsHistoryWithoutTheName(t *testing.T) {
	svc, _, _ := newTestService(t)
	d := nainital(t, svc)
	ctx := context.Background()
	ids, _ := svc.MemberIDsOfUser(ctx, "u_vaibhav")
	if len(ids) != 1 || ids[0] != d.MyMemberID {
		t.Fatalf("member ids = %v", ids)
	}
	if err := svc.ForgetUser(ctx, "u_vaibhav"); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Get(ctx, "u_vaibhav", d.Group.ID); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("a forgotten user must lose access: %v", err)
	}
	members, _ := svc.store.ListMembers(ctx, d.Group.ID)
	if members[0].ID != d.MyMemberID || members[0].DisplayName != FormerMemberName || members[0].Joined {
		t.Fatalf("member row = %+v", members[0])
	}
}

func TestSetCovers(t *testing.T) {
	svc, _, _ := newTestService(t)
	d := nainital(t, svc)
	ctx := context.Background()
	me, vimal, ansh := d.Members[0].ID, d.Members[1].ID, d.Members[2].ID
	covers := []ledger.Cover{{Member: ansh, Payers: []string{me, vimal},
		Exceptions: []ledger.CoverRule{{Categories: []string{"drinks"}, Payers: []string{vimal}}}}}
	saved, err := svc.SetCovers(ctx, "u_vaibhav", d.Group.ID, CoversInput{Covers: covers, Version: 1})
	if err != nil || saved.Version != 2 || len(saved.Covers) != 1 || saved.Covers[0].Member != ansh {
		t.Fatalf("set: %+v %v", saved, err)
	}
	if saved.Covers[0].Exceptions[0].ExpenseIDs == nil {
		t.Fatal("lists must be [] in JSON, never null")
	}
	if saved.Name != "Amritsar / Nainital" || saved.StartsOn == nil {
		t.Fatalf("covers must not touch the name or dates: %+v", saved)
	}
	var conflict *ConflictError
	if _, err := svc.SetCovers(ctx, "u_vaibhav", d.Group.ID, CoversInput{Version: 1}); !errors.As(err, &conflict) ||
		len(conflict.Group.Covers) != 1 {
		t.Fatalf("stale save: %v", err)
	}
	if _, err := svc.SetCovers(ctx, "u_out", d.Group.ID, CoversInput{Version: 2}); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("outsider: %v", err)
	}
	cleared, err := svc.SetCovers(ctx, "u_vaibhav", d.Group.ID, CoversInput{Version: 2})
	if err != nil || cleared.Covers == nil || len(cleared.Covers) != 0 {
		t.Fatalf("clear: %+v %v", cleared, err)
	}
}

func TestSetCoversRefusesBadRules(t *testing.T) {
	svc, _, _ := newTestService(t)
	d := nainital(t, svc)
	me, vimal, ansh := d.Members[0].ID, d.Members[1].ID, d.Members[2].ID
	rule := func(r ledger.CoverRule) []ledger.Cover {
		return []ledger.Cover{{Member: ansh, Payers: []string{me}, Exceptions: []ledger.CoverRule{r}}}
	}
	cases := map[string][]ledger.Cover{
		"covered person from another trip": {{Member: "m_other", Payers: []string{me}}},
		"payer from another trip":          {{Member: ansh, Payers: []string{"m_other"}}},
		"pays for themselves":              {{Member: ansh, Payers: []string{ansh}}},
		"a covered person pays":            {{Member: ansh, Payers: []string{vimal}}, {Member: vimal, Payers: []string{me}}},
		"covered twice":                    {{Member: ansh, Payers: []string{me}}, {Member: ansh, Payers: []string{me}}},
		"payer twice":                      {{Member: ansh, Payers: []string{me, me}}},
		"nobody pays":                      {{Member: ansh}},
		"a part with no expenses":          rule(ledger.CoverRule{Payers: []string{me}}),
		"bad category":                     rule(ledger.CoverRule{Categories: []string{"<b>"}, Payers: []string{me}}),
		"bad expense id":                   rule(ledger.CoverRule{ExpenseIDs: []string{"x"}, Payers: []string{me}}),
		"too many expenses": rule(ledger.CoverRule{
			ExpenseIDs: make([]string, maxCoverExpenses+1), Payers: []string{me}}),
	}
	for name, covers := range cases {
		_, err := svc.SetCovers(context.Background(), "u_vaibhav", d.Group.ID, CoversInput{Covers: covers, Version: 1})
		var apiErr *httpx.APIError
		if !errors.As(err, &apiErr) || apiErr.Status != http.StatusBadRequest {
			t.Errorf("%s: err = %v, want a 400", name, err)
		}
	}
}
