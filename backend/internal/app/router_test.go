package app

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/splitouting-server/internal/platform/config"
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
	req.Header.Set("Origin", "https://splitouting.expo.app")
	req.Header.Set("Access-Control-Request-Method", http.MethodPost)
	req.Header.Set("Access-Control-Request-Headers", "content-type")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "https://splitouting.expo.app" {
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

// docs/openapi.yaml must describe every /v1 endpoint, so it never falls behind the code.
func TestOpenAPIDescribesEveryEndpoint(t *testing.T) {
	raw, err := os.ReadFile("../../../docs/openapi.yaml")
	if err != nil {
		t.Fatalf("read the API description: %v", err)
	}
	described := map[string]bool{}
	path := ""
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimRight(line, "\r")
		switch key := strings.TrimSuffix(strings.TrimSpace(line), ":"); {
		case strings.HasPrefix(line, "  /"):
			path = key
		case strings.HasPrefix(line, "    ") && !strings.HasPrefix(line, "     "):
			described[strings.ToUpper(key)+" "+path] = true
		}
	}
	pool, err := pgxpool.New(context.Background(), "postgres://unused@127.0.0.1:1/unused")
	if err != nil {
		t.Fatalf("pool: %v", err)
	}
	defer pool.Close()
	routes, ok := NewRouter(config.Config{JWTSigningKey: make([]byte, 32)}, pool).(chi.Routes)
	if !ok {
		t.Fatal("the router can't be walked")
	}
	checked := 0
	err = chi.Walk(routes, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if strings.HasPrefix(route, "/v1/") {
			checked++
			if !described[method+" "+route] {
				t.Errorf("%s %s is missing from docs/openapi.yaml", method, route)
			}
		}
		return nil
	})
	if err != nil || checked == 0 {
		t.Fatalf("walked %d routes: %v", checked, err)
	}
}
