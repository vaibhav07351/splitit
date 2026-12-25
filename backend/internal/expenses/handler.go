package expenses

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

// UserIDFrom returns the signed-in user's id from the request context (auth provides it).
type UserIDFrom func(ctx context.Context) (string, bool)

// Handler exposes the expense, settlement, change-feed and balance endpoints.
type Handler struct {
	svc    *Service
	userID UserIDFrom
}

// NewHandler builds the HTTP layer for the expenses service.
func NewHandler(svc *Service, userID UserIDFrom) *Handler {
	return &Handler{svc: svc, userID: userID}
}

// ProtectedRoutes mounts the routes (the caller adds auth and per-user rate limits).
func (h *Handler) ProtectedRoutes(r chi.Router) {
	r.Put("/groups/{groupID}/expenses/{expenseID}", h.putExpense)
	r.Delete("/groups/{groupID}/expenses/{expenseID}", h.deleteExpense)
	r.Put("/groups/{groupID}/settlements/{settlementID}", h.putSettlement)
	r.Delete("/groups/{groupID}/settlements/{settlementID}", h.deleteSettlement)
	r.Get("/groups/{groupID}/changes", h.changes)
	r.Get("/groups/{groupID}/balances", h.balances)
}

// conflictBody is the 409 answer: the server's current copy, so the phone can show both.
type conflictBody struct {
	Code       string      `json:"code"`
	Message    string      `json:"message"`
	Expense    *Expense    `json:"expense,omitempty"`
	Settlement *Settlement `json:"settlement,omitempty"`
}

func (h *Handler) caller(w http.ResponseWriter, r *http.Request) (string, bool) {
	id, ok := h.userID(r.Context())
	if !ok {
		httpx.WriteError(w, r, httpx.ErrUnauthorized)
	}
	return id, ok
}

func (h *Handler) putExpense(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	var in ExpenseInput
	if err := httpx.DecodeJSON(w, r, &in); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	e, created, err := h.svc.PutExpense(r.Context(), userID, chi.URLParam(r, "groupID"), chi.URLParam(r, "expenseID"), in)
	respond(w, r, statusFor(created), e, err)
}

func (h *Handler) deleteExpense(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	version, ok := versionParam(w, r)
	if !ok {
		return
	}
	e, err := h.svc.DeleteExpense(r.Context(), userID, chi.URLParam(r, "groupID"), chi.URLParam(r, "expenseID"), version)
	respond(w, r, http.StatusOK, e, err)
}

func (h *Handler) putSettlement(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	var in SettlementInput
	if err := httpx.DecodeJSON(w, r, &in); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	st, created, err := h.svc.PutSettlement(r.Context(), userID, chi.URLParam(r, "groupID"), chi.URLParam(r, "settlementID"), in)
	respond(w, r, statusFor(created), st, err)
}

func (h *Handler) deleteSettlement(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	version, ok := versionParam(w, r)
	if !ok {
		return
	}
	st, err := h.svc.DeleteSettlement(r.Context(), userID, chi.URLParam(r, "groupID"), chi.URLParam(r, "settlementID"), version)
	respond(w, r, http.StatusOK, st, err)
}

func (h *Handler) changes(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	since, err := intParam(r, "since")
	if err != nil {
		httpx.WriteError(w, r, httpx.BadRequest("since must be a number."))
		return
	}
	limit, err := intParam(r, "limit")
	if err != nil {
		httpx.WriteError(w, r, httpx.BadRequest("limit must be a number."))
		return
	}
	page, err := h.svc.Changes(r.Context(), userID, chi.URLParam(r, "groupID"), since, int(limit))
	respond(w, r, http.StatusOK, page, err)
}

func (h *Handler) balances(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	b, err := h.svc.Balances(r.Context(), userID, chi.URLParam(r, "groupID"))
	respond(w, r, http.StatusOK, b, err)
}

func versionParam(w http.ResponseWriter, r *http.Request) (int64, bool) {
	v, err := intParam(r, "version")
	if err != nil || v < 1 {
		httpx.WriteError(w, r, httpx.BadRequest("version is required."))
		return 0, false
	}
	return v, true
}

// intParam reads an optional integer query parameter (0 when absent).
func intParam(r *http.Request, name string) (int64, error) {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return 0, nil
	}
	return strconv.ParseInt(raw, 10, 64)
}

func statusFor(created bool) int {
	if created {
		return http.StatusCreated
	}
	return http.StatusOK
}

func respond(w http.ResponseWriter, r *http.Request, status int, body any, err error) {
	var conflict *ConflictError
	switch {
	case errors.As(err, &conflict):
		httpx.WriteJSON(w, http.StatusConflict, conflictBody{
			Code:       "version_conflict",
			Message:    "Someone changed this since you last synced.",
			Expense:    conflict.Expense,
			Settlement: conflict.Settlement,
		})
	case err != nil:
		httpx.WriteError(w, r, err)
	default:
		httpx.WriteJSON(w, status, body)
	}
}
