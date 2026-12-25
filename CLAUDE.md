# SplitOuting: engineering conventions

Expense splitting for friend groups and trips, with "what did I really spend" insights.
Frontend: Expo (React Native) + TypeScript + Expo Router. Backend: Go + PostgreSQL.

## Hard rules for this project

- **Standalone product.** Nothing shared with any other app (SnookIt/snooker included): no
  code imports, packages, domain, branding, server or database. Copying a pattern is fine.
- Read `docs/architecture.md`, `docs/engineering-standards.md` and `docs/security.md` before
  designing anything; keep them current when structure or threats change.
- Money is integer paise everywhere. Never floats for stored or summed amounts.
- Every route checks group membership; "not yours" is a neutral 404 (IDOR rule).
- Plain ASCII in code, config and commit messages.

## Projects and commands

| Path | What | Build / test / lint |
|---|---|---|
| `frontend/` | Expo app (Android first, web build too) | `npm start` · `npm run typecheck` · `npm run lint` · `npm run format:check` · `npm test` |
| `backend/` | Go API | `go build ./...` · `go vet ./...` · `go test ./...` · `gofmt -l .` |
| `backend/deploy/` | Docker Compose on the server: Caddy + API + Postgres | Deploy from this PC: `deploy.ps1` |
| `docs/` | Architecture, standards, security, decisions | none |

Run commands from inside the folder they belong to. `lint` never auto-fixes (`lint:fix` does);
after `lint:fix`, run `format`.

## Verify before calling work done

1. `frontend/`: `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npx jest --ci`
2. `backend/`: `gofmt -l .` (empty), `go vet ./...`, `go vet -tags integration ./...`, `go test ./...`;
   then deploy with `backend/deploy/deploy.ps1` and check the change in the app against the
   live API. No Docker or database on the dev PC (owner's choice): never set one up, never
   suggest it. Integration tests against real PostgreSQL run in CI only.
3. UI changes: look at it in the web build via Playwright (mobile emulation), light and dark.

## Layers (enforced: ESLint in the app, `internal/app/architecture_test.go` in Go)

- App: routes (thin) -> screens/components -> hooks -> services -> repositories/adapters.
  `shared/` and `theme/` never import features. See `docs/engineering-standards.md` section 4.
- Go: `cmd` -> `internal/app` (wiring) -> modules (handler -> service -> store interface <-
  pgrepo) -> `internal/platform`. Handlers hold no SQL and no rules.

## Self-update (ships in every release)

EAS Update patches (fingerprint runtime), `GET /v1/config` min/latest version and
`criticalUpdateAfter`, "Update required" gate, update bars, Settings "Check for updates".
Code: `frontend/src/features/update/`. Publish patches with `npm run update:prod -- "msg"`
(never plain `eas update`: the script pins the production API URL from `eas.json`).
