package app

import (
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// Architecture boundaries (docs/engineering-standards.md section 5), checked on every test run:
//   - internal/platform/* imports no domain module and not internal/app;
//   - domain modules import neither internal/app nor cmd;
//   - cmd/* imports only internal/app and internal/platform/* from this repo.
const modulePath = "github.com/vaibhav/splitouting-server"

// layerOf names the layer of a repo-relative directory like "internal/groups".
func layerOf(dir string) string {
	switch {
	case strings.HasPrefix(dir, "cmd"):
		return "cmd"
	case dir == "internal/app":
		return "app"
	case strings.HasPrefix(dir, "internal/platform"):
		return "platform"
	case strings.HasPrefix(dir, "internal/"):
		return "domain"
	default:
		return "other"
	}
}

// violation explains why `dir` may not import `imp`, or returns "" when it may.
func violation(dir, imp string) string {
	if !strings.HasPrefix(imp, modulePath+"/") {
		return "" // standard library and third-party packages are not layer-checked
	}
	target := strings.TrimPrefix(imp, modulePath+"/")
	from, to := layerOf(dir), layerOf(target)
	switch {
	case from == "platform" && (to == "domain" || to == "app" || to == "cmd"):
		return "platform must not depend on " + to
	case from == "domain" && (to == "app" || to == "cmd"):
		return "domain modules must not depend on " + to
	case from == "cmd" && to != "app" && to != "platform":
		return "cmd may import only internal/app and internal/platform"
	}
	return ""
}

func TestViolationRules(t *testing.T) {
	cases := []struct {
		dir, imp string
		bad      bool
	}{
		{"internal/platform/httpx", modulePath + "/internal/groups", true},
		{"internal/platform/httpx", modulePath + "/internal/app", true},
		{"internal/groups", modulePath + "/internal/app", true},
		{"cmd/api", modulePath + "/internal/groups", true},
		{"internal/groups", modulePath + "/internal/platform/httpx", false},
		{"internal/app", modulePath + "/internal/groups", false},
		{"cmd/api", modulePath + "/internal/app", false},
		{"internal/platform/db", "github.com/jackc/pgx/v5/pgxpool", false},
	}
	for _, c := range cases {
		if got := violation(c.dir, c.imp) != ""; got != c.bad {
			t.Errorf("violation(%q, %q) = %v, want %v", c.dir, c.imp, got, c.bad)
		}
	}
}

func TestCodebaseRespectsLayerBoundaries(t *testing.T) {
	root, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	fset := token.NewFileSet()
	checked := 0
	err = filepath.WalkDir(root, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() || !strings.HasSuffix(path, ".go") {
			return nil
		}
		file, err := parser.ParseFile(fset, path, nil, parser.ImportsOnly)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(root, filepath.Dir(path))
		if err != nil {
			return err
		}
		dir := filepath.ToSlash(rel)
		for _, spec := range file.Imports {
			imp, err := strconv.Unquote(spec.Path.Value)
			if err != nil {
				return err
			}
			if why := violation(dir, imp); why != "" {
				t.Errorf("%s imports %s: %s", filepath.ToSlash(path[len(root)+1:]), imp, why)
			}
		}
		checked++
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if checked == 0 {
		t.Fatal("no Go files found: the walk root is wrong")
	}
}
