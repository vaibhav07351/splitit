# SplitOuting

Split the bill, and see where the money went. A phone app for friend groups and trips:
everyone sees every group expense in full, each person sees what the trip really cost them by
category, and the app proposes the fewest transfers to settle up.

- `frontend/`: Expo app (TypeScript, Expo Router)
- `backend/`: Go API with PostgreSQL
- `docs/`: architecture, engineering standards, security, decisions, API contract, Play Store kit

## Develop (Windows PowerShell)

No Docker or database on this PC: the app always talks to the deployed API, and backend
changes are checked by deploying them.

App (web build at http://localhost:8083, against the live API):

```powershell
cd "d:\Project Apps\splitouting\frontend"
Copy-Item .env.example .env
npm run web
```

Backend change: run the checks below, then deploy and try it in the app.

```powershell
& "d:\Project Apps\splitouting\backend\deploy\deploy.ps1"
```

The script packs `backend/` (never `deploy/.env`), sends it to the server, rebuilds the API
container and waits for `/healthz`. The integration tests (`-tags integration`, real
PostgreSQL) run in CI only.

## Publish the web version

`https://splitouting.expo.app` (EAS Hosting). It does not update by itself: run this after a change.

```powershell
cd "d:\Project Apps\splitouting\frontend"
node scripts/web-deploy.mjs --prod
```

## Checks

```powershell
cd "d:\Project Apps\splitouting\frontend"
npx tsc --noEmit
npm run lint
npm run format:check
npx jest --ci
cd "d:\Project Apps\splitouting\backend"
gofmt -l .
go vet ./...
go test ./...
```

## One-time setup before the first build

1. `cd frontend`, then `npx eas init`, and paste the project id into `EAS_PROJECT_ID` in
   `frontend/app.config.js`.
2. Google Cloud: create OAuth clients (Web, and Android with the EAS and Play signing SHA-1s);
   put the web client id in `frontend/.env` and both ids in the server's `deploy/.env`.
3. Choose the API domain; set `EXPO_PUBLIC_API_URL` for `preview` and `production` in
   `frontend/eas.json` and `SPLITOUTING_DOMAIN` in `backend/deploy/.env`.
