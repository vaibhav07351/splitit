package groups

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

// Handler exposes the group endpoints. Each handler decodes, calls one service method, encodes.
type Handler struct {
	svc    *Service
	userID UserIDFrom
}

// NewHandler builds the HTTP layer for the groups service.
func NewHandler(svc *Service, userID UserIDFrom) *Handler {
	return &Handler{svc: svc, userID: userID}
}

// ProtectedRoutes mounts the group routes (the caller adds auth and per-user rate limits).
func (h *Handler) ProtectedRoutes(r chi.Router) {
	r.Get("/groups", h.list)
	r.Post("/groups", h.create)
	r.Get("/groups/{groupID}", h.get)
	r.Patch("/groups/{groupID}", h.update)
	r.Delete("/groups/{groupID}", h.delete)
	r.Patch("/groups/{groupID}/covers", h.setCovers)
	r.Post("/groups/{groupID}/members", h.addMember)
	r.Delete("/groups/{groupID}/members/{memberID}", h.removeMember)
	r.Post("/groups/{groupID}/invites", h.createInvite)
	r.Delete("/groups/{groupID}/invites", h.revokeInvites)
}

// InviteRoutes mounts the invite routes; the caller adds auth and a tight per-IP limit,
// since these take a secret in the path.
func (h *Handler) InviteRoutes(r chi.Router) {
	r.Get("/invites/{token}", h.previewInvite)
	r.Post("/invites/{token}/join", h.join)
}

func (h *Handler) caller(w http.ResponseWriter, r *http.Request) (string, bool) {
	id, ok := h.userID(r.Context())
	if !ok {
		httpx.WriteError(w, r, httpx.ErrUnauthorized)
	}
	return id, ok
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	limit := 0
	if raw := r.URL.Query().Get("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			httpx.WriteError(w, r, httpx.BadRequest("limit must be a number."))
			return
		}
		limit = n
	}
	page, err := h.svc.List(r.Context(), userID, r.URL.Query().Get("cursor"), limit)
	respond(w, r, http.StatusOK, page, err)
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	var in CreateInput
	if err := httpx.DecodeJSON(w, r, &in); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	detail, err := h.svc.Create(r.Context(), userID, in)
	respond(w, r, http.StatusCreated, detail, err)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	detail, err := h.svc.Get(r.Context(), userID, chi.URLParam(r, "groupID"))
	respond(w, r, http.StatusOK, detail, err)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	var in UpdateInput
	if err := httpx.DecodeJSON(w, r, &in); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	group, err := h.svc.Update(r.Context(), userID, chi.URLParam(r, "groupID"), in)
	respond(w, r, http.StatusOK, group, err)
}

func (h *Handler) setCovers(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	var in CoversInput
	if err := httpx.DecodeJSON(w, r, &in); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	group, err := h.svc.SetCovers(r.Context(), userID, chi.URLParam(r, "groupID"), in)
	respond(w, r, http.StatusOK, group, err)
}

// conflictBody is the 409 answer to a stale trip edit: the current group, so the form reloads.
type conflictBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Group   Group  `json:"group"`
}

type addMemberRequest struct {
	DisplayName string `json:"displayName"`
}

func (h *Handler) addMember(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	var req addMemberRequest
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	member, err := h.svc.AddPlaceholder(r.Context(), userID, chi.URLParam(r, "groupID"), req.DisplayName)
	respond(w, r, http.StatusCreated, member, err)
}

func (h *Handler) createInvite(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	invite, err := h.svc.CreateInvite(r.Context(), userID, chi.URLParam(r, "groupID"))
	respond(w, r, http.StatusCreated, invite, err)
}

func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	respondEmpty(w, r, h.svc.Delete(r.Context(), userID, chi.URLParam(r, "groupID")))
}

func (h *Handler) removeMember(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	respondEmpty(w, r, h.svc.RemoveMember(r.Context(), userID, chi.URLParam(r, "groupID"),
		chi.URLParam(r, "memberID")))
}

func (h *Handler) revokeInvites(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	respondEmpty(w, r, h.svc.RevokeInvites(r.Context(), userID, chi.URLParam(r, "groupID")))
}

func (h *Handler) previewInvite(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.caller(w, r); !ok {
		return
	}
	preview, err := h.svc.PreviewInvite(r.Context(), chi.URLParam(r, "token"))
	respond(w, r, http.StatusOK, preview, err)
}

type joinRequest struct {
	ClaimMemberID string `json:"claimMemberId"`
}

func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.caller(w, r)
	if !ok {
		return
	}
	var req joinRequest
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	detail, err := h.svc.Join(r.Context(), userID, chi.URLParam(r, "token"), req.ClaimMemberID)
	respond(w, r, http.StatusOK, detail, err)
}

func respondEmpty(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func respond(w http.ResponseWriter, r *http.Request, status int, body any, err error) {
	var conflict *ConflictError
	if errors.As(err, &conflict) {
		httpx.WriteJSON(w, http.StatusConflict, conflictBody{Code: "version_conflict",
			Message: "Someone else changed this trip.", Group: conflict.Group})
		return
	}
	if err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	httpx.WriteJSON(w, status, body)
}
