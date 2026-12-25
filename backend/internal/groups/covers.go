package groups

import (
	"context"
	"errors"
	"regexp"

	"github.com/vaibhav/splitouting-server/internal/ledger"
	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

// Limits on a group's cover rules, so one request can't store an unbounded document.
const (
	maxCoverExceptions = 10
	maxCoverCategories = 40
	maxCoverExpenses   = 500
)

// Rules name categories and expenses by key only. One that matches nothing in this group simply
// never applies, so the shape is all there is to check.
var (
	categoryPattern  = regexp.MustCompile(`^[a-z_]{1,30}$`)
	expenseIDPattern = regexp.MustCompile(`^e_[0-9A-Za-z]{8,40}$`)
)

// CoversInput replaces a group's cover rules. Version is the one the phone last saw.
type CoversInput struct {
	Covers  []ledger.Cover `json:"covers"`
	Version int64          `json:"version"`
}

// SetCovers saves who pays for whom, for any active member. A stale version gets a ConflictError
// carrying the current group.
func (s *Service) SetCovers(ctx context.Context, userID, groupID string, in CoversInput) (Group, error) {
	if _, err := s.RequireMember(ctx, userID, groupID); err != nil {
		return Group{}, err
	}
	members, err := s.MemberIDs(ctx, groupID)
	if err != nil {
		return Group{}, err
	}
	covers, err := cleanCovers(in.Covers, members)
	if err != nil {
		return Group{}, err
	}
	updated, err := s.store.UpdateCovers(ctx, groupID, covers, in.Version, s.now().UTC())
	return s.orConflict(ctx, groupID, updated, err)
}

// Covers returns the group's cover rules, for working out balances.
func (s *Service) Covers(ctx context.Context, groupID string) ([]ledger.Cover, error) {
	group, err := s.store.GetGroup(ctx, groupID)
	return group.Covers, s.notFound(err)
}

// orConflict turns a stale save into a ConflictError with the group as it is now.
func (s *Service) orConflict(ctx context.Context, groupID string, saved Group, err error) (Group, error) {
	if !errors.Is(err, ErrVersionConflict) {
		return saved, err
	}
	current, err := s.store.GetGroup(ctx, groupID)
	if err != nil {
		return Group{}, err
	}
	return Group{}, &ConflictError{Group: current}
}

// cleanCovers checks the rules and returns them with every list present (never null in JSON).
func cleanCovers(covers []ledger.Cover, members map[string]bool) ([]ledger.Cover, error) {
	covered := make(map[string]bool, len(covers))
	for _, c := range covers {
		if !members[c.Member] {
			return nil, httpx.BadRequest("Everyone in a cover must be in this trip.")
		}
		if covered[c.Member] {
			return nil, httpx.BadRequest("Someone is covered twice.")
		}
		covered[c.Member] = true
	}
	out := make([]ledger.Cover, len(covers))
	for i, c := range covers {
		if len(c.Exceptions) > maxCoverExceptions {
			return nil, httpx.BadRequest("That is too many parts for one person.")
		}
		payers, err := cleanPayers(c.Payers, members, covered)
		if err != nil {
			return nil, err
		}
		anyPayer := len(payers) > 0
		rules := make([]ledger.CoverRule, len(c.Exceptions))
		for k, r := range c.Exceptions {
			if rules[k], err = cleanRule(r, members, covered); err != nil {
				return nil, err
			}
			anyPayer = anyPayer || len(rules[k].Payers) > 0
		}
		if !anyPayer {
			return nil, httpx.BadRequest("Pick who pays for them.")
		}
		out[i] = ledger.Cover{Member: c.Member, Payers: payers, Exceptions: rules}
	}
	return out, nil
}

func cleanRule(r ledger.CoverRule, members, covered map[string]bool) (ledger.CoverRule, error) {
	payers, err := cleanPayers(r.Payers, members, covered)
	if err != nil {
		return ledger.CoverRule{}, err
	}
	if len(r.Categories) > maxCoverCategories || len(r.ExpenseIDs) > maxCoverExpenses {
		return ledger.CoverRule{}, httpx.BadRequest("That is too many expenses to pick one by one.")
	}
	if len(r.Categories)+len(r.ExpenseIDs) == 0 {
		return ledger.CoverRule{}, httpx.BadRequest("Pick which expenses this part is for.")
	}
	for _, c := range r.Categories {
		if !categoryPattern.MatchString(c) {
			return ledger.CoverRule{}, httpx.BadRequest("Unknown category.")
		}
	}
	for _, id := range r.ExpenseIDs {
		if !expenseIDPattern.MatchString(id) {
			return ledger.CoverRule{}, httpx.BadRequest("Unknown expense.")
		}
	}
	return ledger.CoverRule{Categories: append([]string{}, r.Categories...),
		ExpenseIDs: append([]string{}, r.ExpenseIDs...), Payers: payers}, nil
}

// cleanPayers checks who pays: in this trip, once each, and not covered themselves (that would
// pass the bill along a chain, or back to the same person).
func cleanPayers(payers []string, members, covered map[string]bool) ([]string, error) {
	seen := make(map[string]bool, len(payers))
	for _, p := range payers {
		switch {
		case !members[p]:
			return nil, httpx.BadRequest("Everyone in a cover must be in this trip.")
		case covered[p]:
			return nil, httpx.BadRequest("Someone who is covered can't pay for others.")
		case seen[p]:
			return nil, httpx.BadRequest("Someone is picked to pay twice.")
		}
		seen[p] = true
	}
	return append([]string{}, payers...), nil
}
