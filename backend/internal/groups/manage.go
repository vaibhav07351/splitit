package groups

import (
	"context"
	"net/http"

	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

// Errors with a message the person can act on.
var (
	errManagerOnly = &httpx.APIError{Status: http.StatusForbidden, Code: "manager_only",
		Message: "Only the person who runs this trip can do that."}
	errLastPerson = &httpx.APIError{Status: http.StatusConflict, Code: "last_person",
		Message: "You're the only one here with the app. Delete the trip instead."}
)

// managerOf names the member who runs the trip: whoever started it, or, once they have left
// or deleted their account, the person who joined earliest. So a trip is never stuck without one.
// members must be in joining order.
func managerOf(group Group, members []Member) string {
	earliest := ""
	for _, m := range members {
		if !m.Joined || m.RemovedAt != nil {
			continue
		}
		if *m.UserID == group.CreatedBy {
			return m.ID
		}
		if earliest == "" {
			earliest = m.ID
		}
	}
	return earliest
}

// Delete removes the trip for everyone in it. Only its manager may.
func (s *Service) Delete(ctx context.Context, userID, groupID string) error {
	detail, err := s.Get(ctx, userID, groupID)
	if err != nil {
		return err
	}
	if detail.ManagerMemberID != detail.MyMemberID {
		return errManagerOnly
	}
	// Links first: if the second step fails, nobody can join a half-deleted trip.
	now := s.now().UTC()
	if err := s.store.RevokeInvites(ctx, groupID, now); err != nil {
		return err
	}
	return s.store.DeleteGroup(ctx, groupID, now)
}

// RemoveMember takes someone off the trip; the expenses they are in stay. Removing yourself is
// leaving. Anyone may remove a name nobody has joined as; only the manager may remove a person.
func (s *Service) RemoveMember(ctx context.Context, userID, groupID, memberID string) error {
	detail, err := s.Get(ctx, userID, groupID)
	if err != nil {
		return err
	}
	target, joined := activeMember(detail.Members, memberID)
	if target == nil {
		return httpx.ErrNotFound
	}
	now := s.now().UTC()
	switch {
	case memberID == detail.MyMemberID:
		if joined == 1 {
			return errLastPerson
		}
	case target.Joined:
		if detail.ManagerMemberID != detail.MyMemberID {
			return errManagerOnly
		}
		// They may still have a live link, which would let them straight back in.
		if err := s.store.RevokeInvites(ctx, groupID, now); err != nil {
			return err
		}
	}
	return s.store.RemoveMember(ctx, groupID, memberID, now)
}

// RevokeInvites turns off every invite link of a group the caller is in.
func (s *Service) RevokeInvites(ctx context.Context, userID, groupID string) error {
	if _, err := s.RequireMember(ctx, userID, groupID); err != nil {
		return err
	}
	return s.store.RevokeInvites(ctx, groupID, s.now().UTC())
}

// activeMember finds a member still in the trip (nil when there is none), and counts the
// people in it who have joined.
func activeMember(members []Member, id string) (found *Member, joined int) {
	for i, m := range members {
		if m.RemovedAt != nil {
			continue
		}
		if m.Joined {
			joined++
		}
		if m.ID == id {
			found = &members[i]
		}
	}
	return found, joined
}
