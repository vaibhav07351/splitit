# SplitOuting architecture

What the system is. `engineering-standards.md` says how to change it; `security.md` says how
it is protected; `decisions.md` records why it is this way.

## A. System design

### What it does, for whom

Friends on a trip log shared expenses. Everyone sees every group expense in full, each person
sees what the trip really cost them, and the app proposes the fewest transfers to settle up.

Running example (used across the docs): the Nainital trip, 4 members (Vaibhav, Vimal, Ansh,
Singh). Vaibhav pays Rs 1,300 for the paragliding video and photos, shared with Vimal.

1. He types 1300 and "Paragliding video". The name picks Adventure by itself (he could tap
   another tile); he leaves only himself and Vimal in it, and each tile shows Rs 650. He saves.
2. The app saves it on the phone at once (outbox), then sends
   `PUT /v1/groups/g_7f3a/expenses/e_01J...` (the id is made on the phone).
3. The server checks Vaibhav is a member of `g_7f3a`, validates the amounts (shares and
   payers each add up to 130000 paise), stores the expense, and returns it with `version: 1`.
4. Home recomputes: real spend Rs 6,162.33 -> Rs 6,812.33; "You owe Rs 1,912.33" ->
   "Rs 1,262.33". Settle shows 3 transfers, all to Vimal.

### Non-functional needs

| Need | Target |
|---|---|
| Offline | Adding and editing expenses works with no network; syncs later, never twice. Reading shows the last synced copy. |
| Latency | Any screen opens from local data in under 300 ms; network never blocks a tap. |
| Scale (v1) | 1,000 users, groups of 2 to 20 members, up to 2,000 expenses per group. One small VM. |
| Cost | One small server (API + Postgres + Caddy), free tiers elsewhere. |
| Privacy | Minimum data: Google name, email, photo, optional UPI id. Personal expenses visible only to their owner. India DPDP Act 2023. |
| Retention | Data kept while the account exists; account deletion removes the user and anonymises their member rows in shared groups (others' history must still add up). |

### Components

```
 Phone app (Expo, Android first; web build too)        Server (one VM, Docker)
 +---------------------------------------------+      +----------------------------------+
 | Screens -> hooks -> services -> repositories |      | Caddy (HTTPS, headers)           |
 |   local store (AsyncStorage, per key)        | HTTPS|   -> Go API (chi)                |
 |   outbox of pending writes  ---------------------------->  auth / groups / expenses /   |
 |   update gate (GET /v1/config, EAS Update)   |      |      ledger / config modules     |
 +---------------------------------------------+      |   -> PostgreSQL (private network)|
        |  Google Sign-In (ID token)                   +----------------------------------+
        v
   Google (identity only)          EAS Update (JS patches)          Sentry (errors, optional)
```

| Component | Owns | Never does |
|---|---|---|
| App | UI, local copy of the person's groups, outbox, guessing a category from the name, showing balances | Decide what someone may see; its numbers are recomputed from synced data |
| Go API | Identity sessions, group membership, validation, storing expenses, balances and settle plan | Move money; store payment credentials |
| PostgreSQL | Source of truth for everything shared | Be reachable from outside the server |
| Google | Proves who the person is (ID token) | See any expense data |

### Data flow and source of truth

- The server is the source of truth for groups, members, expenses and settlements.
- The phone keeps a local copy and an outbox. Writes go to the local copy first (instant UI),
  then the outbox sends them. Each write carries a client-made id, so a retry after a lost
  response returns the stored copy instead of creating a duplicate.
- Edits carry the `version` they were based on. A stale version gets `409 version_conflict`
  with the server copy; the app shows both and the person picks.
- Reads: the app pulls changes per group with a cursor (`?since=<server_seq>`), paginated.
  The trips list carries each trip's `lastSeq` (the last change that person's feed shows),
  so home pulls only the trips whose saved cursor is behind it. Members are fetched once for
  trips this phone has never opened (4 at a time), then again when a trip is unfolded or opened.
- Money moves outside the app, in the person's own UPI app. v1 records a payment only when
  the payer or receiver taps "I've paid this" / "I've received this". A "Pay" button that
  opens a `upi://pay` link needs each member's UPI id, which is not collected yet (next step).

### Failure modes

| What fails | What happens |
|---|---|
| No network | Writes queue in the outbox ("2 changes waiting"); reads show the local copy |
| Response lost after the server saved | Retry with the same id returns the saved copy (idempotent) |
| Two people edit one expense | Second save gets 409 with the server copy; nothing is overwritten silently |
| Server down / 5xx | Outbox backs off 5 s doubling, cap 5 min; skips the wait on reconnect |
| A write the server refuses (400/403/404) | Parked with Retry / Discard; never silently dropped |
| Member removed from a trip, or the trip deleted | It is missing from the trips list or answers 404; the app drops its local copy, including changes still waiting for it |
| Version check unreachable | App keeps working; no update gate is shown |
| DB slow | `statement_timeout` 15 s; request fails with 503-style error, app retries |

### Scale

- Hot paths: list expenses of one group (index on `(group_id, server_seq)`), compute balances
  of one group (one query summing payers and shares by member; no N+1).
- Balances are computed per request from at most a few thousand rows: cheap at v1 scale. If a
  group grows past ~20k expenses, add a cached balance table updated in the same transaction.
- Every list endpoint is paginated (cursor, max 200 per page).

### Operability

- JSON logs (slog) with request id and route pattern, never raw paths, bodies or tokens.
- `/healthz` pings the DB (503 `db_down` when it fails).
- Config only from env; the server refuses to start with missing or weak secrets.
- Deploy: `docker compose up -d --build` in `backend/deploy`; rollback = previous image tag.
- Backups: none yet (owner's choice for the first release, `decisions.md`).
- Moving to a new address: point its DNS at the server, set `SPLITOUTING_DOMAIN` (new) and
  `SPLITOUTING_OLD_DOMAIN` (previous) in the server's `deploy/.env`, change `EXPO_PUBLIC_API_URL` in
  `frontend/eas.json` and `$Domain` in `deploy.ps1`, deploy, then ship a store build.

## B. Low-level design

### Folder layout

```
frontend/src/
  app/                 routes only (Expo Router), each renders a feature screen
  features/<name>/     screens/ components/ hooks/ services/ repositories/ utils/ types/
    auth/  groups/  expenses/  report/  cover/  settle/  settings/  update/  home/
  shared/              generic: api client, config, errors, logging, storage, sync, ui, utils
  theme/               palettes (light default + dark), tokens, ThemeProvider
backend/
  cmd/api/             main: config, DB, migrations, HTTP server, graceful shutdown
  internal/app/        composition root (router.go) + architecture test
  internal/<module>/   model.go service.go handler.go pgrepo.go (+ tests)
    auth/  groups/  expenses/  ledger/  public/
  internal/platform/   config, db (+ migrations), httpx, monitoring
```

### Modules and their interfaces

| Module | Responsibility | Public surface |
|---|---|---|
| `auth` (Go) | Google ID token -> own session (30-min access JWT + rotating refresh) | `Middleware`, `ClaimsFrom(ctx)` |
| `groups` (Go) | Groups, members (incl. placeholders), invite links, membership checks | `Service.RequireMember(ctx, userID, groupID) (Member, error)`; needs a `ChangeCounter` (the expenses store) for the list's `lastSeq` |
| `public` (Go) | Web pages a browser opens without signing in: privacy policy, account deletion, invite landing, Android App Links file | `NewHandler(...)`; holds no data and reads none |
| `expenses` (Go) | Validate and store expenses and settlements; change feed | handlers under `/v1/groups/{id}/...` |
| `ledger` (Go, pure) | Split maths, balances, covering, settle plan | `Split(...)`, `Balances(...)`, `CoverTransfers(...)`, `SettlePlan(...)` |
| `expenses` (app) | Add/edit form, categories (order and guess learned from the person's trips), local trip copy, outbox and sync | `useTrip()`, `useTripActions()`, `useCategories(uid, groupId)`, `guessCategory(name, history)`, `useSyncEngine(uid)` |
| `report` (app) | "What the trip cost you" (or a friend: the same report from their side, without what they keep private), group total, per person, insights, the full table; the trip screen; the People screen (invite, add, remove, leave, delete) | `useTripReport(uid, groupId)`, `usePersonReport(data, member)`, `tripReport()`, `costOfEach()`, `settleUp()`, `tripInsights()`, `tableRows()` |
| `cover` (app) | Set up who pays for a friend who isn't paying | `CoverScreen`, `CoverSummary` |
| `settle` (app) | Settle plan view, record a payment | `SettleView` |
| `home` (app) | A timeline of trips by year; a trip unfolds to its people, biggest spend and balance; amounts hidden on every start, behind a show/hide switch | `useTripsOverview(uid)`, `tripsByYear()`, `TripTimeline` |

The split and balance maths exist once per side (Go `internal/ledger`, app
`shared/money/ledger.ts`) and both run one set of test cases (`fixtures/ledger-cases.json`),
so the phone and the server can never disagree on a number.

App local storage (AsyncStorage, one key per collection, all prefixed by the account id so
sign-out wipes exactly that account): `<uid>.groups`, `<uid>.group.<id>`, `<uid>.trip.<id>`
(cursor, expenses, settlements, confirmed versions), `<uid>.outbox` (changes waiting, each
tagged with the account that made it). The category order a person arranged is a device
preference (`categoryOrder`), not synced.

### Money rules

- All amounts are integer paise (`int64` in Go, `number` holding an integer in TS).
  Rs 1,230.33 = `123033`. Conversion and formatting live in one helper per side.
- Equal split: `floor(total / n)` each, the remaining paise go one each to the payer first,
  then members in a stable order. Rs 3,691 / 3 -> 123034 (payer), 123033, 123033.
- Percent and shares splits use the same remainder rule.
- Invariants checked on every write: payers sum = total, shares sum = total, every member in
  shares/payers belongs to the group, amount 1 paisa to Rs 10,00,000.
- Balance per member = paid - share + settlements sent - settlements received + covering.
  Sum over a group is always 0 (tested).
- Covering: a trip can say who pays for a friend (`groups.covers`). Shares stay as they are;
  the friend's shares move to the payers as transfers worked out from the bills each time, so
  later bills follow by themselves. A cover has "everything else" plus optional parts by
  category or by single bill; a single bill beats its category. Each part is added up first,
  then split equally once, odd paise to the first payer. Someone who pays for a friend cannot
  be covered themselves. "The trip cost you" = own share + what you cover - what is covered.
- Settle plan: repeatedly match the largest debtor with the largest creditor. At most
  members - 1 transfers; usually the minimum, not always.
- Personal expenses (`kind = personal`) have one share (the owner's), never touch balances
  and are returned only to their owner.

### Data model (PostgreSQL)

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id` (`u_<hex>`), `google_sub` unique, `email`, `display_name`, `photo_url`, `upi_id` null | From Google; UPI id optional, set by the user |
| `sessions` | `id`, `user_id`, `current_hash`, `prev_hash`, `rotated_at`, `expires_at`, `revoked` | Refresh secrets stored hashed only |
| `groups` | `id` (`g_<hex>`), `name`, `starts_on`, `ends_on`, `currency` ('INR'), `covers` jsonb, `created_by`, `version`, `deleted_at` | `covers`: `[{ member, payers, exceptions: [{ categories, expenseIds, payers }] }]`, always read and written whole |
| `members` | `id` (`m_<hex>`), `group_id`, `user_id` null, `display_name`, `removed_at` | `user_id` null = placeholder ("Ansh" before he joins); unique (`group_id`, `user_id`) |
| `invites` | `id`, `group_id`, `token_hash`, `expires_at`, `revoked_at`, `created_by` | 256-bit token, only its SHA-256 stored |
| `expenses` | `id` (client-made `e_<ulid>`), `group_id`, `kind` (shared/personal), `title`, `category`, `amount_paise`, `split_method`, `spent_at`, `created_by_member`, `version`, `server_seq`, `deleted_at` | `server_seq` from a sequence drives the change feed |
| `expense_payers` | (`expense_id`, `member_id`), `amount_paise` | v1 UI uses one payer; model allows several |
| `expense_shares` | (`expense_id`, `member_id`), `amount_paise`, `weight` | `weight` keeps the % or shares input for editing |
| `settlements` | `id` (client-made), `group_id`, `from_member`, `to_member`, `amount_paise`, `paid_at`, `version`, `server_seq`, `deleted_at` | Transfers, never counted as spending |

Deletes are soft (`deleted_at`) so offline phones learn about them through the change feed.

### API (all JSON, all under `/v1`, all protected except auth and config)

| Method and path | Purpose | Notes |
|---|---|---|
| `GET /config` | `minVersion`, `latestVersion`, `criticalUpdateAfter` | Public, for the update gate |
| `POST /auth/google` | ID token -> session | Rate-limited per IP |
| `POST /auth/refresh` | Rotate refresh token | 60 s grace, reuse = theft -> revoke |
| `POST /auth/logout`, `GET /me` | Session end, current user | |
| `GET /groups?cursor=&limit=` | My groups, newest first, each with `myMemberId` and `lastSeq` | Keyset-paginated, max 200; `lastSeq` counts only rows my feed shows |
| `POST /groups` | Create group (+ placeholder members) | Creator becomes a member; max 20 members |
| `GET /groups/{id}` | Group, members, my member id | Member only, else 404 |
| `PATCH /groups/{id}` | Change name and optional dates `{ name, startsOn, endsOn, version }` | Member only, else 404; dates `YYYY-MM-DD`, end not before start; stale `version` gets 409 with the current group |
| `PATCH /groups/{id}/covers` | Set who pays for whom `{ covers, version }` | Member only, else 404; everyone named must be in the trip; replaces the whole list; stale `version` gets 409 with the current group |
| `DELETE /groups/{id}` | Delete the trip for everyone | Only who runs it, else 403 `manager_only`; soft delete, turns off its links |
| `POST /groups/{id}/members` | Add placeholder member | |
| `DELETE /groups/{id}/members/{memberId}` | Remove someone; your own id = leave | Anyone may remove a name nobody joined as; only who runs the trip removes a person (also turns off its links); the last person gets 409 `last_person` |
| `POST /groups/{id}/invites` | New invite link | Returns `token` and `url` once; 7-day expiry |
| `DELETE /groups/{id}/invites` | Turn off every invite link | Any member |
| `GET /invites/{token}` | Preview: group name, placeholders to claim | Signed in; 20/min per IP |
| `POST /invites/{token}/join` | Join, optionally claiming a placeholder | Joining twice returns the same member |
| `GET /groups/{id}/changes?since=&limit=` | Expenses + settlements changed after the cursor | Max 500, deletes included, others' personal expenses left out |
| `PUT /groups/{id}/expenses/{expenseId}` | Create (`baseVersion: 0`) or update | Idempotent create; 409 + server copy on a stale version |
| `DELETE /groups/{id}/expenses/{expenseId}?version=` | Soft delete | |
| `PUT /groups/{id}/settlements/{settlementId}` | Record a payment | Only its payer or receiver |
| `DELETE /groups/{id}/settlements/{settlementId}?version=` | Remove a payment | Only its payer or receiver |
| `GET /groups/{id}/balances` | Balances + settle plan | Computed by `ledger` |
| `DELETE /account` | Delete my account | Personal expenses erased, member rows anonymised, sign-in removed |

Who runs a trip (`managerMemberId` in `GET /groups/{id}`): the person who started it while they are
in it, else the one who joined earliest. The server works it out; nothing is stored.

The full contract is `openapi.yaml`; a Go test fails when a route is missing from it.

### Web version

`https://splitouting.expo.app`: the same Expo app built for browsers, static files on EAS Hosting, published
by `frontend/scripts/web-deploy.mjs`. The API's CORS list (`internal/app/router.go`) and the Google web
sign-in client both name this address, so a new address must be added to both. Invite links still open
the landing page below, not the web version.

### Public web pages (same address, no sign-in, HTML)

| Path | Purpose |
|---|---|
| `/privacy` | Privacy policy, linked from sign-in, Settings and the store listing |
| `/delete-account` | How to delete an account (Google Play needs this link) |
| `/join/{token}` | Where an invite link lands without the app; with it, Android opens the app directly |
| `/.well-known/assetlinks.json` | Tells Android which signing keys may open `/join/` links (`ANDROID_CERT_SHA256`) |

Errors are always `{ "code": "...", "message": "..." }` with the right status (400 validation,
401, 403, 404 for "not yours" too, 409 conflict, 413 too large, 429 with `Retry-After`).

### Update system (from v1)

- Silent patches: EAS Update, `runtimeVersion: fingerprint`, `checkAutomatically: ON_LOAD`,
  `fallbackToCacheTimeout: 0`; "Update ready - Restart" bar when a patch is pending.
- Forced update: `GET /v1/config` `minVersion` -> full-screen "Update required".
- Critical patch: server `criticalUpdateAfter` -> restart after a 3 s notice, never on an
  expense or settle form.
- Store update bar for `latestVersion`; Settings shows the version and "Check for updates".
- Offline or unreadable config never blocks anyone.
