package app

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/splitit-server/internal/platform/config"
)

// A browser preflight from the web app must get a 204 with CORS headers, not chi's 405.
// The pool is created lazily and never used, so no database is needed.
func TestRouterAnswersWebPreflightOnAuthRoute(t *testing.T) {
	pool, err := pgxpool.New(context.Background(), "postgres://unused@127.0.0.1:1/unused")
	if err != nil {
		t.Fatalf("pool: %v", err)
	}
	defer pool.Close()
	router := NewRouter(config.Config{JWTSigningKey: make([]byte, 32)}, pool)

	req := httptest.NewRequest(http.MethodOptions, "/v1/auth/google", nil)
	req.Header.Set("Origin", "https://splitit.expo.app")
	req.Header.Set("Access-Control-Request-Method", http.MethodPost)
	req.Header.Set("Access-Control-Request-Headers", "content-type")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "https://splitit.expo.app" {
		t.Fatalf("allow origin = %q", got)
	}
}

// The app reads all three version fields to decide between blocking, a dismissible update
// card, and installing a critical patch at once.
func TestConfigHandlerReturnsVersionFields(t *testing.T) {
	cfg := config.Config{
		MinAppVersion:       "0.1.0",
		LatestAppVersion:    "0.2.0",
		CriticalUpdateAfter: "2026-12-03T10:00:00Z",
	}
	rec := httptest.NewRecorder()
	configHandler(cfg)(rec, httptest.NewRequest(http.MethodGet, "/v1/config", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var got map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode: %v", err)
	}
	want := map[string]string{
		"minVersion":          "0.1.0",
		"latestVersion":       "0.2.0",
		"criticalUpdateAfter": "2026-12-03T10:00:00Z",
	}
	for key, value := range want {
		if got[key] != value {
			t.Errorf("%s = %q, want %q", key, got[key], value)
		}
	}
}
