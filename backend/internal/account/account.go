// Package account deletes a person's account across modules (Play Store requirement,
// docs/security.md section 7). Each step is safe to repeat, so a deletion that fails half way
// finishes on the next try.
package account

import (
	"context"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

// Groups is what account deletion needs from the groups module.
type Groups interface {
	MemberIDsOfUser(ctx context.Context, userID string) ([]string, error)
	ForgetUser(ctx context.Context, userID string) error
}

// Expenses is what account deletion needs from the expenses module.
type Expenses interface {
	ErasePersonal(ctx context.Context, memberIDs []string) error
}

// Accounts is what account deletion needs from the auth module.
type Accounts interface {
	DeleteAccount(ctx context.Context, userID string) error
}

// Service deletes accounts.
type Service struct {
	groups   Groups
	expenses Expenses
	accounts Accounts
}

// NewService wires account deletion.
func NewService(groups Groups, expenses Expenses, accounts Accounts) *Service {
	return &Service{groups: groups, expenses: expenses, accounts: accounts}
}

// Delete erases the person's personal expenses, anonymises them in shared groups (so other
// people's history still adds up), then removes their sign-in and user row.
func (s *Service) Delete(ctx context.Context, userID string) error {
	memberIDs, err := s.groups.MemberIDsOfUser(ctx, userID)
	if err != nil {
		return fmt.Errorf("find memberships: %w", err)
	}
	if err := s.expenses.ErasePersonal(ctx, memberIDs); err != nil {
		return fmt.Errorf("erase personal expenses: %w", err)
	}
	if err := s.groups.ForgetUser(ctx, userID); err != nil {
		return fmt.Errorf("anonymise memberships: %w", err)
	}
	return s.accounts.DeleteAccount(ctx, userID)
}

// UserIDFrom returns the signed-in user's id from the request context.
type UserIDFrom func(ctx context.Context) (string, bool)

// Handler exposes DELETE /account.
type Handler struct {
	svc    *Service
	userID UserIDFrom
}

// NewHandler builds the HTTP layer for account deletion.
func NewHandler(svc *Service, userID UserIDFrom) *Handler {
	return &Handler{svc: svc, userID: userID}
}

// ProtectedRoutes mounts the route (the caller adds auth).
func (h *Handler) ProtectedRoutes(r chi.Router) {
	r.Delete("/account", h.delete)
}

func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userID(r.Context())
	if !ok {
		httpx.WriteError(w, r, httpx.ErrUnauthorized)
		return
	}
	if err := h.svc.Delete(r.Context(), userID); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
