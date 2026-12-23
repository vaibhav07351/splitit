// Package secure makes random ids and secrets, and hashes and compares secrets, the one way
// the whole server does it (docs/security.md: 256-bit secrets, SHA-256 at rest,
// constant-time compare).
package secure

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"fmt"
)

// NewID returns a URL-safe random id with a readable prefix, e.g. "g_3f9a...".
func NewID(prefix string) (string, error) {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("random id: %w", err)
	}
	return prefix + hex.EncodeToString(buf), nil
}

// NewSecret returns a random 256-bit secret, base64url encoded (43 characters).
func NewSecret() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("random secret: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

// Hash is the SHA-256 of a secret, hex encoded: the only form a secret is stored in.
func Hash(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}

// Equal compares two hashes in constant time; empty values never match.
func Equal(a, b string) bool {
	return a != "" && b != "" && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}
