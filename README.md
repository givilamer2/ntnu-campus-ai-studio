# NTNU Ålesund — Campus Liv

The NTNU Ålesund campus game: React + Three.js frontend, Bun/Express API,
SQLite, and a WebSocket player relay.

- **Live:** https://ntnucampus.duckdns.org
- **Working branch:** `t3` · **Deploy branch:** `main`
- **Runtime deployment:** [`givilamer2/oracle-vm`](https://github.com/givilamer2/oracle-vm) (k3s + Argo CD, pull-based)
- **Current backend:** `firebase` (AI Studio frontend in `firebase-game/`)

This repository builds the game. It does **not** provision the VM, manage TLS,
or deploy containers. Work on `t3`; a push, merge, or fast-forward to `main`
publishes the ARM64 API and game images to GHCR; the Kubernetes cluster pulls
the new release tag from `oracle-vm`. Pushes to `t3` run CI only and never
publish images.

## Layout

| Path | Purpose |
| --- | --- |
| `src/`, `server/`, `server.ts` | Custom game, API, WebSocket relay, auth |
| `firebase-game/` | Optional AI Studio Firebase frontend |
| `nakama/` | Optional local Nakama prototype; not deployed |
| `docker/` | nginx and local Caddy config used by the images |
| `Dockerfile.api` | Bun/Express API image |
| `Dockerfile.game` | Static custom game image (nginx) |
| `Dockerfile.game.firebase` | Static AI Studio Firebase image |
| `config/game-backend.json` | Backend switch: `custom` or `firebase` |
| `compose.yaml` | Local Nakama prototype |
| `compose.stack.yaml` | Local API + game + Caddy stack |

## Images

`.github/workflows/publish.yml` runs only on pushes to `main` (and manual
dispatch from `main`):

1. type-check, Nakama tests, server/simulation tests, production build;
2. build and push `ghcr.io/givilamer2/ntnu-campus-ai-studio:<sha>-api`;
3. build and push `<sha>-game` (custom or Firebase build; a configured
   prebuilt image is retagged as `<sha>-game` so it shares the API release SHA).

The API image is pushed first, then the game image. The game tag is the release
marker for `oracle-vm`: a new `-game` tag proves that both images exist for that
commit, and the Helm chart derives the API tag from the same SHA.

Image contract for any game build:

- listen on container port `80`;
- serve the SPA at `/` with history fallback;
- optionally serve `GET /healthz`;
- leave `/api` and `/ws` to the proxy.

The production runtime routes `/api/*` and `/ws*` to the API and everything else
to the game, all on one HTTPS origin.

### Switching the game build

`config/game-backend.json` is the only switch:

```json
{
  "backend": "firebase",
  "firebaseImage": ""
}
```

Production currently selects `firebase`, so `https://ntnucampus.duckdns.org`
serves the AI Studio frontend.

- `custom` builds `Dockerfile.game`.
- `firebase` builds `Dockerfile.game.firebase` from `firebase-game/`, or uses
  `firebaseImage` when it is an immutable ARM64 `ghcr.io/...:<full-sha>-game`
  image that follows the contract above. The publish workflow retags that
  image as this repository's `<current-sha>-game`, keeping the release marker
  and API image on the same commit.

Commit the one-line change and push; the publish workflow tags the result.

## Local development

```bash
bun install
bun run dev          # API + Vite dev server
bun run lint         # tsc --noEmit
bun run test         # tsx test harness (not `bun test`)
bun run build
```

Two-container local stack:

```bash
docker compose -f compose.stack.yaml up --build
# http://localhost:8080
```

Nakama prototype:

```bash
cp nakama/.env.example .env
# set NAKAMA_DB_PASSWORD
docker compose up --build postgres nakama
```

The Nakama stack is loopback only and is not part of production.

## Deployment

The VM, Caddy, TLS, SQLite volume, Beszel monitor, backups, and Argo CD live in
`givilamer2/oracle-vm`. That repository pins this repository's image tag in
`apps/ntnu-campus/values-prod.yaml` and updates it from GHCR automatically.

A rollback is a Git revert of that one value, not a rebuild of the game.
