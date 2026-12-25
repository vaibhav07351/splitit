// Package groups owns groups (trips), their members (including placeholders not yet signed
// in) and invite links, and answers the one question every other module asks: is this user
// a member of this group?
package groups

import (
	"context"
	"errors"
	"time"

	"github.com/vaibhav/splitouting-server/internal/ledger"
)

// Group is one trip, flat or outing.
type Group struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	StartsOn *string `json:"startsOn"` // YYYY-MM-DD, optional
	EndsOn   *string `json:"endsOn"`
	Currency string  `json:"currency"`
	// Covers says who pays for members who aren't paying; empty when nobody is covered.
	Covers    []ledger.Cover `json:"covers"`
	Version   int64          `json:"version"`
	CreatedAt time.Time      `json:"createdAt"`
	UpdatedAt time.Time      `json:"updatedAt"`
	CreatedBy string         `json:"-"` // user id; "" once that account is deleted
}

// ListedGroup is a group in the caller's list, with their member id and the group's latest
// change number, so a client re-fetches only the trips that changed since it last looked.
type ListedGroup struct {
	Group
	MyMemberID string `json:"myMemberId"`
	LastSeq    int64  `json:"lastSeq"` // last change this member's feed returns; 0 when none
}

// ChangeCounter reports each group's latest change number as one member sees it (the same
// rows their change feed returns), keyed by group id; groups without changes are left out.
type ChangeCounter interface {
	LastSeqs(ctx context.Context, viewerOf map[string]string) (map[string]int64, error)
}

// Member is a person in a group. UserID is nil for a placeholder nobody has claimed yet.
type Member struct {
	ID          string     `json:"id"`
	GroupID     string     `json:"groupId"`
	UserID      *string    `json:"-"`
	DisplayName string     `json:"displayName"`
	Joined      bool       `json:"joined"` // true once a signed-in person holds this member
	JoinedAt    time.Time  `json:"joinedAt"`
	RemovedAt   *time.Time `json:"removedAt"`
}

// Detail is a group with its members and which member the caller is.
type Detail struct {
	Group      Group    `json:"group"`
	Members    []Member `json:"members"`
	MyMemberID string   `json:"myMemberId"`
	// ManagerMemberID may delete the trip and remove people who joined (see managerOf).
	ManagerMemberID string `json:"managerMemberId"`
}

// Invite is a link that lets someone join a group. Only the token's hash is stored.
type Invite struct {
	ID        string
	GroupID   string
	TokenHash string
	CreatedBy string
	CreatedAt time.Time
	ExpiresAt time.Time
	RevokedAt *time.Time
}

// Preview is what a person sees before joining through an invite.
type Preview struct {
	GroupName    string   `json:"groupName"`
	MemberCount  int      `json:"memberCount"`
	Placeholders []Member `json:"placeholders"` // members they can claim as "this is me"
}

// Page is one page of a list plus the cursor for the next ("" at the end).
type Page[T any] struct {
	Items      []T    `json:"items"`
	NextCursor string `json:"nextCursor"`
}

// ErrNotFound is returned by the store when a row does not exist.
var ErrNotFound = errors.New("not found")

// ErrVersionConflict is returned by the store when an update was based on an older version.
var ErrVersionConflict = errors.New("version conflict")

// ErrAlreadyClaimed is returned when a placeholder was claimed by someone else first.
var ErrAlreadyClaimed = errors.New("placeholder already claimed")

// ListCursor marks where the previous page of groups ended.
type ListCursor struct {
	CreatedAt time.Time
	ID        string
}

// Store persists groups, members and invites.
type Store interface {
	// CreateGroup inserts the group and its first members in one transaction.
	CreateGroup(ctx context.Context, g Group, members []Member) error
	// ListForUser pages the groups the user is an active member of, newest first, each with
	// the user's member id (LastSeq is left 0 for the service to fill).
	ListForUser(ctx context.Context, userID string, after *ListCursor, limit int) ([]ListedGroup, error)
	GetGroup(ctx context.Context, groupID string) (Group, error)
	// UpdateGroup saves name and dates if the stored version is still expectedVersion, bumping
	// it; ErrVersionConflict if it moved on, ErrNotFound if the group is gone.
	UpdateGroup(ctx context.Context, g Group, expectedVersion int64) (Group, error)
	// UpdateCovers replaces the group's cover rules under the same version rule as UpdateGroup.
	UpdateCovers(ctx context.Context, groupID string, covers []ledger.Cover, expectedVersion int64,
		at time.Time) (Group, error)
	// DeleteGroup soft-deletes the group. Deleting twice is fine.
	DeleteGroup(ctx context.Context, groupID string, at time.Time) error
	// ListMembers returns every member, removed ones included (old expenses name them).
	ListMembers(ctx context.Context, groupID string) ([]Member, error)
	// FindActiveMember finds the user's member row in the group, or ErrNotFound.
	FindActiveMember(ctx context.Context, groupID, userID string) (Member, error)
	CountActiveMembers(ctx context.Context, groupID string) (int, error)
	// AddMember inserts the member. If the user already has a row in the group (a parallel
	// join, or a removed member coming back) that row is made active and returned instead.
	AddMember(ctx context.Context, m Member) (Member, error)
	// RemoveMember marks a member as gone; their expenses stay. Removing twice is fine.
	RemoveMember(ctx context.Context, groupID, memberID string, at time.Time) error
	CreateInvite(ctx context.Context, inv Invite) error
	// RevokeInvites turns off every live invite link of the group.
	RevokeInvites(ctx context.Context, groupID string, at time.Time) error
	FindInviteByHash(ctx context.Context, tokenHash string) (Invite, error)
	// ClaimMember gives an unclaimed placeholder to the user (ErrAlreadyClaimed if taken).
	ClaimMember(ctx context.Context, groupID, memberID, userID string) (Member, error)
	// MemberIDsOfUser lists every member row the user holds, in any group.
	MemberIDsOfUser(ctx context.Context, userID string) ([]string, error)
	// AnonymiseUser detaches the user from all their member rows and renames them, so shared
	// history still adds up without naming them.
	AnonymiseUser(ctx context.Context, userID, newName string) error
}
