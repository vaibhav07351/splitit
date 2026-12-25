package public

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func get(t *testing.T, cfg Config, path string) *httptest.ResponseRecorder {
	t.Helper()
	r := chi.NewRouter()
	NewHandler(cfg).Routes(r)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

var full = Config{SupportEmail: "help@example.com", AndroidPackage: "com.example.app",
	AndroidCertSHA256: []string{"AA:BB"}}

func TestPagesRenderWithSafeHeaders(t *testing.T) {
	token := strings.Repeat("aB3_-", 8) + "xyz"
	for path, want := range map[string]string{
		"/privacy":        "What we collect",
		"/delete-account": "Delete your SplitOuting account",
		"/join/" + token:  `href="splitouting://join/` + token + `"`,
	} {
		rec := get(t, full, path)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), want) ||
			!strings.HasSuffix(strings.TrimSpace(rec.Body.String()), "</html>") {
			t.Errorf("%s: status %d, want %q in the page:\n%s", path, rec.Code, want, rec.Body)
		}
		for header, value := range map[string]string{"Referrer-Policy": "no-referrer", "Cache-Control": "no-store"} {
			if got := rec.Header().Get(header); got != value {
				t.Errorf("%s: %s = %q, want %q", path, header, got, value)
			}
		}
		if !strings.Contains(rec.Header().Get("Content-Security-Policy"), "default-src 'none'") {
			t.Errorf("%s: no strict content policy", path)
		}
	}
}

func TestJoinRefusesAnythingButAToken(t *testing.T) {
	rec := get(t, full, "/join/%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E")
	if rec.Code != http.StatusNotFound || strings.Contains(rec.Body.String(), "script>") {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
}

func TestContactIsHiddenWithoutAnEmail(t *testing.T) {
	for _, path := range []string{"/privacy", "/delete-account"} {
		if body := get(t, Config{}, path).Body.String(); strings.Contains(body, "mailto:") {
			t.Errorf("%s shows an empty contact", path)
		}
	}
}

func TestAssetLinks(t *testing.T) {
	body := get(t, full, "/.well-known/assetlinks.json").Body.String()
	if !strings.Contains(body, `"package_name":"com.example.app","sha256_cert_fingerprints":["AA:BB"]`) {
		t.Fatalf("asset links = %s", body)
	}
	if got := strings.TrimSpace(get(t, Config{}, "/.well-known/assetlinks.json").Body.String()); got != "[]" {
		t.Fatalf("without a certificate = %s, want []", got)
	}
}
