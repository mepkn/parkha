# Parkha

API testing client that saves your workspaces, requests and environments to your account, so they follow you across devices. Inspired by Yaak, which is local only.

## Features

- Workspaces with folders and requests; everything saved to your account and synced live
- Methods, query params, headers, JSON / text / form bodies, bearer and basic auth
- Environments with `{{variables}}`; mark a variable **Local only** and its value is never saved to your account (on web it still passes through the sending proxy when you use it)
- Response viewer: status, time, size, headers, pretty-printed JSON
- Rename folders and requests (double-click), drag requests between folders and to reorder, drag folders to reorder
- Per-workspace history of what you sent; cURL import and "Copy cURL"
- Desktop app (macOS): sends requests from your Mac, so `localhost` and LAN APIs just work, with no CORS limits
- Read-only tools for AI through kunji: list workspaces, requests and environments, read a request, see recent sends (credentials and variable values are never returned)
- Sign in with email + password and a code by email; only emails in `ALLOWED_EMAILS` can sign up

## Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · shadcn/ui (Base UI) · Convex · Convex Auth · Vitest · Wails 3 (Go) · Wails 3 (Go) for the desktop app

## Development

Node 22.18+ (`.nvmrc`). Dev uses a local anonymous Convex backend, never a cloud dev deployment.

```bash
cd backend && npm install
echo 'VITE_CONVEX_URL=' > .env.local          # keeps the variable name the web app reads
CONVEX_AGENT_MODE=anonymous npx convex dev --once   # creates the local anonymous deployment
npm run dev                # in its own terminal: local Convex
npm run setup:auth         # once: JWT keys on the dev deployment
npx convex env set SITE_URL http://localhost:5173
npx convex env set ALLOWED_EMAILS you@example.com
cd ../shared && npm install
cd ../web && npm install && npm run dev
```

Desktop app (needs Go and `wails3`; the UI is the web app built with `VITE_TARGET=desktop`):

```bash
cd desktop && wails3 task dev      # live: web's Vite server inside a native window
wails3 task build DEV=true         # a local build in bin/parkha, pointed at the local Convex
```

Without `RESEND_API_KEY` the sign-up codes are printed in the Convex logs. See `backend/.env.example` and `web/.env.example`.

## Scripts

| Command | What it does |
|---|---|
| `scripts/check.sh` | Typecheck, lint and tests for `backend/`, `shared/` and `web/`, then `go vet` and tests for `desktop/` |
| `scripts/deploy.sh` | Checks, deploys Convex, builds the web app, rsyncs it to the VPS (`DRY_RUN=1` previews) |
| `npm run dev` (`backend/`) | Local Convex backend |
| `wails3 task dev` (`desktop/`) | Desktop app in dev mode |
| `wails3 task package` (`desktop/`) | `bin/parkha.app`; needs `VITE_CONVEX_URL` (the prod URL) and refuses a bundle without `convex.cloud` |
| `npm run dev` (`web/`) | Vite dev server |
| `npm run check` (each folder) | That folder's typecheck, lint and tests |

## Deployment

`scripts/deploy.sh` runs the checks, `convex deploy`, builds `web/` and uploads `web/dist/` to `/var/www/parkha`. `backend/.env.prod.local` holds `CONVEX_DEPLOY_KEY`; `web/.env.prod.local` holds `DEPLOY_HOST`, `DEPLOY_PORT`, `DEPLOY_DIR`. 

```bash
npx convex project create parkha --team praveen-nirmalkar
npx convex deployment create praveen-nirmalkar:parkha:production --type prod --default
cd backend && npx convex deployment token create parkha-deploy --deployment praveen-nirmalkar:parkha:production --save-env .env.prod.local
```

Set `JWT_PRIVATE_KEY`/`JWKS` (`npm run setup:auth -- --prod`), `SITE_URL`, `ALLOWED_EMAILS` and `RESEND_API_KEY` on prod. Caddy, in `/etc/caddy/sites/parkha.caddy`:

```caddy
http://parkha.pknspace.com:8080 {
      root * /var/www/parkha
      try_files {path} /index.html
      encode gzip
      file_server
}
```

## How it works

- Auth: Convex Auth Password provider with email codes (`backend/convex/auth.ts`, `otp.ts`). `ALLOWED_EMAILS` is checked at sign-up and on every request (`lib/access.ts`). Prod env vars: `JWT_PRIVATE_KEY`, `JWKS`, `SITE_URL=https://parkha.pknspace.com`, `ALLOWED_EMAILS`, `RESEND_API_KEY`, `KUNJI_SECRET` (from kunji's registry).
- Sending: browsers can't send arbitrary requests (CORS), so the web app sends through a signed-in Convex action (`backend/convex/send.ts`). It refuses private and loopback addresses, doesn't follow redirects, and caps time (30 s) and response size (2 MB). So the cloud mode can't reach `localhost`. Pick **Send from this browser** next to Send to call `localhost` or LAN APIs straight from the page (the API must allow this origin in its CORS settings; the browser also hides some headers). The desktop app (planned, Wails) will send from Go behind the same `useSender()` function.
- Local-only variables: the saved environment keeps the name only; the value is in `localStorage` (`web/src/lib/local-vars.ts`); each device keeps its own, so the desktop app and the browser don't share them. History stores the URL as typed (`{{variables}}` unfilled), never the filled-in one. Edits to a request autosave shortly after you stop typing.
- Code map: `backend/convex/` (schema, `workspaces`, `requests`, `folders`, `environments`, `history`, `send`), `shared/src/` (variables, request building, cURL, formatting), `web/src/pages/WorkspacePage.tsx` and `web/src/components/workspace/`.
- Desktop: `desktop/` is a Wails 3 app that embeds `../web` built into `desktop/frontend/dist` (`VITE_TARGET=desktop` turns on the Go sender and hides the send-mode picker). `send.go` follows redirects, sets `Host` as written, caps the body at 10 MB and times out at 60 s. `update.go` checks GitHub Releases on launch and from the app menu. Releases: the "Release" workflow (run by hand) builds a universal, unsigned `parkha-macos.zip`; it needs the `VITE_CONVEX_URL` repo secret.
- kunji: `backend/convex/kunji.ts` (tools) and `lib/kunji.ts` (route wiring, copied from chayan) serve `/kunji/tools`, `/kunji/access` and `/kunji/call` on the `.convex.site` URL. All tools are read-only and run as the user kunji names. Auth tokens and passwords, sensitive header values (Authorization, Cookie, API keys, anything named token/secret/password) and all environment variable values are withheld; history shows the URL as typed.
