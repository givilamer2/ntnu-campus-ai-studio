# Agent instructions

Everything an agent needs before touching this repository. Read this first, then
[work.md](./work.md) for current state and the TODO list.

---

## Hard rules

These come from the repository owner and are not negotiable.

1. **`t3` is the working and deployment branch.** All development happens on
   `t3`; do not commit directly to `main`. `main` mirrors the verified `t3`
   state. Do not recreate the old `deploy` or `feature-branch` branches.
2. **Never ask for secrets in chat.** No API keys, tokens, private keys, or
   passwords pasted into a conversation. Configure deployment credentials in
   Google Secret Manager (see `docs/GCP_SECRET_MANAGER.md`) and other optional
   values in the provider's own console or GitHub Actions secrets UI.
3. **Never commit secrets.** No `.env`, no PEM files, no tokens in source.
4. **Never put firewall or volume setup in `cloud-init.yaml.tftpl`.** Changing
   `user_data` forces instance replacement, which `lifecycle.prevent_destroy`
   correctly blocks. This already caused a failed run (`46279389798`). Both live
   in the deploy step instead.
5. **Never destroy the data volume or the instance.** Both have
   `prevent_destroy`. If a plan wants to replace them, stop and report instead of
   working around it.
6. **Do not claim something works without verifying it.** Run the checks in
   "Verification" below. If you could not verify something, say so explicitly.
7. **Keep the API and game images separate.** The API container must not serve
   the game in production (`SERVE_GAME=0`). Caddy routes `/api/*` to the API;
   `/ws*` goes to the API only in custom mode, and everything else goes to the
   game. An AI Studio/Firebase frontend must be replaceable without changing or
   rebuilding the API image. Never expose the Beszel hub port 8090 publicly; it
   is reachable only through Caddy on 9443, using Beszel’s built-in login.
8. **Backend selection lives in `config/game-backend.json`.** Change that file,
   not game source, to switch `custom` vs `firebase`. Do not hardcode the
   selected backend into either image. In Firebase mode Caddy must not proxy
   `/ws` to the custom API.

---

## What this project is

A 3D isometric campus-life game for NTNU Ålesund, built with React + Three.js,
deployed to a single Oracle Cloud Always Free ARM VM.

- **Repository:** `givilamer2/ntnu-campus-ai-studio`
- **Live:** https://ntnucampus.duckdns.org
- **Branch:** `t3` (working/deployment) · `main` (verified mirror)
- **VM:** OCI `VM.Standard.A1.Flex`, 2 OCPU / 12 GB, `158.101.204.31`,
  eu-amsterdam-1

---

## Architecture (as deployed)

```
Browser
  │  HTTPS + WSS
  ▼
Caddy (:443, automatic TLS)
  ├── /api/* ──────────►  API container (:3001)  ──►  SQLite
  │                         │                       /var/lib/ntnu-campus/db/campus.sqlite
  │                         ├── /api/auth/*        scrypt + session tokens
  │                         ├── /api/docs/*        document CRUD
  │                         └── /api/admin/*       admin-only
  ├── /ws* (custom mode) ►  API :3001  (doc:change + player relay)
  │   /ws* (firebase)   ►  no proxy; game returns 404
  ├── everything else ──►  game container (:3000, nginx)
  │                           ├── custom: Vite build in src/
  │                           └── firebase: AI Studio snapshot in firebase-game/
  └── https://<domain>:9443 ─►  Beszel hub (:8090, built-in login) ─► agent
```

| Concern | File |
|---|---|
| Storage | `server/db.ts` — documents, users, sessions, OAuth codes, email tokens, bans, kicks |
| Auth | `server/auth.ts` — scrypt passwords, opaque 30-day sessions, email verification/reset |
| REST | `server/api.ts` |
| Realtime documents | `server/realtime.ts` — scoped change feed |
| Realtime players | `server/player-relay.ts` — speed validation, corrections, AOI snapshots |
| Rate limits | `server/rate-limit.ts` |
| Email | `server/mailer.ts` — Resend/SMTP, dev links outside production |
| Backups | `server/backups.ts`, `server/backup-cli.ts` |
| Deployment secrets | Google Secret Manager project `mobile-app-dev-515016`, fetched via GitHub OIDC Workload Identity Federation |
| Optional Google OAuth | `server/google-oauth.ts` |
| Optional Apple OAuth | `server/apple-oauth.ts` |
| OIDC verification | `server/oidc.ts` |
| Local NPC fallback | `server/local-npc.ts` |
| Client SDK | `src/services/localBackend.ts` |
| Sync hook | `src/hooks/useCampusFirebaseSync.ts` (name is historical; it is not Firebase) |
| VM monitor | Beszel `0.21.2` hub + agent, Caddy port 9443, admin-panel button |

Runs on `node:sqlite` in dev and `bun:sqlite` in the production image.

### Things that are NOT true any more

Agents repeatedly get these wrong because old docs and file names are misleading:

- **Firebase is gone from the current custom game.** No Firestore, no RTDB, no
  Firebase Auth. `src/firebase.ts` is a 20-line compatibility shim. A vendored
  AI Studio Firebase game lives in `firebase-game/` and is selected through
  `config/game-backend.json`; it has its own `firebase` dependency. Never add
  Firebase to the API image.
- **Nakama is NOT deployed and is not required.** The native
  `server/player-relay.ts` implements authoritative movement validation,
  corrections, area-of-interest snapshots, and kick/ban handling. The Nakama
  files remain an optional local prototype.
- **The live player relay is consumed.** `localBackend` dispatches `player:*`
  messages; do not remove that path or multiplayer silently reverts to 3.5 s
  checkpoints.
- **Subscriptions are scoped server-side.** Inbox/friendship events only reach
  participants and admin collections only reach admins.
- **`useCampusFirebaseSync.ts` is not Firebase.** The filename is legacy. It
  talks to `localBackend`.
- **The API container is not stateless.** It mounts a persistent data volume. The game container is stateless and replaceable on its own.

---

## Deployment

Push-triggered deploys work again; `gh workflow run deploy.yml --ref main` is
also supported. Read-only Always Free audit:

```bash
gh workflow run deploy.yml --ref main -f audit_only=true
```

The workflow builds the ARM64 API image and the selected game image (current
custom, vendored AI Studio Firebase, or a configured prebuilt Firebase image),
pushes the applicable image(s) to GHCR,
applies Terraform, updates DuckDNS, deploys over SSH, and verifies public HTTPS.
A failed health check rolls the pair back automatically. `Dockerfile.api`
contains no game bundle; `Dockerfile.game` contains no server code or database.

To replace only the game with a prebuilt image:

```bash
gh workflow run deploy-game.yml --ref main \
  -f game_image=ghcr.io/OWNER/REPOSITORY:<full-commit-sha>-game
```

The game-only workflow leaves the API container, Caddy routes, and data volume
untouched and restores the previous game if the new one fails its health check.

SSH key management:

```bash
gh workflow run add-ssh-key.yml --ref main \
  -f public_key='ssh-ed25519 AAAA... user@example.com'
```

The workflow uses the deployment key to append idempotently to `ubuntu`'s
`authorized_keys`. It does not touch Terraform or cloud-init.

Backups:

```bash
gh workflow run deploy.yml --ref main -f backup_only=true
```

The `backup` job also runs on the daily schedule (02:17 UTC), creates a SQLite
snapshot, copies it off the VM, and uploads it to OCI Object Storage. The
repository default branch is `main`, so GitHub schedules this workflow from
the correct branch. The server's own daily local snapshots remain active too.

### Data safety

`infra/deploy-stack.sh` formats the data volume **only** when `blkid` reports no
filesystem, then mounts it at `/var/lib/ntnu-campus` and passes it to the API
container as `DATA_DIR=/data`. The game container never mounts it. An existing
database is never wiped. This was verified by creating an account, redeploying,
and confirming it still existed.

---

## Verification

Run these before claiming a change works:

```bash
bun run lint                              # tsc --noEmit
bun run test                              # 41 tests
bun run build                             # vite build
cd infra/terraform && terraform validate
# If Docker is available:
docker compose -f compose.stack.yaml config
```

`bun test` alone is not the harness; use the `test` script.

For backend changes, also smoke-test the API:

```bash
curl -s https://ntnucampus.duckdns.org/api/health
# expect {"ok":true,...,"backend":"local"}
```

---

## Code conventions

- **TypeScript strict.** `tsc --noEmit` must stay clean.
- **Surgical changes.** Fix the bug in front of you; do not refactor adjacent
  code or reformat files.
- **Comment only what needs explaining.** No narration of obvious code.
- **Server decides authorization.** Never trust a client-supplied `ownerUid`,
  `isAdmin`, or session identity. `server/api.ts` sets ownership itself.
- **Validate and clamp at the boundary.** Coordinates, string lengths, and
  numeric ranges are clamped server-side. SQL filter operators are allow-listed.
- **Guest writes are limited to public sandbox collections** and rate-limited.
  Do not add `campus_inbox` or `campus_friendships` to the guest allow-list.
- **Keep the sync hook's public API stable.** `App.tsx` and the components depend
  on the exact shape returned by `useCampusFirebaseSync`. Changing it cascades
  into many files.

### Simulation timing (easy to break)

- `stepSimulation` (NPCs, world) runs on a **fixed 20 Hz step** for determinism.
- `stepHumanPlayers` (local control + remote interpolation) runs **every rendered
  frame** with `dt`. Moving it back inside the fixed loop reintroduces the
  movement jitter that was already fixed once.
- The Play Mode camera follows the avatar in exact 1:1 lockstep, so any stutter
  in player movement is immediately visible as camera stutter.

### Mobile input (easy to break)

- The virtual joystick must reset on modal open, on unmount, and on a global
  `pointerup`/`pointercancel`/`blur` filtered to the owning pointer. Otherwise it
  latches a direction and the avatar walks forever.
- Play Mode sets `enablePan = false`, so the touch mode must be
  `ONE: TOUCH.ROTATE`. `TOUCH.PAN` is a silent no-op when panning is disabled.
  The gesture mode is applied every frame for this reason.

---

## Known traps

| Trap | Why |
|---|---|
| Editing `cloud-init.yaml.tftpl` | Forces instance replacement; blocked by `prevent_destroy` |
| `bun install --frozen-lockfile` after changing deps | Fails; regenerate `bun.lock` with `bun install` |
| Adding a file under `server/` | Must also be copied in the `Dockerfile.api` runtime stage |
| Recombining API and game into one image | Breaks the explicit split and the AI Studio replacement path |
| Changing the game contract | The game image must listen on 80 and serve the SPA at `/`; `/healthz` is optional |
| Hardcoding the backend choice | Use `config/game-backend.json`; the deploy workflow selects the image from it |
| Assuming push-to-deploy is broken | Pushes to `main` deploy; manual dispatch is also available |
| Trusting `DEPLOYMENT.md` history | It described Firebase long after the migration; keep docs current |
| Running `bun test` | Use `bun run test` (tsx test harness) |
| Editing server code while `bun run dev` is running | `tsx server.ts` does not watch; restart the dev server |
| Auto-requesting pointer lock on Play Mode start | It routes every click to the canvas and makes HUD buttons, including Sign In, unreachable. Lock on the first canvas click instead. |
| Exposing the Beszel hub on 8090 | Keep it on host loopback; public access is Caddy `:9443` with Beszel login. |
| Forgetting port 9443 in Terraform or iptables | The monitor will time out even though Caddy is running. |

---

## Current priorities

See [work.md](./work.md) for the full list.

1. Configure Google/Apple OAuth, email delivery, and the Gemini API key
   (`ntnu-gemini-api-key` in Secret Manager) when credentials are available.
   NPCs reply only through AI, and only when a player messages them directly.
2. Keep the native relay and its client consumer healthy; re-run the load test
   after significant realtime changes.
3. Import old Firebase player profiles if the exported data is recovered.
4. When a newer AI Studio build is ready, re-vendor `firebase-game/` or set
   `firebaseImage`; keep the API image and SQLite data unchanged.

---

## Environment notes

- Windows dev machine; use PowerShell syntax and backslash paths.
- `node:sqlite` emits an `ExperimentalWarning` on Node 22 — harmless.
- The local OCI CLI credentials on the dev machine are stale (expired session
  token, unregistered API key). Use the CI audit job for OCI queries instead of
  trying to authenticate locally.
- Browser automation tooling has been unavailable in past sessions; if it is
  unavailable, say the UI is unverified rather than implying it was tested.
