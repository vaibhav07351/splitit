// Package public serves the pages anyone can open without the app: where an invite link lands,
// the privacy policy, how to delete an account (both required by Google Play), and the file
// Android reads to open invite links straight in the app. None of them touches the database.
package public

import (
	"embed"
	"html/template"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
)

//go:embed pages/*.html
var files embed.FS

// Page views per visitor (IP) per minute: generous for people, a brake on scanners.
const pageViewsPerMinute = 60

// inviteTokenPattern is the shape of a 256-bit token in unpadded base64url (secure.NewSecret).
var inviteTokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

var (
	privacyPage  = page("privacy")
	deletionPage = page("delete-account")
	joinPage     = page("join")
	notFoundPage = page("not-found")
)

func page(name string) *template.Template {
	return template.Must(template.ParseFS(files, "pages/layout.html", "pages/"+name+".html"))
}

// Config holds what the pages show.
type Config struct {
	SupportEmail      string // "" hides the contact lines
	AndroidPackage    string
	AndroidCertSHA256 []string
}

// Handler serves the public pages.
type Handler struct {
	cfg     Config
	limiter *httpx.RateLimiter
}

// NewHandler builds the public pages handler.
func NewHandler(cfg Config) *Handler {
	return &Handler{cfg: cfg, limiter: httpx.NewRateLimiter(pageViewsPerMinute, time.Minute)}
}

// Routes mounts the pages at the site root.
func (h *Handler) Routes(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(pageHeaders, h.limiter.Middleware)
		r.Get("/privacy", h.static(privacyPage))
		r.Get("/delete-account", h.static(deletionPage))
		r.Get("/join/{token}", h.join)
	})
	r.Get("/.well-known/assetlinks.json", h.assetLinks)
}

// pageHeaders: plain HTML with one inline stylesheet, so browsers may run no script, load
// nothing else and frame nothing. An invite link is a secret, so it is never sent on or cached.
func pageHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; "+
			"form-action 'none'; frame-ancestors 'none'; base-uri 'none'")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

type view struct {
	SupportEmail string
	StoreURL     string
	AppLink      template.URL
}

func (h *Handler) render(w http.ResponseWriter, status int, t *template.Template, appLink template.URL) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	v := view{SupportEmail: h.cfg.SupportEmail, AppLink: appLink,
		StoreURL: "https://play.google.com/store/apps/details?id=" + h.cfg.AndroidPackage}
	if err := t.ExecuteTemplate(w, "layout", v); err != nil {
		slog.Error("render public page", "error", err)
	}
}

func (h *Handler) static(t *template.Template) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) { h.render(w, http.StatusOK, t, "") }
}

// join is where an invite link lands when the app isn't installed. It says nothing about the
// trip, or whether the link still works: only a signed-in person learns that, in the app.
func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	token := chi.URLParam(r, "token")
	if !inviteTokenPattern.MatchString(token) {
		h.render(w, http.StatusNotFound, notFoundPage, "")
		return
	}
	// #nosec G203 -- the token was just checked to hold only base64url characters.
	h.render(w, http.StatusOK, joinPage, template.URL("splitouting://join/"+token))
}

// assetLinks proves to Android that this site and the app belong together.
func (h *Handler) assetLinks(w http.ResponseWriter, _ *http.Request) {
	type target struct {
		Namespace    string   `json:"namespace"`
		PackageName  string   `json:"package_name"`
		Fingerprints []string `json:"sha256_cert_fingerprints"`
	}
	type statement struct {
		Relation []string `json:"relation"`
		Target   target   `json:"target"`
	}
	statements := []statement{}
	if len(h.cfg.AndroidCertSHA256) > 0 {
		statements = append(statements, statement{
			Relation: []string{"delegate_permission/common.handle_all_urls"},
			Target: target{Namespace: "android_app", PackageName: h.cfg.AndroidPackage,
				Fingerprints: h.cfg.AndroidCertSHA256},
		})
	}
	httpx.WriteJSON(w, http.StatusOK, statements)
}
