# Agent instructions

Everything an agent needs before touching this repository. Read this first, then
[work.md](./work.md) for current state and the TODO list.

---

## Hard rules

These come from the repository owner and are not negotiable.

1. **`t3` is the working branch; `main` is the deploy branch.** All development
   happens on `t3`; do not commit directly to `main`. When a change is verified,
   merge or fast-forward it into `main`. Only a `main` push/merge triggers image
   publishing and the Argo CD rollout; `t3` pushes run CI only. Do not recreate
   the old `deploy` or `feature-branch` branches.
2. **Never ask for secrets in chat.** No API keys, tokens, private keys, or
   passwords pasted into a conversation. Runtime credentials live in Google
   Secret Manager and Kubernetes, managed by `givilamer2/oracle-vm`. Optional
   local values belong in `.env`, never in source.
3. **Never commit secrets.** No `.env`, no PEM files, no tokens in source.
4. **This repository builds images; it does not deploy.** Oracle VM, Terraform,
   cloud-init, Caddy, Beszel, Argo CD, firewall, and data-volume management live
   in `givilamer2/oracle-vm`. Do not add deployment workflows, SSH steps, or
   infrastructure back here.
5. **Keep the API and game images separate.** The API container must not serve
   the game in production (`SERVE_GAME=0`). The runtime routes `/api/*` and
   `/ws*` to the API, and everything else to the game. An AI Studio/Firebase
   frontend must be replaceable without changing or rebuilding the API image.
6. **Do not claim something works without verifying it.** Run the checks in
   "Verification" below. If you could not verify something, say so explicitly.
7. **Publish immutable ARM64 tags.** The publish workflow pushes the API image
   first, then `<sha>-game`. The game tag is the release marker for
   `oracle-vm`; never publish a mutable `latest` tag or reorder those pushes.
8. **Backend selection lives in `config/game-backend.json`.** Change that file,
   not game source, to switch `custom` vs `firebase`. Do not hardcode the
   selected backend into either image.

---

## What this project is

A 3D isometric campus-life game for NTNU Ålesund, built with React + Three.js,
deployed to a single Oracle Cloud Always Free ARM VM.

- **Repository:** `givilamer2/ntnu-campus-ai-studio`
- **Live:** https://ntnucampus.duckdns.org
- **Branches:** `t3` (working) · `main` (deploy/verified)
- **Runtime:** `givilamer2/oracle-vm` on OCI `VM.Standard.A1.Flex`, 2 OCPU /
  12 GB, `158.101.204.31`, eu-amsterdam-1

---

## Architecture (as deployed)

The runtime is pull-based: this repository publishes images to GHCR, and the
`oracle-vm` cluster runs them. The image split is still the contract.

```
Browser
  │  HTTPS + WSS
  ▼
Caddy Service (k3s, automatic TLS)
  ├── /api/* ──────────►  API pod (:3000)  ──►  SQLite
  │                         │                  /var/lib/ntnu-campus/db/campus.sqlite
  │                         ├── /api/auth/*   scrypt + session tokens
  │                         ├── /api/docs/*   document CRUD
  │                         └── /api/admin/*  admin-only
  ├── /ws* (custom mode) ►  API :3000  (doc:change + player relay)
  │   /ws* (firebase)   ►  no proxy; game returns 404
  ├── everything else ──►  game pod (:80, nginx)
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
| Runtime secrets | Google Secret Manager project `mobile-app-dev-515016` and Kubernetes Secrets, managed by `oracle-vm` |
| Optional Google OAuth | `server/google-oauth.ts` |
| Optional Apple OAuth | `server/apple-oauth.ts` |
| OIDC verification | `server/oidc.ts` |
| Client SDK | `src/services/localBackend.ts` |
| Sync hook | `src/hooks/useCampusFirebaseSync.ts` (name is historical; it is not Firebase) |
| VM monitor | Beszel `0.21.2` hub + agent on the runtime, Caddy port 9443, admin-panel button |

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

This repository only publishes images. `.github/workflows/publish.yml` runs on
pushes/merges to `main` (except docs-only pushes) and on manual dispatch from
`main`. Pushes to `t3` run CI only and do not publish images:

1. type-check, Nakama tests, server/simulation tests, production build;
2. push `<sha>-api` to GHCR;
3. push `<sha>-game` (custom or Firebase build; a configured prebuilt image is
   retagged as `<sha>-game` so it shares the API release SHA).

The API image is pushed first. The `-game` tag is the release marker for
`givilamer2/oracle-vm`, which derives the API tag from the same SHA and rolls
both pods together. This repository never SSHes to the VM.

To publish manually:

```bash
gh workflow run publish.yml --ref main
```

The runtime repository owns backups, the monitor, Caddy, Terraform, and the
data volume. Its `backup.yml`, `terraform.yml`, `audit.yml`, and `add-ssh-key.yml`
workflows replace the old combined deploy workflow.

### Data safety

The API expects its database at `/data/campus.sqlite` and `DATA_DIR=/data`.
Production mounts the persistent OCI block volume there through the
`oracle-vm` Helm chart. Do not add database writes to the game image; it is
stateless and replaceable on its own. The volume is preserved across image
rolls by `oracle-vm`; never initialize or delete it from this repository.

---

## Verification

Run these before claiming a change works:

```bash
bun run lint                              # tsc --noEmit
bun run test                              # 41 tests
bun run build                             # vite build
docker compose -f compose.stack.yaml config   # if Docker is available
# The Helm chart and cluster manifests are validated in oracle-vm.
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
| Adding Terraform/cloud-init/SSH deploy steps here | The runtime lives in `givilamer2/oracle-vm` |
| `bun install --frozen-lockfile` after changing deps | Fails; regenerate `bun.lock` with `bun install` |
| Adding a file under `server/` | Must also be copied in the `Dockerfile.api` runtime stage |
| Recombining API and game into one image | Breaks the explicit split and the AI Studio replacement path |
| Changing the game contract | The game image must listen on 80 and serve the SPA at `/`; `/healthz` is optional |
| Hardcoding the backend choice | Use `config/game-backend.json`; the publish workflow selects the image from it |
| Assuming a push here deploys the VM | Only a `main` push publishes images; Argo CD pulls them from `oracle-vm` |
| Publishing a mutable `latest` tag | `oracle-vm` requires an immutable `<sha>-game` release marker |
| Running `bun test` | Use `bun run test` (tsx test harness) |
| Editing server code while `bun run dev` is running | `tsx server.ts` does not watch; restart the dev server |
| Auto-requesting pointer lock on Play Mode start | It routes every click to the canvas and makes HUD buttons, including Sign In, unreachable. Lock on the first canvas click instead. |
| Exposing the Beszel hub on 8090 | Public access is Caddy `:9443` with Beszel login; the hub is cluster-internal. |
| Forgetting port 9443 in the OCI/runtime firewall | The monitor times out even though Caddy is running. |

---

## Current priorities

See [work.md](./work.md) for the full list.

1. Keep the NTNU IDUN tunnel healthy on the Oracle node (`idun-tunnel.service`),
   with `NTNU_LLM_API_KEY` in `/etc/ntnu-campus.env`. NPCs use NTNU DeepSeek
   Flash first, Gemini as fallback, max 3 concurrent streams. Model choice lives
   only in `config/npc-ai.json`; never expose a picker to players.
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
