package groups

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

// joinedTrip is the Nainital trip run by Vaibhav, joined by Vimal; Ansh and Singh are only names.
func joinedTrip(t *testing.T) (svc *Service, trip Detail, vimalID, token string) {
	t.Helper()
	svc, _, _ = newTestService(t)
	trip = nainital(t, svc)
	ctx := context.Background()
	inv, err := svc.CreateInvite(ctx, "u_vaibhav", trip.Group.ID)
	if err != nil {
		t.Fatalf("invite: %v", err)
	}
	joined, err := svc.Join(ctx, "u_vimal", inv.Token, trip.Members[1].ID)
	if err != nil {
		t.Fatalf("join: %v", err)
	}
	return svc, joined, joined.MyMemberID, inv.Token
}

func TestInviteURLPointsAtThisServer(t *testing.T) {
	svc, _, _ := newTestService(t)
	inv, err := svc.CreateInvite(context.Background(), "u_vaibhav", nainital(t, svc).Group.ID)
	if err != nil || inv.URL != "https://split.example/join/"+inv.Token {
		t.Fatalf("invite = %+v, %v", inv, err)
	}
}

// IDOR: every trip-changing route answers an outsider with the same 404 as a missing trip.
func TestOutsiderCannotManageTrip(t *testing.T) {
	svc, trip, vimal, token := joinedTrip(t)
	ctx, id := context.Background(), trip.Group.ID
	for name, err := range map[string]error{
		"delete":  svc.Delete(ctx, "u_out", id),
		"remove":  svc.RemoveMember(ctx, "u_out", id, vimal),
		"revoke":  svc.RevokeInvites(ctx, "u_out", id),
		"missing": svc.Delete(ctx, "u_out", "g_missing"),
	} {
		if !errors.Is(err, httpx.ErrNotFound) {
			t.Errorf("%s: %v, want a neutral 404", name, err)
		}
	}
	if _, err := svc.PreviewInvite(ctx, token); err != nil {
		t.Fatalf("the outsider's try must change nothing: %v", err)
	}
}

func TestOnlyManagerDeletesTrip(t *testing.T) {
	svc, trip, _, token := joinedTrip(t)
	ctx := context.Background()
	if err := svc.Delete(ctx, "u_vimal", trip.Group.ID); !errors.Is(err, errManagerOnly) {
		t.Fatalf("Vimal deletes: %v", err)
	}
	if err := svc.Delete(ctx, "u_vaibhav", trip.Group.ID); err != nil {
		t.Fatalf("Vaibhav deletes: %v", err)
	}
	if _, err := svc.Get(ctx, "u_vimal", trip.Group.ID); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("a deleted trip must be gone for everyone: %v", err)
	}
	if _, err := svc.Join(ctx, "u_ansh", token, ""); !errors.Is(err, errInviteGone) {
		t.Fatalf("its invite must be off: %v", err)
	}
}

func TestRemovingSomeoneWhoJoined(t *testing.T) {
	svc, trip, vimal, token := joinedTrip(t)
	ctx, id := context.Background(), trip.Group.ID
	if err := svc.RemoveMember(ctx, "u_vimal", id, trip.ManagerMemberID); !errors.Is(err, errManagerOnly) {
		t.Fatalf("Vimal removes Vaibhav: %v", err)
	}
	if err := svc.RemoveMember(ctx, "u_vaibhav", id, vimal); err != nil {
		t.Fatalf("Vaibhav removes Vimal: %v", err)
	}
	if _, err := svc.Get(ctx, "u_vimal", id); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("Vimal must lose access: %v", err)
	}
	if _, err := svc.Join(ctx, "u_vimal", token, ""); !errors.Is(err, errInviteGone) {
		t.Fatalf("the old link must not let him back in: %v", err)
	}
	// Old expenses still name him, so he stays known to the ledger.
	if ids, err := svc.MemberIDs(ctx, id); err != nil || !ids[vimal] {
		t.Fatalf("removed member forgotten: %v %v", ids, err)
	}
	if err := svc.RemoveMember(ctx, "u_vaibhav", id, vimal); !errors.Is(err, httpx.ErrNotFound) {
		t.Fatalf("removing twice: %v", err)
	}
}

func TestAnyoneRemovesANameNobodyJoinedAs(t *testing.T) {
	svc, trip, _, token := joinedTrip(t)
	ctx := context.Background()
	if err := svc.RemoveMember(ctx, "u_vimal", trip.Group.ID, trip.Members[3].ID); err != nil {
		t.Fatalf("remove Singh: %v", err)
	}
	preview, err := svc.PreviewInvite(ctx, token)
	if err != nil || preview.MemberCount != 3 {
		t.Fatalf("invites stay on and Singh is gone: %+v %v", preview, err)
	}
}

func TestLeavingHandsTheTripOver(t *testing.T) {
	svc, trip, vimal, _ := joinedTrip(t)
	ctx, id := context.Background(), trip.Group.ID
	if err := svc.RemoveMember(ctx, "u_vaibhav", id, trip.ManagerMemberID); err != nil {
		t.Fatalf("leave: %v", err)
	}
	left, err := svc.Get(ctx, "u_vimal", id)
	if err != nil || left.ManagerMemberID != vimal {
		t.Fatalf("Vimal must run the trip now: %+v %v", left, err)
	}
	// Ansh and Singh are only names, so leaving would strand the trip.
	if err := svc.RemoveMember(ctx, "u_vimal", id, vimal); !errors.Is(err, errLastPerson) {
		t.Fatalf("the last person leaves: %v", err)
	}
	if err := svc.Delete(ctx, "u_vimal", id); err != nil {
		t.Fatalf("but can delete it: %v", err)
	}
}

func TestRevokeInvitesTurnsOffEveryLink(t *testing.T) {
	svc, trip, _, token := joinedTrip(t)
	ctx := context.Background()
	if err := svc.RevokeInvites(ctx, "u_vimal", trip.Group.ID); err != nil {
		t.Fatalf("revoke: %v", err)
	}
	if _, err := svc.PreviewInvite(ctx, token); !errors.Is(err, errInviteGone) {
		t.Fatalf("old link: %v", err)
	}
	fresh, err := svc.CreateInvite(ctx, "u_vaibhav", trip.Group.ID)
	if err != nil || !strings.HasSuffix(fresh.URL, fresh.Token) {
		t.Fatalf("a new link: %+v %v", fresh, err)
	}
	if _, err := svc.PreviewInvite(ctx, fresh.Token); err != nil {
		t.Fatalf("a new link works: %v", err)
	}
}
