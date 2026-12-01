# Work log

Living record of what has been built, what is running, and what is left.
Update this file instead of keeping a separate handover document.

- **Repository:** `givilamer2/ntnu-campus-ai-studio`
- **Deployment branch:** `t3`
- **Stable mirror:** `main`
- **Live site:** https://ntnucampus.duckdns.org
- **Last updated:** 2026-12-01
- **Migrated from:** `givilamer2/NTNU-Campus-Oracle`; `givilamer2/NTNU-Campus` is the relic

### Migration status

- The full deployment history and all workflows were moved into `t3` in this repository. `main` is a stable mirror. The old `deploy` and `feature-branch` branches are gone.
- Repository variables were copied.
- The deploy workflow reads deployment credentials from Google Secret Manager
  via Workload Identity Federation. The GCP project, service account, WIF pool,
  three secrets, and the three `GCP_*` repository variables are created.
- `SSH_HOST_KEY_FINGERPRINT` is set in this repository.
- Audit, backup, and full deploy have all run green from this repository.
- Production now deploys from `givilamer2/ntnu-campus-ai-studio` `t3`; the Oracle and relic repos are no longer deployment sources.

---

## Current architecture

```
Browser
  │  HTTPS + WSS (token in the WS query string)
  ▼
Caddy (:443, automatic TLS)
  ├── /api/* ──────────►  API container (:3001)
  │                         ├── /api/auth/*    scrypt, sessions, email tokens,
  │                         │                   Google/Apple OAuth, rate limits
  │                         ├── /api/docs/*    document CRUD + scoped reads
  │                         ├── /api/admin/*   roles, bans, kicks, moves, backups
  │                         ├── /api/npc/*     Gemma 4 only (AI key required)
  │                         └── SQLite  /var/lib/ntnu-campus/db/campus.sqlite
  │                                           (50 GB OCI block volume)
  ├── /ws* (custom) ───►  API :3001  scoped doc:change + player relay
  │   /ws* (firebase) ─►  no proxy; game returns 404
  ├── everything else ──►  game container (:3000, nginx)
  │                           ├── custom: Vite build in src/
  │                           └── firebase: AI Studio snapshot in firebase-game/
  └── https://<domain>:9443 ─►  Beszel hub (:8090) + agent
```

The API and game are separate Docker images. `Dockerfile.api` has no game
bundle; `Dockerfile.game` has no server code or database. Caddy is the only
public listener, so both game variants still use one origin. The custom game
uses `/api` and `/ws`; the AI Studio Firebase game uses Firestore and only calls
`/api` for NPC dialogue.

**The current custom game is Firebase-free.** No Firestore, no RTDB, no Firebase
Auth, no Google identity dependency. The `firebase` package is uninstalled from
the root app and all rules/config files are deleted there. The AI Studio
Firebase frontend now lives in `firebase-game/` and is selected by
`config/game-backend.json`; the API image stays Firebase-free.

**The native relay is the realtime backend.** `server/player-relay.ts` validates
movement speed, sends corrections, publishes 10 Hz area-of-interest snapshots,
and handles leave/kick/ban events. The browser consumes those packets instead of
ignoring them. Nakama remains an optional local prototype, not a production
dependency.

### Infrastructure

| Item | Value |
|---|---|
| VM | OCI `VM.Standard.A1.Flex`, 2 OCPU / 12 GB, eu-amsterdam-1 |
| Public IP | `158.101.204.31` |
| Boot volume | 50 GB |
| Data volume | 50 GB, `/dev/oracleoci/oraclevdb` → `/var/lib/ntnu-campus` |
| Terraform state | OCI bucket `ntnu-campus-tfstate` |
| Backups | Daily local snapshots + on-demand deploy-workflow backup → OCI Object Storage |
| VM monitor | Beszel `0.21.2` hub + agent on `127.0.0.1:8090`, Caddy TLS `:9443` |
| Always Free usage | 2/4 OCPU, 50/200 GB storage — within limits |

Both the instance and the data volume have `prevent_destroy`.

---

## Work completed

### Deployment pipeline

- GitHub Actions workflow `.github/workflows/deploy.yml` builds the ARM64 API image and the selected game image (current custom, vendored AI Studio Firebase, or configured prebuilt), pushes the applicable image(s) to GHCR,
  applies Terraform, updates DuckDNS, deploys over SSH, and verifies public HTTPS.
- Push-triggered deploys are working again (verified by runs `46485448113`,
  `46322938342`, `46322583464`, `46321525034`, `46320611198`). Manual dispatch is no longer required.
- Read-only Always Free audit: `gh workflow run deploy.yml --ref main -f audit_only=true`.
- The deploy workflow's `backup` job runs daily at 02:17 UTC and on demand. It
  creates a consistent SQLite backup inside the container, copies it off the
  VM, and uploads it to OCI Object Storage. Run it explicitly with
  `gh workflow run deploy.yml --ref main -f backup_only=true`.
- Replace only the game with a prebuilt image:
  `gh workflow run deploy-game.yml --ref main -f game_image=ghcr.io/OWNER/REPOSITORY:<sha>-game`.
- Add an owner SSH key:
  `gh workflow run add-ssh-key.yml --ref main -f public_key='ssh-ed25519 AAAA... user@example.com'`.
- The VM's own daily local snapshots remain active through `server/backups.ts`.

### Decoupled API and game

- `Dockerfile.api` contains the Bun/Express backend only.
- `Dockerfile.game` builds the current Vite app and serves it from nginx only.
- `Dockerfile.game.firebase` builds the AI Studio Firebase frontend.
- `infra/deploy-stack.sh` starts `ntnu-campus-api` on `127.0.0.1:3001` and
  `ntnu-campus-game` on `127.0.0.1:3000`, writes the Caddy route split, and
  rolls back both containers together if startup or health checks fail.
- The API mounts the persistent data volume; the game container is stateless.
- `compose.stack.yaml` runs the same two-container split locally behind Caddy
  on `http://localhost:8080`.
- The game contract is port 80 and SPA fallback at `/`; `/healthz` is optional.
  An AI Studio build that uses Firebase can replace the game image without
  changing the API.
- Beszel hub + agent provide CPU, memory, disk, network, load, and Docker
  container charts with history at `https://<domain>:9443/`, behind Beszel's
  built-in login. The admin panel in both game builds has a **VM Monitor**
  button. Credentials live in the git-ignored local `.monitor-credentials` file
  and the GitHub `MONITOR_PASSWORD` secret; login email is
  `givilamer2@gmail.com`. The agent uses a shared socket and universal token and
  auto-registers as `ntnucampus`.
- Production run `46485448113` deployed both images and exposed `127.0.0.1:3001`
  (API) and `127.0.0.1:3000` (game). Public `/api/health` is served by Express,
  `/` by nginx, and `/healthz` returns `ok`.
- `deploy-game.yml` accepts a prebuilt `-game` image and replaces only the game
  container, leaving the API and data volume untouched. Production run
  `46486679208` replaced the game with the current `-game` image and reported
  `API unchanged`.
- `config/game-backend.json` is the single backend switch. `custom` builds the
  current game against `/api`; `firebase` builds the vendored AI Studio Firebase
  frontend in `firebase-game/` (or uses `firebaseImage` if set). The API stays
  deployed either way, so switching back is safe. In Firebase mode Caddy leaves
  `/ws` unproxied; the AI Studio game uses Firestore and calls only `/api` for health/NPC.
- Production runs `46487924432` and `46488833909` verified the `custom` config
  path. Run `46537802415` deployed the vendored AI Studio Firebase game. Browser
  testing entered Free Mode with Firestore reads/writes and `/api/health` both
  returning 200; `/ws` returns 404 and is not proxied. Google sign-in is enabled
  in the AI Studio Firebase project; email/password sign-in is disabled there.
  The Google popup opened for the AI Studio project.
- Run `46543057994` deployed the consolidated monorepo from AI Studio `t3` with
  `config/game-backend.json` set to `custom`. Production browser test reached
  the custom title screen, entered the custom world, opened
  `wss://ntnucampus.duckdns.org/ws`, and called `/api/health`; no Firebase
  requests were made. Run `46543830950` kept the Beszel universal token stable
  and left exactly one `ntnucampus` system.
- Run `46516276115` fixed the HUD/auth issue: Play Mode no longer auto-requests
  pointer lock, so the Sign In button is clickable. Production test opened the
  auth modal and the Google popup reached `accounts.google.com`. Full OAuth
  completion was not tested because no Google account was used.
- Custom-mode browser smoke test against production opened
  `wss://ntnucampus.duckdns.org/ws` and entered Play Mode with no page or console
  errors. After the Firebase switch, production entered Play Mode with no
  console errors, no WebSocket attempts, and successful Firestore reads/writes.
- Backup run `46486266547` succeeded against the renamed `ntnu-campus-api`
  container and uploaded to OCI Object Storage.

### Blockers found and fixed

1. **Public HTTPS unreachable.** Oracle's Ubuntu image ships an iptables `INPUT` chain that accepts
   only port 22 then `REJECT`s everything else, so Caddy's 80/443 never worked even though the OCI
   security list allowed them. The deploy step now enforces an idempotent
   `iptables -I INPUT 1 -p tcp -m multiport --dports 80,443 -j ACCEPT` and persists it.
   *Do not move this into `cloud-init.yaml.tftpl`* — changing `user_data` forces instance
   replacement, which `prevent_destroy` correctly blocks (failed run `46279389798`).

2. **Google sign-in failed.** `ntnucampus.duckdns.org` was missing from the Firebase authorized
   domains list. The custom backend no longer uses Firebase, but the AI Studio Firebase frontend does.

3. **Runtime image missing server code.** The Dockerfile copied `server.ts` but not `server/`.
   Fixed in `c3e3559`.

4. **Frozen lockfile mismatch.** Removing the `firebase` package required regenerating `bun.lock`.

5. **Push-triggered runs used to conclude `action_required`.** No longer reproducible on the
   current repository; recent push runs execute all jobs and deploy successfully.

### Backend

| Concern | Implementation |
|---|---|
| Storage | `server/db.ts` — documents, users, sessions, OAuth codes, email tokens, bans, kicks |
| Auth | `server/auth.ts` — scrypt passwords, opaque 30-day sessions, verified email tokens |
| REST | `server/api.ts` — `/api/docs/:collection[/:id]`, `/api/auth/*`, `/api/admin/*` |
| Realtime docs | `server/realtime.ts` — scoped `doc:change` events over `/ws` |
| Realtime players | `server/player-relay.ts` — validation, corrections, AOI snapshots |
| Google OAuth | `server/google-oauth.ts` — plain OAuth 2.0/OIDC, off unless configured |
| Apple OAuth | `server/apple-oauth.ts` — ES256 client secret, repeat-login email mapping |
| OIDC verification | `server/oidc.ts` — RS256 JWKS signature, issuer, audience, expiry |
| Email | `server/mailer.ts` — Resend or SMTP, dev links outside production |
| Rate limiting | `server/rate-limit.ts` — auth, guest writes, NPC dialogue |
| Backups | `server/backups.ts` + `server/backup-cli.ts` — VACUUM INTO + retention |
| Local NPC fallback | `server/local-npc.ts` — bilingual dialogue when no Gemini key |

Security fixes in this pass:

- Admin prompts/roles now actually update the `users` table; the old client only wrote
  a cosmetic `campus_roles` document.
- Bans delete no longer leave a usable session unnoticed: REST and WS both reject,
  the client is told why, and unban invalidates old sessions.
- Kicks are enforced server-side, not just by a client-written document.
- Friend requests can be accepted by the recipient and inbox messages marked read
  by the recipient; the previous owner-only rule blocked both.
- `campus_worlds` is writable by every player instead of only the first writer.
- Inbox/friendship document queries and change-feed events are scoped to participants.
- SQL filter operators are validated before use.
- Guest play is allowed only on public sandbox collections and is rate-limited.
- Admin moves send a `player:correction` so the target client actually moves.

### Gameplay and client

- **Live relay consumed.** `localBackend` now dispatches `player:*` packets. The sync hook
  applies snapshots/corrections, removes departed players, and reacts to kick/ban events.
- **Realtime poses win.** Document checkpoints are merged with live packets without rewinding
  an avatar to a stale position.
- **20 Hz client → 10 Hz AOI server snapshots.** At 250 synthetic players in one 115-unit
  radius the server used ~42% of one CPU and ~305 MB RSS, with zero failed connections and
  zero corrections.
- **Friend presence** is derived from live player docs and raises the online toast.
- **Admin panel** now receives roles/bans lists, can grant/revoke admin, ban/unban, kick,
  move a player, and run a database backup.
- **Email lifecycle UI**: sign-up notices, resend verification, reset-link confirmation,
  and inline success/error messages.
- **Guest play** works without an account for players, builds, chats, notes, and stories.
- **PWA install button** is now actually rendered on the greeting page.

### Browser verification

Verified in headless Chromium against a fresh local server:

- Greeting page, title, responsive 390×844 layout (no horizontal overflow).
- Sign-up → verification notice → verification link → verified account.
- Password reset request → new-password form → sign-in with the new password.
- Guest "Enter Campus" with no account, no 401s.
- Character creation → Play Mode → movement packets.
- Two simultaneous players: live snapshots reached the other browser and positions changed.
- Admin panel: roles/bans lists, move (target received a correction), kick (target left
  Play Mode with the admin feedback banner).
- Friend online toast appeared when a second signed-in friend entered Play Mode.
- NPCs stay silent on campus chat; direct NPC messages are answered only by Gemma 4.

### Verification status

| Check | Result |
|---|---|
| `bun run lint` (`tsc --noEmit`) | clean |
| `bun run test` | 41/41 pass |
| `bun run build` (`vite build`) | succeeds |
| Production Bun smoke test | health, index, NPC fallback, backup CLI |
| Terraform apply | security list adds port 9443; instance and data volume unchanged |
| 250 synthetic players | 0 failures, ~2.4k messages/s, ~42% CPU |
| On-demand OCI backup | succeeded; verified from the AI Studio repo via Google Secret Manager |
| New-repo CI/CD | audit, backup, and full deploy all green from `main` |
| Split API/game deploy (`1466fba`) | run `46485448113` green; API/Express on 3001, game/nginx on 3000 |
| Split stack backup | run `46486266547` green; uploaded to OCI Object Storage |
| Game-only deploy | run `46486679208` green; only `ntnu-campus-game` replaced |
| Config-selected custom deploy | runs `46487924432`, `46488833909` green; `backend: custom` built and deployed both images |
| AI Studio monorepo deploy | run `46543057994` green; custom backend deployed from AI Studio `t3` |
| Beszel identity fix | run `46543830950` green; token reused, no duplicate system |
| AI Studio production browser | Free Mode entered, Firestore 200 reads/writes, `/api/health` 200, no `/ws` socket, no console errors |
| VM monitor deploy | run `46523355707` green; hub UI 200, first user login 200, agent system `up` |
| VM monitor metrics | CPU ~4.5%, memory ~6.9%, disk 17.3%, load, network, uptime visible in Beszel |
| Admin monitor button | `VM Monitor` link built into both admin panels; opens `https://<host>:9443/` |
| SSH owner key | runs `46521338364`/`46521434392` green; `authorized_keys` has 2 entries and the operation is idempotent (`SHA256:GfGPmhkjxxi3vCewGZenzKWIqmFvMaz75DmSadJ/6C8`) |
| Auth HUD / Google popup | run `46516276115` green; pointer unlocked on entry, Sign In modal opened, Google popup reached accounts.google.com |
| Production HTTPS smoke test | title page loads, Play Mode opens `wss://.../ws`, no console errors |
| Browser UI end-to-end | verified locally |
| Real Google/Apple provider round trip | not tested — no credentials configured |

---

## Configuration

### Optional secrets / variables

| Name | Purpose |
|---|---|
| `ntnu-gemini-api-key` (Secret Manager) | Gemma 4 NPC dialogue; NPCs stay silent when absent |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `APPLE_CLIENT_ID` + `APPLE_CLIENT_SECRET` or `APPLE_TEAM_ID`/`APPLE_KEY_ID`/`APPLE_PRIVATE_KEY` | Apple sign-in |
| `RESEND_API_KEY` or `SMTP_URL` / `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS` | Verification/reset email |
| `MAIL_FROM` | From header for verification/reset email |
| `OCI_BACKUP_BUCKET` | Optional dedicated backup bucket (defaults to `OCI_STATE_BUCKET`) |
| `BACKUP_OCI_PREFIX` | Object prefix, default `ntnu-campus-backups` |

### Operations

```bash
bun run dev                                # local dev server (combined)
docker compose -f compose.stack.yaml up --build  # separated local stack
bun run test                               # 41 tests
bun scripts/load-test.mjs --players 250 --spread   # relay load test
bun scripts/import-firebase.mjs --input export.json --db data/campus.sqlite
gh workflow run deploy.yml --ref main
gh workflow run deploy.yml --ref main -f backup_only=true
gh workflow run deploy-game.yml --ref main -f game_image=ghcr.io/OWNER/REPOSITORY:<sha>-game
gh workflow run add-ssh-key.yml --ref main -f public_key='ssh-ed25519 AAAA... user@example.com'
```

---

## TODO

- [ ] Configure real Google/Apple OAuth and email delivery when credentials are available.
- [ ] Add a Gemini API key as `ntnu-gemini-api-key` in Google Secret Manager to enable AI NPC dialogue.
- [ ] Optionally deploy Nakama if the game outgrows the single-process relay.
- [ ] Migrate Firebase player profiles with `scripts/import-firebase.mjs` if the old
      exported data is still available. Passwords cannot be exported; players re-register.

---

## Conventions

- Develop on `t3`; keep `main` as the verified mirror.
- Deploy with `gh workflow run deploy.yml --ref main` (push deploys also work).
- Never put firewall or volume setup in `cloud-init.yaml.tftpl` (forces instance replacement).
- Never ask for secrets in chat; configure them through GitHub or provider UI.
