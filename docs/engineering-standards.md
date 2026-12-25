# Engineering standards: how to design and write SplitOuting code

`architecture.md` says WHAT the system is; this file says HOW to design and code any change so
it fits. Lint rules and an architecture test enforce the boundaries (section 8), so a
violation fails CI, not just review.

## 1. The design flow for any change

```
system design (architecture.md) -> feature LLD (section 7) -> code + tests -> docs updated
```

- Small change inside one module (a fix, a field, a string): no LLD; follow sections 2 to 6.
- New feature, module, endpoint, screen flow, or data shape: write the short LLD (section 7)
  in the PR description or the plan BEFORE coding, and agree it.

## 2. Principles, with where they live in our code

| Principle | What it means here | Example |
|---|---|---|
| Single responsibility | One file, one job. Split when it starts doing two. | `store-listing.service.ts` only opens the store page; `external-link.ts` only opens URLs. |
| Dependency rule | UI -> hooks -> services -> repositories/adapters -> SDK. Rules never import infrastructure. | Go `expenses` service depends on a `Store` interface; `pgrepo.go` implements it. |
| Dependency injection | Pass collaborators in; create real ones only in the composition root. | `useStoreReload(subscribe, reload)`; Go wiring in `internal/app/router.go`. |
| Functional core, imperative shell | Decisions are pure functions; I/O at the edges. | Split maths, balances, settle plan, category guess, version compare: pure + unit-tested. |
| Illegal states unrepresentable | Discriminated unions, not loose flags. | `UpdateNotice`, `CheckOutcome`, `FormResult = { ok: true, input } | { ok: false, problem }`. |
| Validate at every boundary | Parse untrusted input once at the edge. | App: zod on every API response. Go: `httpx.DecodeJSON` (size limit, unknown fields rejected). |
| Typed errors | Throw or return typed errors; map to user text only at the UI/HTTP edge. | `ApiError` / `NetworkError` / `AppError`; Go `httpx.APIError{code,message}`. |
| No hidden globals | Singletons only in the composition root. | Providers in `app/_layout.tsx`; Go wiring in `internal/app`. |

## 3. Patterns we use (and only these, unless agreed)

| Pattern | Use it for | Where |
|---|---|---|
| Repository | All persistence (AsyncStorage, SecureStore, SQL) | `features/*/repositories/`, Go `pgrepo.go` |
| Adapter | Wrapping an SDK behind our own interface | `shared/api/client.ts`, `*.adapter.ts` |
| Service | Rules and orchestration; no UI | `features/*/services/`, Go `service.go` |
| State machine | Anything with a lifecycle | outbox item: `queued -> sending -> done / parked` |
| Strategy as data | Split methods | `equal`, `exact`, `percent`, `shares`: one function each, chosen by a key |
| Observer with cleanup | Store changes, connectivity, app state | every subscribe returns its unsubscribe |
| Composition root | Creating and wiring real implementations | `app/_layout.tsx`, `internal/app/router.go` |

Do not add: base classes for reuse, service locators, event buses for direct calls, "manager"
or "helper" grab-bags, barrel files, speculative abstractions.

## 4. Frontend layers and allowed imports (enforced by ESLint)

| Layer | Folder | May import | Must not |
|---|---|---|---|
| Routes | `src/app/` | feature `screens/`, `components/`, `hooks/`, `shared/` | services, repositories, adapters |
| Screens and components | `features/x/screens`, `components` | hooks, components, `shared/ui`, `theme/` | services, repositories, `shared/api`, `shared/storage` |
| Hooks (and providers) | `features/x/hooks` | own services, other features' services and hooks, `shared/` | repositories, adapters, `shared/api`, `shared/storage` |
| Services | `features/x/services` | own repositories/adapters, other features' services, `shared/` | React, `react-native`, `shared/ui`, `theme/`, other features' repositories |
| Repositories and adapters | `features/x/repositories`, `*.adapter.ts` | SDKs, `shared/api`, `shared/storage` | UI |
| Pure helpers | `features/x/utils` | own types, `shared/` | any I/O |
| Shared | `src/shared/`, `src/theme/` | other shared code | `features/`, `app/` |

Platform APIs a service needs (opening a link, "is this web?") go through small
`shared/utils` helpers (`external-link.ts`, `platform.ts`), never a direct `react-native` import.

## 5. Backend layers (enforced by `internal/app/architecture_test.go`)

```
cmd/api -> internal/app (wiring) -> internal/<module> (handler -> service -> Store interface
                                                         <- pgrepo implements it)
                                  -> internal/platform/* (config, db, httpx, monitoring)
```

- `internal/platform/*` imports no module and not `internal/app`.
- Modules import neither `internal/app` nor `cmd`; another module only through its exported
  service interface, never its repository.
- `cmd/*` imports only `internal/app` and `internal/platform/*`.
- Handlers decode, call one service method, encode. No SQL, no rules.
- Every query is parameterised. Every read or write by id also checks the group the caller is
  a member of (IDOR rule); "not yours" answers a neutral 404.
- Server-owned fields (`version`, `server_seq`, `created_by`, timestamps) are set by the
  server; a client that sends them gets 400.

## 6. Coding style

- Strict TypeScript, no `any` (lint error); `unknown` and narrow. Explicit return types on
  exports. `readonly` data. Discriminated unions for state.
- Money: integer paise only, through `shared/money` (app) and `ledger` (Go). Never floats
  for stored or summed amounts.
- Small functions, early returns, no boolean flags that switch behaviour. UI files under ~300
  lines, services under ~500.
- Domain names (`amountPaise`, `settlePlan`), never `data2` or `handleStuff`.
- Every effect, listener and timer cleaned up; every network call has a timeout.
- Never swallow errors: log through `shared/logging/logger` (app) or `slog` (Go) with
  context, then rethrow or return a typed failure. Never log tokens, invite links, emails or
  amounts tied to a person.
- Comments explain WHY, never restate the code.
- Format: Prettier (app, `npm run format`), `gofmt` (Go). `lint` never auto-fixes; `lint:fix`
  is separate and run on purpose.
- Plain ASCII in code, config and commit messages (no curly quotes, no long dashes).

## 7. Feature LLD template (before coding a new feature, module, endpoint or data shape)

```
Feature / roadmap step / one real example with values
Public interface: signatures or endpoints with request and response shapes
Data and state: types, state machine states and transitions, storage keys or tables
Flow: numbered hops, each naming its layer
Errors and failure modes: offline, timeout, bad input, half-written data, retries; what the user sees
Security surface: new input, storage, permission, token, endpoint; the control for each
Non-functional impact: offline, battery/cost, latency, scale, retention
Files: new and changed, each with its layer
Tests: unit, integration, security
```

## 8. Enforcement

| Rule | Tool | Proven by |
|---|---|---|
| Frontend layers | ESLint `no-restricted-imports`, generated per feature plus wildcard fallbacks (`frontend/eslint.config.mjs`) | Deliberate violations via `npx eslint --stdin --stdin-filename <path>` fail; legal imports pass |
| Backend layers | `internal/app/architecture_test.go` | `TestViolationRules` table test, plus the real-code walk |
| Types | `tsc --noEmit` strict, `noUncheckedIndexedAccess` | CI |
| Format | `prettier --check`, `gofmt -l` | CI |
| Security | see `security.md` section 4 | CI |

Never disable a boundary rule to make a change pass; fix the design.

## 9. Done means

- Builds, type-checks, lints and tests pass locally (`npm run typecheck`, `npm run lint`,
  `npm test`; `go vet ./...`, `go test ./...`).
- Everything that uses the changed code still works (callers, screens, endpoints).
- `architecture.md` / `security.md` updated if the structure or threat model changed.
