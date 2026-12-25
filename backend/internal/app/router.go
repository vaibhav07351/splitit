// Package app is the composition root: it creates every module's real implementations and
// wires them into one HTTP handler. Nothing else in the server constructs dependencies.
package app

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/splitouting-server/internal/account"
	"github.com/vaibhav/splitouting-server/internal/auth"
	"github.com/vaibhav/splitouting-server/internal/expenses"
	"github.com/vaibhav/splitouting-server/internal/groups"
	"github.com/vaibhav/splitouting-server/internal/ledger"
	"github.com/vaibhav/splitouting-server/internal/platform/config"
	"github.com/vaibhav/splitouting-server/internal/platform/httpx"
	"github.com/vaibhav/splitouting-server/internal/public"
)

// authRateLimit is the per-IP limit on sign-in and refresh calls. userRateLimit is the
// per-user limit on everything else: far above normal use, it only stops a runaway or
// abusive client.
const (
	authRateLimit  = 20
	authRateWindow = time.Minute
	userRateLimit  = 300
	userRateWindow = time.Minute
)

// androidPackage is the app's Play Store id (frontend/app.config.js).
const androidPackage = "com.vaibhav07351.splitouting"

// webOrigins are the web app hosts allowed to call the API from a browser (CORS).
// Phones send no Origin and are not affected.
var webOrigins = []string{"splitouting.expo.app", "*.splitouting.expo.app", "localhost:*"}

// NewRouter wires every module and returns the full HTTP handler.
func NewRouter(cfg config.Config, pool *pgxpool.Pool) http.Handler {
	issuer := auth.NewTokenIssuer(cfg.JWTSigningKey, cfg.AccessTokenTTL)
	authSvc := auth.NewService(
		auth.NewPGUsers(pool), auth.NewPGSessions(pool),
		auth.NewIDTokenVerifier(cfg.GoogleWebClientID, cfg.GoogleAndroidClients),
		issuer, cfg.RefreshTokenTTL, cfg.RefreshGrace,
	)
	authHandler := auth.NewHandler(authSvc)
	expensesStore := expenses.NewPGStore(pool)
	// The trips list carries each trip's latest change number, read from the expenses store.
	groupsSvc := groups.NewService(groups.NewPGStore(pool), userNames{authSvc}, expensesStore, cfg.PublicBaseURL)
	groupsHandler := groups.NewHandler(groupsSvc, groups.UserIDFrom(userIDFrom))
	expensesSvc := expenses.NewService(expensesStore, membership{groupsSvc})
	expensesHandler := expenses.NewHandler(expensesSvc, expenses.UserIDFrom(userIDFrom))
	accountHandler := account.NewHandler(account.NewService(groupsSvc, expensesSvc, authSvc),
		account.UserIDFrom(userIDFrom))
	publicHandler := public.NewHandler(public.Config{SupportEmail: cfg.SupportEmail,
		AndroidPackage: androidPackage, AndroidCertSHA256: cfg.AndroidCertSHA256})
	authLimiter := httpx.NewRateLimiter(authRateLimit, authRateWindow)
	inviteLimiter := httpx.NewRateLimiter(authRateLimit, authRateWindow)
	userLimiter := httpx.NewRateLimiter(userRateLimit, userRateWindow)

	r := chi.NewRouter()
	r.Use(httpx.RequestIDMiddleware, httpx.AccessLog, httpx.Recoverer, httpx.CORS(webOrigins))
	r.Get("/healthz", healthHandler(pool))
	publicHandler.Routes(r)
	r.Route("/v1", func(v1 chi.Router) {
		v1.Get("/config", configHandler(cfg))
		v1.Group(func(public chi.Router) {
			public.Use(authLimiter.Middleware)
			authHandler.PublicRoutes(public)
		})
		v1.Group(func(protected chi.Router) {
			protected.Use(authHandler.Middleware)
			protected.Use(userLimiter.MiddlewareBy(func(r *http.Request) string {
				claims, _ := auth.ClaimsFrom(r.Context())
				return claims.Subject
			}))
			authHandler.ProtectedRoutes(protected)
			groupsHandler.ProtectedRoutes(protected)
			expensesHandler.ProtectedRoutes(protected)
			accountHandler.ProtectedRoutes(protected)
		})
		v1.Group(func(invites chi.Router) {
			// Invite tokens are secrets in the path: a tight per-IP limit on top of auth.
			invites.Use(inviteLimiter.Middleware)
			invites.Use(authHandler.Middleware)
			groupsHandler.InviteRoutes(invites)
		})
	})
	return r
}

// userNames lets the groups module read a signed-in user's display name.
type userNames struct{ auth *auth.Service }

func (u userNames) DisplayName(ctx context.Context, userID string) (string, error) {
	user, err := u.auth.Me(ctx, userID)
	if err != nil {
		return "", err
	}
	return user.DisplayName, nil
}

// membership lets the expenses module check who the caller is in a group.
type membership struct{ groups *groups.Service }

func (m membership) RequireMember(ctx context.Context, userID, groupID string) (string, error) {
	member, err := m.groups.RequireMember(ctx, userID, groupID)
	return member.ID, err
}

func (m membership) MemberIDs(ctx context.Context, groupID string) (map[string]bool, error) {
	return m.groups.MemberIDs(ctx, groupID)
}

func (m membership) Covers(ctx context.Context, groupID string) ([]ledger.Cover, error) {
	return m.groups.Covers(ctx, groupID)
}

func userIDFrom(ctx context.Context) (string, bool) {
	claims, ok := auth.ClaimsFrom(ctx)
	return claims.Subject, ok && claims.Subject != ""
}

func healthHandler(pool *pgxpool.Pool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := pool.Ping(r.Context()); err != nil {
			httpx.WriteJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "db_down"})
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
}

func configHandler(cfg config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteJSON(w, http.StatusOK, map[string]string{
			"minVersion":    cfg.MinAppVersion,
			"latestVersion": cfg.LatestAppVersion,
			// Patches published after this time are critical for phones running older code.
			"criticalUpdateAfter": cfg.CriticalUpdateAfter,
		})
	}
}
