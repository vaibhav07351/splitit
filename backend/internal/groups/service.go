package groups

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/vaibhav/splitouting-server/internal/ledger"
	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
	"github.com/vaibhav/splitouting-server/internal/platform/secure"
)

// Limits on what a person can create (docs/architecture.md: groups of 2 to 20).
const (
	MaxMembers       = 20
	maxGroupName     = 60
	maxMemberName    = 40
	inviteLifetime   = 7 * 24 * time.Hour
	defaultPageSize  = 50
	maxPageSize      = 200
	dateLayout       = "2006-01-02"
	defaultCurrency  = "INR"
	cursorSeparator  = "|"
	cursorTimeFormat = time.RFC3339Nano
)

// Errors with a message the person can act on.
var (
	errGroupFull = &httpx.APIError{Status: http.StatusConflict, Code: "group_full",
		Message: fmt.Sprintf("A group can have at most %d members.", MaxMembers)}
	errInviteGone = &httpx.APIError{Status: http.StatusGone, Code: "invite_expired",
		Message: "This invite link has expired or was turned off. Ask for a new one."}
	errClaimTaken = &httpx.APIError{Status: http.StatusConflict, Code: "already_claimed",
		Message: "Someone already joined as that person. Pick another name or join as new."}
)

// UserNames gives the display name of a signed-in user (the auth module provides it).
type UserNames interface {
	DisplayName(ctx context.Context, userID string) (string, error)
}

// Service holds the group and membership rules.
type Service struct {
	store   Store
	users   UserNames
	changes ChangeCounter
	baseURL string
	now     func() time.Time
}

// NewService wires the groups service. baseURL is this server's public address, without a
// trailing slash; invite links point at it.
func NewService(store Store, users UserNames, changes ChangeCounter, baseURL string) *Service {
	return &Service{store: store, users: users, changes: changes, baseURL: baseURL, now: time.Now}
}

// CreateInput is a new group: its name, optional dates and the friends to add by name.
type CreateInput struct {
	Name     string   `json:"name"`
	StartsOn *string  `json:"startsOn"`
	EndsOn   *string  `json:"endsOn"`
	Members  []string `json:"members"` // placeholder names, e.g. ["Vimal", "Ansh", "Singh"]
}

// UpdateInput changes a group's name and dates. Version is the one the phone last saw.
type UpdateInput struct {
	Name     string  `json:"name"`
	StartsOn *string `json:"startsOn"`
	EndsOn   *string `json:"endsOn"`
	Version  int64   `json:"version"`
}

// ConflictError means the group changed since the phone loaded it; the handler answers 409
// with the current copy so the form can reload it.
type ConflictError struct {
	Group Group
}

func (e *ConflictError) Error() string { return "version conflict" }

// Update saves a group's name and dates for any active member. A stale version gets a
// ConflictError carrying the current group.
func (s *Service) Update(ctx context.Context, userID, groupID string, in UpdateInput) (Group, error) {
	if _, err := s.RequireMember(ctx, userID, groupID); err != nil {
		return Group{}, err
	}
	name, err := cleanName(in.Name, maxGroupName, "Trip name")
	if err != nil {
		return Group{}, err
	}
	if err := checkDates(in.StartsOn, in.EndsOn); err != nil {
		return Group{}, err
	}
	updated, err := s.store.UpdateGroup(ctx, Group{ID: groupID, Name: name, StartsOn: in.StartsOn,
		EndsOn: in.EndsOn, UpdatedAt: s.now().UTC()}, in.Version)
	return s.orConflict(ctx, groupID, updated, err)
}

// Create makes a group with the caller as its first member plus any placeholders.
func (s *Service) Create(ctx context.Context, userID string, in CreateInput) (Detail, error) {
	name, err := cleanName(in.Name, maxGroupName, "Trip name")
	if err != nil {
		return Detail{}, err
	}
	if err := checkDates(in.StartsOn, in.EndsOn); err != nil {
		return Detail{}, err
	}
	if len(in.Members)+1 > MaxMembers {
		return Detail{}, errGroupFull
	}
	myName, err := s.users.DisplayName(ctx, userID)
	if err != nil {
		return Detail{}, fmt.Errorf("creator name: %w", err)
	}
	groupID, err := secure.NewID("g_")
	if err != nil {
		return Detail{}, err
	}
	now := s.now().UTC()
	group := Group{ID: groupID, Name: name, StartsOn: in.StartsOn, EndsOn: in.EndsOn,
		Currency: defaultCurrency, Covers: []ledger.Cover{}, Version: 1, CreatedAt: now, UpdatedAt: now,
		CreatedBy: userID}
	me, err := newMember(groupID, fallbackName(myName), &userID, now)
	if err != nil {
		return Detail{}, err
	}
	members := []Member{me}
	for _, raw := range in.Members {
		placeholderName, err := cleanName(raw, maxMemberName, "Each name")
		if err != nil {
			return Detail{}, err
		}
		m, err := newMember(groupID, placeholderName, nil, now)
		if err != nil {
			return Detail{}, err
		}
		members = append(members, m)
	}
	if err := s.store.CreateGroup(ctx, group, members); err != nil {
		return Detail{}, err
	}
	return Detail{Group: group, Members: members, MyMemberID: me.ID, ManagerMemberID: me.ID}, nil
}

// List pages the caller's groups, newest first, each with their member id and latest change.
func (s *Service) List(ctx context.Context, userID, cursor string, limit int) (Page[ListedGroup], error) {
	after, err := decodeCursor(cursor)
	if err != nil {
		return Page[ListedGroup]{}, httpx.BadRequest("Invalid cursor.")
	}
	limit = clampLimit(limit)
	rows, err := s.store.ListForUser(ctx, userID, after, limit+1)
	if err != nil {
		return Page[ListedGroup]{}, err
	}
	page := Page[ListedGroup]{Items: rows}
	if len(rows) > limit {
		page.Items = rows[:limit]
		last := page.Items[limit-1]
		page.NextCursor = encodeCursor(ListCursor{CreatedAt: last.CreatedAt, ID: last.ID})
	}
	if len(page.Items) == 0 {
		return page, nil
	}
	viewerOf := make(map[string]string, len(page.Items))
	for _, g := range page.Items {
		viewerOf[g.ID] = g.MyMemberID
	}
	seqs, err := s.changes.LastSeqs(ctx, viewerOf)
	if err != nil {
		return Page[ListedGroup]{}, err
	}
	for i := range page.Items {
		page.Items[i].LastSeq = seqs[page.Items[i].ID]
	}
	return page, nil
}

// RequireMember returns the caller's member row, or a neutral 404 when the group does not
// exist, was deleted, or the caller is not (or no longer) in it. Every group route uses it.
func (s *Service) RequireMember(ctx context.Context, userID, groupID string) (Member, error) {
	m, err := s.store.FindActiveMember(ctx, groupID, userID)
	if errors.Is(err, ErrNotFound) {
		return Member{}, httpx.ErrNotFound
	}
	return m, err
}

// Get returns the group, its members and the caller's member id.
func (s *Service) Get(ctx context.Context, userID, groupID string) (Detail, error) {
	me, err := s.RequireMember(ctx, userID, groupID)
	if err != nil {
		return Detail{}, err
	}
	return s.detail(ctx, groupID, me.ID)
}

// MemberIDs lists every member id of the group (removed members included: old expenses
// still name them). Used to check an expense only names people in its group.
func (s *Service) MemberIDs(ctx context.Context, groupID string) (map[string]bool, error) {
	members, err := s.store.ListMembers(ctx, groupID)
	if err != nil {
		return nil, err
	}
	ids := make(map[string]bool, len(members))
	for _, m := range members {
		ids[m.ID] = true
	}
	return ids, nil
}

// AddPlaceholder adds a friend by name to a group the caller is in.
func (s *Service) AddPlaceholder(ctx context.Context, userID, groupID, rawName string) (Member, error) {
	if _, err := s.RequireMember(ctx, userID, groupID); err != nil {
		return Member{}, err
	}
	name, err := cleanName(rawName, maxMemberName, "Name")
	if err != nil {
		return Member{}, err
	}
	count, err := s.store.CountActiveMembers(ctx, groupID)
	if err != nil {
		return Member{}, err
	}
	if count >= MaxMembers {
		return Member{}, errGroupFull
	}
	m, err := newMember(groupID, name, nil, s.now().UTC())
	if err != nil {
		return Member{}, err
	}
	return s.store.AddMember(ctx, m)
}

// CreatedInvite is returned once: the token is never stored and cannot be shown again.
type CreatedInvite struct {
	Token     string    `json:"token"`
	URL       string    `json:"url"`
	ExpiresAt time.Time `json:"expiresAt"`
}

// CreateInvite makes a new invite link for a group the caller is in.
func (s *Service) CreateInvite(ctx context.Context, userID, groupID string) (CreatedInvite, error) {
	if _, err := s.RequireMember(ctx, userID, groupID); err != nil {
		return CreatedInvite{}, err
	}
	token, err := secure.NewSecret()
	if err != nil {
		return CreatedInvite{}, err
	}
	id, err := secure.NewID("i_")
	if err != nil {
		return CreatedInvite{}, err
	}
	now := s.now().UTC()
	inv := Invite{ID: id, GroupID: groupID, TokenHash: secure.Hash(token), CreatedBy: userID,
		CreatedAt: now, ExpiresAt: now.Add(inviteLifetime)}
	if err := s.store.CreateInvite(ctx, inv); err != nil {
		return CreatedInvite{}, err
	}
	return CreatedInvite{Token: token, URL: s.baseURL + "/join/" + token, ExpiresAt: inv.ExpiresAt}, nil
}

// PreviewInvite shows the group behind a live invite and the placeholders one can claim.
func (s *Service) PreviewInvite(ctx context.Context, token string) (Preview, error) {
	inv, err := s.liveInvite(ctx, token)
	if err != nil {
		return Preview{}, err
	}
	group, err := s.store.GetGroup(ctx, inv.GroupID)
	if err != nil {
		return Preview{}, s.notFound(err)
	}
	members, err := s.store.ListMembers(ctx, inv.GroupID)
	if err != nil {
		return Preview{}, err
	}
	preview := Preview{GroupName: group.Name, Placeholders: []Member{}}
	for _, m := range members {
		if m.RemovedAt != nil {
			continue
		}
		preview.MemberCount++
		if !m.Joined {
			preview.Placeholders = append(preview.Placeholders, m)
		}
	}
	return preview, nil
}

// Join adds the caller to the invite's group, as a claimed placeholder when claimMemberID is
// set, else as a new member. Joining twice returns the same membership.
func (s *Service) Join(ctx context.Context, userID, token, claimMemberID string) (Detail, error) {
	inv, err := s.liveInvite(ctx, token)
	if err != nil {
		return Detail{}, err
	}
	if existing, err := s.store.FindActiveMember(ctx, inv.GroupID, userID); err == nil {
		return s.detail(ctx, inv.GroupID, existing.ID)
	} else if !errors.Is(err, ErrNotFound) {
		return Detail{}, err
	}
	var me Member
	if claimMemberID != "" {
		me, err = s.store.ClaimMember(ctx, inv.GroupID, claimMemberID, userID)
		switch {
		case errors.Is(err, ErrAlreadyClaimed):
			return Detail{}, errClaimTaken
		case errors.Is(err, ErrNotFound):
			return Detail{}, httpx.ErrNotFound
		case err != nil:
			return Detail{}, err
		}
	} else {
		me, err = s.addSelf(ctx, inv.GroupID, userID)
		if err != nil {
			return Detail{}, err
		}
	}
	return s.detail(ctx, inv.GroupID, me.ID)
}

// FormerMemberName replaces a deleted account's name in groups it was part of.
const FormerMemberName = "Former member"

// MemberIDsOfUser lists the user's member rows in every group (for account deletion).
func (s *Service) MemberIDsOfUser(ctx context.Context, userID string) ([]string, error) {
	return s.store.MemberIDsOfUser(ctx, userID)
}

// ForgetUser anonymises the user's member rows. Safe to run again.
func (s *Service) ForgetUser(ctx context.Context, userID string) error {
	return s.store.AnonymiseUser(ctx, userID, FormerMemberName)
}

func (s *Service) addSelf(ctx context.Context, groupID, userID string) (Member, error) {
	count, err := s.store.CountActiveMembers(ctx, groupID)
	if err != nil {
		return Member{}, err
	}
	if count >= MaxMembers {
		return Member{}, errGroupFull
	}
	name, err := s.users.DisplayName(ctx, userID)
	if err != nil {
		return Member{}, fmt.Errorf("joiner name: %w", err)
	}
	m, err := newMember(groupID, fallbackName(name), &userID, s.now().UTC())
	if err != nil {
		return Member{}, err
	}
	return s.store.AddMember(ctx, m)
}

// liveInvite finds an invite by its token: unknown tokens are 404, old or revoked ones 410.
func (s *Service) liveInvite(ctx context.Context, token string) (Invite, error) {
	if token == "" || len(token) > 128 {
		return Invite{}, httpx.ErrNotFound
	}
	inv, err := s.store.FindInviteByHash(ctx, secure.Hash(token))
	if err != nil {
		return Invite{}, s.notFound(err)
	}
	if inv.RevokedAt != nil || !s.now().Before(inv.ExpiresAt) {
		return Invite{}, errInviteGone
	}
	return inv, nil
}

func (s *Service) detail(ctx context.Context, groupID, myMemberID string) (Detail, error) {
	group, err := s.store.GetGroup(ctx, groupID)
	if err != nil {
		return Detail{}, s.notFound(err)
	}
	members, err := s.store.ListMembers(ctx, groupID)
	if err != nil {
		return Detail{}, err
	}
	return Detail{Group: group, Members: members, MyMemberID: myMemberID,
		ManagerMemberID: managerOf(group, members)}, nil
}

func (s *Service) notFound(err error) error {
	if errors.Is(err, ErrNotFound) {
		return httpx.ErrNotFound
	}
	return err
}

func newMember(groupID, name string, userID *string, now time.Time) (Member, error) {
	id, err := secure.NewID("m_")
	if err != nil {
		return Member{}, err
	}
	return Member{ID: id, GroupID: groupID, UserID: userID, DisplayName: name,
		Joined: userID != nil, JoinedAt: now}, nil
}

// cleanName trims a name and checks its length and characters.
func cleanName(raw string, maxLen int, label string) (string, error) {
	name := strings.Join(strings.Fields(raw), " ")
	if name == "" {
		return "", httpx.BadRequest(label + " can't be empty.")
	}
	if utf8.RuneCountInString(name) > maxLen {
		return "", httpx.BadRequest(fmt.Sprintf("%s can be at most %d characters.", label, maxLen))
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return "", httpx.BadRequest(label + " has characters that aren't allowed.")
		}
	}
	return name, nil
}

func fallbackName(name string) string {
	if cleaned, err := cleanName(name, maxMemberName, "Name"); err == nil {
		return cleaned
	}
	return "Me"
}

func checkDates(startsOn, endsOn *string) error {
	var start, end time.Time
	var err error
	if startsOn != nil {
		if start, err = time.Parse(dateLayout, *startsOn); err != nil {
			return httpx.BadRequest("Start date must look like 2026-12-19.")
		}
	}
	if endsOn != nil {
		if end, err = time.Parse(dateLayout, *endsOn); err != nil {
			return httpx.BadRequest("End date must look like 2026-12-20.")
		}
	}
	if startsOn != nil && endsOn != nil && end.Before(start) {
		return httpx.BadRequest("The trip can't end before it starts.")
	}
	return nil
}

func clampLimit(limit int) int {
	if limit <= 0 {
		return defaultPageSize
	}
	return min(limit, maxPageSize)
}

func encodeCursor(c ListCursor) string {
	raw := c.CreatedAt.UTC().Format(cursorTimeFormat) + cursorSeparator + c.ID
	return base64.RawURLEncoding.EncodeToString([]byte(raw))
}

func decodeCursor(cursor string) (*ListCursor, error) {
	if cursor == "" {
		return nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		return nil, err
	}
	at, id, ok := strings.Cut(string(raw), cursorSeparator)
	if !ok || id == "" {
		return nil, errors.New("malformed cursor")
	}
	t, err := time.Parse(cursorTimeFormat, at)
	if err != nil {
		return nil, err
	}
	return &ListCursor{CreatedAt: t, ID: id}, nil
}
