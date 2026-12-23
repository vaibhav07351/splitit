package secure

import (
	"strings"
	"testing"
)

func TestNewIDHasPrefixAndIsUnique(t *testing.T) {
	a, err := NewID("g_")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := NewID("g_")
	if !strings.HasPrefix(a, "g_") || len(a) != 26 || a == b {
		t.Fatalf("ids %q and %q", a, b)
	}
}

func TestSecretIs256BitsAndHashesCompare(t *testing.T) {
	s, err := NewSecret()
	if err != nil {
		t.Fatal(err)
	}
	if len(s) != 43 {
		t.Fatalf("secret length %d, want 43 (32 bytes base64url)", len(s))
	}
	if !Equal(Hash(s), Hash(s)) {
		t.Fatal("same secret must match")
	}
	other, _ := NewSecret()
	if Equal(Hash(s), Hash(other)) {
		t.Fatal("different secrets must not match")
	}
	if Equal("", "") {
		t.Fatal("empty hashes must never match")
	}
}
