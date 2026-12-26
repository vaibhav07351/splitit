# SplitOuting security

Goal: an external pen test (VAPT) finds nothing serious. Checklists used: OWASP ASVS 5.0
level 2 (API), OWASP MASVS v2 (mobile), OWASP API Security Top 10 2023. Users are in India:
DPDP Act 2023 applies.

## 1. Assets

| Asset | Why it matters |
|---|---|
| Session tokens (access JWT, refresh token) | Whoever holds them acts as the person |
| Group data: members, expenses, settlements | Reveals spending and who owes whom |
| Personal expenses | Private to their owner, even inside a shared group |
| Invite links | Anyone holding a live link can join that group |
| Profile: name, email, photo, UPI id | Personal data |
| JWT signing key, DB password, Google client ids | Server secrets |

SplitOuting never holds money or payment credentials. "Pay" only opens the person's own UPI app.

## 2. Trust boundaries

```
 phone app  --HTTPS-->  Caddy  -->  Go API  -->  PostgreSQL (private Docker network)
 (untrusted)            (TLS)      (decides     (never published)
                                    everything)
```

Everything the app sends is untrusted. The server re-checks membership, amounts and
ownership on every request; hiding something in the UI is never the protection.

## 3. Threats (STRIDE) and controls

| Threat | Example | Control | Proven by |
|---|---|---|---|
| Spoofing | Fake Google token | ID token verified locally (`idtoken.Validate`): signature, `aud` = web client, `azp` in the Android list, `email_verified` | auth service tests |
| Spoofing | Stolen refresh token reused | Rotating refresh tokens stored hashed; 60 s grace; reuse later revokes the session | auth service tests |
| Tampering | Client sends shares that do not add up, or a member from another group | Server validates: payers sum = total, shares sum = total, members belong to the group, amount 1 paisa to Rs 10,00,000 | expenses service tests |
| Tampering | Client sets `version`, `created_by`, `server_seq` | Server-owned fields rejected (400) | handler tests |
| Tampering | Stale edit overwrites someone's change | `version` check, 409 with the server copy (expenses, settlements, trip name and dates, covers) | expenses and groups tests |
| Tampering | A cover naming someone outside the trip, or a huge list | Server checks every id is a member of this trip, no one is both payer and covered, and caps parts (10), categories (40) and bills (500); any member may change covers, like any expense | groups tests |
| Repudiation | "I never added that" | Each expense records `created_by_member` and timestamps | data model |
| Info disclosure (IDOR) | Read group B by sending its id | Every route checks membership of the group in the path, and that the record belongs to that group; neutral 404 | one IDOR test per route |
| Info disclosure | Personal expense seen by the group | Personal expenses returned only to their owner | expenses tests |
| Info disclosure | Tokens or invite links in logs | Access log uses the route pattern, not the raw path; no bodies, tokens or emails logged | httpx accesslog tests |
| Info disclosure | Stack traces in errors | Errors are `{code, message}`; unknown errors become a logged generic 500 | httpx tests |
| DoS | Flood sign-in or writes | Rate limits: 20/min per IP on auth and join, 300/min per user elsewhere; 429 + `Retry-After` | httpx tests |
| DoS | Huge bodies or slow clients | Body limit (413), server timeouts (header 5 s, read 15 s, write 30 s, idle 60 s), 64 KiB headers | httpx tests, `cmd/api` |
| Elevation | Join a group without an invite | Invite token: 256-bit random, only SHA-256 stored, constant-time compare, 7-day expiry; any member can turn all links off, and removing a person does it too | groups tests |
| Elevation | A member removes others or deletes the trip | Only who runs the trip may (403 `manager_only`), decided on the server from who created it; the last person cannot leave a trip stranded | groups tests |
| Info disclosure | An invite token leaks from the web landing page | `/join/{token}` never looks the token up or shows trip data; strict CSP, `no-referrer`, `no-store`, not logged, 60/min per IP | public tests |
| Info disclosure | A script injected into the web version steals the session, which a browser can only keep in its own storage | CSP allows scripts from our own address only and calls to our API only; no framing (`frame-ancestors 'none'`); React escapes all text | headers in `frontend/scripts/web-deploy.mjs`, checked after each publish |
| Spoofing | Another app catches invite links | Verified App Links: only apps signed with the keys in `assetlinks.json` open them | public tests |

## 4. Automated checks

| Layer | Tool | Fails on | Where |
|---|---|---|---|
| Secrets | gitleaks (whole history) | any finding | CI `secrets` job; also run locally before the first push |
| Go | `go vet`, gosec (high), govulncheck | any finding | CI `backend` job |
| Go architecture | `internal/app/architecture_test.go` | layer violation | CI |
| TypeScript | `tsc --noEmit` strict, ESLint incl. `eslint-plugin-security`, `no-eval`, `no-console` | error | CI `frontend` job |
| Dependencies | `npm audit --omit=dev` | critical (see 5) | CI `frontend` job |
| Container image | trivy | high or critical with a fix | CI `image` job |
| API contract | `openapi.yaml` lists every route | a missing route | CI `backend` job (router test) |
| Not run yet | OWASP ZAP baseline (API), MobSF (release build), testssl.sh | high | by hand, before Production opens |

GitHub Actions are pinned to commit SHAs. The Go toolchain is pinned in `go.mod`
(`toolchain go1.27.5`), which cleared 19 standard-library advisories present in 1.27.0.

## 5. Known findings (accepted, with reason and exit)

| Finding (npm audit, 22 Dec 2026) | Where it runs | Risk | Exit |
|---|---|---|---|
| `xcode` / `simple-plist` / `plist`, `@expo/config-plugins`, `@expo/config`, `@expo/cli`, `minimatch` (high) | Build tooling only (generating native projects); not in the app bundle | Needs a malicious plist or glob from our own repo | Expo SDK 58 upgrade |
| `decode-uri-component` via `query-string` via `expo-router` (high, DoS on malformed percent-encoding) | In the app, parsing deep links | A crafted link could freeze the person's own app; no data exposure | `expo-router` 58.1.1 (Expo SDK 58) |
| `css-what` via `react-native-svg` (moderate) | In the app, only when parsing SVG CSS, which SplitOuting does not do | None in our use | `react-native-svg` upgrade |
| EAS Update patches are not code-signed | Patch delivery | Someone who takes over the Expo account could push JavaScript to phones. Signing needs a paid Expo plan. Patches still travel over HTTPS from Expo only | Two-factor sign-in on the Expo account now; signing if the plan is upgraded |
| No backups | Server | Losing the server's disk loses every trip | Owner's choice for the first release |

The CI audit gate is `critical` until the SDK 58 upgrade, then returns to `high`.

## 6. Mobile (MASVS)

- Tokens in SecureStore (Keystore/Keychain), never AsyncStorage or logs. The web version has no such store
  and keeps them in browser storage (section 3).
- `android.allowBackup = false`; no extra permissions in v1 (no location, contacts or SMS).
- Release builds: Hermes, minified, not debuggable; Play App Signing.
- EAS Update code signing is not available on the free Expo plan (section 5).
- No WebView; links open in the system browser or the UPI app.

## 7. Privacy (DPDP Act 2023)

- Data collected: Google name, email, photo; expenses and settlements. No UPI id is asked for.
- Privacy policy at `/privacy`, linked from sign-in and Settings; Play data-safety answers are in
  `play-store.md`, written from this list. Change all three together.
- Account deletion in the app (`DELETE /v1/account`) and on a public page: the user row and
  sessions are deleted; their member rows in shared groups are anonymised ("Former member")
  so the group's history still adds up; their personal expenses are deleted.

## 8. Hosting

- SSH keys only, no root login, firewall open only on 22/80/443, automatic security updates.
- Postgres on an internal Docker network with no published port; the API container is
  read-only, runs as non-root (distroless).
- HSTS, `nosniff`, `Referrer-Policy: no-referrer` from Caddy; every API response
  `Cache-Control: private, no-store`.
- No backups yet (section 5).

## 9. Pen-test readiness pack

`architecture.md`, this file, `openapi.yaml`,
a staging server with test accounts, the latest CI scan reports.
