# Tasks

Status of everything requested or present in the repo. Verified against the code,
not from memory. Last checked: 2026-12-01.

Legend: `[x]` done and working · `[ ]` not done or not working

---

## Done and working

### Repository and CI/CD

- [x] Moved to `givilamer2/ntnu-campus-ai-studio`; AI Studio is the active game repo
- [x] `t3` is the working branch; `main` is the deploy/verified mirror; only `main` publishes images
- [x] Game code, image builds, and the AI Studio frontend consolidated in AI Studio
- [x] Production backend switched to custom (`config/game-backend.json`)
- [x] Oracle VM deployment extracted to `givilamer2/oracle-vm` (k3s + Argo CD, pull-based)
- [x] This repository publishes API/game images to GHCR only; no Terraform/SSH deploy
- [x] Verified green: image publish workflow and `oracle-vm` validation/audit/plan

### Deployment

- [x] Game live at https://ntnucampus.duckdns.org — HTTP 200, valid TLS
- [x] Oracle VM provisioned (2 OCPU / 12 GB A1, eu-amsterdam-1, `158.101.204.31`)
- [x] ARM64 API + game builds → GHCR on `main` only (`.github/workflows/publish.yml`); `t3` pushes run CI
- [x] API and game are separate images; the runtime routes `/api/*` + `/ws*`
      to the API and everything else to the game
- [x] Pull-based runtime design: game tag is the release marker, API tag is
      derived from the same SHA
- [x] Legacy Docker deployment verified in production: run `46485448113` (historical; moved to `oracle-vm`)
- [x] Legacy game-only deploy workflow verified: run `46486679208` (historical; replaced by image tags)
- [x] Single config switch for custom vs Firebase game: `config/game-backend.json`
      (custom path verified in runs `46487924432`/`46488833909`)
- [x] Vendored AI Studio Firebase game + `Dockerfile.game.firebase`
- [x] AI Studio Firebase game verified live: run `46537802415`; Firestore
      reads/writes and `/api/health` succeed, `/ws` is not proxied
- [x] Pointer lock no longer auto-starts in Play Mode, so the HUD Sign In button
      is clickable; Google popup verified to reach accounts.google.com
- [x] Backup verified against the renamed API container: run `46486266547`
- [x] Public HTTPS unblocked (VM iptables was rejecting 80/443)
- [x] Always Free audit job — within limits (2/4 OCPU, 50/200 GB storage)
- [x] Persistent 50 GB data volume, verified to survive redeploys
- [x] Runtime rollback by reverting `release.tag` in `oracle-vm`
- [x] Push-triggered image publishing; runtime rollout is pulled by Argo CD
- [x] Scheduled + on-demand off-site SQLite backup — now in `oracle-vm` (`backup.yml`)
- [x] Lightweight Beszel hub + agent monitor at `https://<domain>:9443/`, built-in login
- [x] Admin-panel **VM Monitor** button in both game builds
- [x] Monitor verified: login page 200, first-user login 200, agent `up`, CPU/MEM/disk/load/network visible
- [x] Owner SSH key added to the live VM (`ubuntu` authorized_keys, fingerprint
      `SHA256:GfGPmhkjxxi3vCewGZenzKWIqmFvMaz75DmSadJ/6C8`)

### Backend

- [x] Firebase fully removed from the current custom game — 0 imports
- [x] AI Studio Firebase frontend retained under `firebase-game/` for the config switch
- [ ] Firebase email/password sign-in is disabled in the old project; Google
      sign-in is enabled. Enable password sign-in in Firebase Console if needed.
- [x] SQLite storage with JSON1 queries (`server/db.ts`)
- [x] Own auth: scrypt passwords, 30-day session tokens, server-side ownership
- [x] REST API for all 12 collections (`server/api.ts`)
- [x] Realtime `doc:change` feed over WebSocket (`server/realtime.ts`)
- [x] Realtime subscriptions are scoped: inbox/friendships only reach participants,
      admin collections only reach admins
- [x] Optional self-hosted Google OAuth (`server/google-oauth.ts`)
- [x] Optional self-hosted Apple OAuth with ES256 client-secret signing and
      first-login email mapping (`server/apple-oauth.ts`)
- [x] OIDC ID-token signature verification against provider JWKS (`server/oidc.ts`)
- [x] Email verification and single-use password reset (`server/auth.ts`)
- [x] Optional Resend / SMTP delivery and local dev links (`server/mailer.ts`)
- [x] Auth rate limiting plus guest-write and NPC-dialogue limits
      (`server/rate-limit.ts`)
- [x] Server-side bans and kicks, enforced on sign-in, REST, and WebSocket
- [x] Admin role changes update both the users table and `campus_roles`
- [x] Automatic daily local SQLite backups with retention (`server/backups.ts`)
- [x] Manual admin backup endpoint and Admin Panel button
- [x] Firestore profile importer (`scripts/import-firebase.mjs`)

### Gameplay / realtime

- [x] Authoritative player relay with speed validation, corrections, 10 Hz
      snapshots, and area-of-interest filtering (`server/player-relay.ts`)
- [x] Browser consumes live snapshots/corrections/leave/kick/ban events instead
      of silently ignoring the server relay
- [x] Movement jitter fixed — human players step per frame, not on the 20 Hz tick
- [x] Remote avatar rubber-banding fixed — live poses outrank stale checkpoints
- [x] Mobile joystick lock fixed — resets on modal open, unmount, and lost pointer
- [x] Third-person one-finger pan fixed — Play Mode uses `TOUCH.ROTATE`
- [x] Greeting page: sign-in, inline auth errors, email-link notices, Creator Mode
- [x] Guest play works without an account (players, builds, chats, notes, stories)
- [x] Friend requests can be accepted by the recipient; inbox messages can be
      marked read by the recipient
- [x] Friends modal shows live online status and raises an online toast
- [x] Admin movement reaches the target client as a correction

### Features present in repo

- [x] Admin panel, wardrobe, friends/inbox, stories drawer, people search, entity inspector
- [x] PWA install prompt is rendered, plus offline indicator
- [x] AI NPC dialogue: NTNU IDUN DeepSeek Flash primary, Gemini fallback; no scripted NPC replies
- [x] Live Ålesund weather
- [x] 41/41 tests, clean type-check, successful production build
- [x] Browser UI verified end-to-end in headless Chromium: sign-up, verification,
      password reset, guest play, character creation, multiplayer snapshots,
      admin roles/bans/kick/move, friend online toast, local NPC dialogue
- [x] Mobile 390×844 viewport verified with no horizontal overflow

### Verification

| Check | Result |
|---|---|
| `bun run lint` (`tsc --noEmit`) | clean |
| `bun run test` (`tsx --test`) | 41/41 pass |
| `bun run build` (`vite build`) | succeeds |
| Production Bun runtime smoke test | health, index, NPC dialogue, backup CLI |
| 250 synthetic players, 10 Hz, 10 s | 0 failed connections, 0 corrections, ~42% CPU, ~305 MB RSS |
| Browser E2E | verified locally; see `work.md` for details |

---

## Configuration still required for optional services

These are not code gaps. They only need credentials or provider setup.

- [ ] **Google sign-in** — set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and
      `PUBLIC_ORIGIN` (already set in production). Redirect URI:
      `https://ntnucampus.duckdns.org/api/auth/google/callback`.
- [ ] **Apple sign-in** — set `APPLE_CLIENT_ID` plus either `APPLE_CLIENT_SECRET`
      or `APPLE_TEAM_ID` + `APPLE_KEY_ID` + `APPLE_PRIVATE_KEY`.
- [ ] **NPC AI** — keep the NTNU IDUN SSH tunnel up on the Oracle node and
      `NTNU_LLM_API_KEY` in `/etc/ntnu-campus.env`. The model is chosen only in
      `config/npc-ai.json`; players never see a picker. Up to 3 concurrent
      streams. Gemini is the fallback.
- [ ] **Email delivery** — set `RESEND_API_KEY` or `SMTP_URL`/`SMTP_*` plus
      `MAIL_FROM` for real verification and reset emails. Without it, links are
      logged server-side (and returned as `devLink` outside production).
- [ ] **Off-site backups** — set `OCI_BACKUP_BUCKET` in `givilamer2/oracle-vm`
      if you want a dedicated bucket; otherwise its backup workflow uses
      `OCI_STATE_BUCKET` under the `ntnu-campus-backups/` prefix.

## Open decisions

- [ ] **Nakama.** `nakama/` remains an optional local, unit-tested prototype.
      It is not required now: the native relay implements authoritative movement,
      AOI snapshots, and correction without a second datastore. Deploying Nakama
      remains an option if the game outgrows a single process.
- [ ] **Firebase accounts.** Password hashes cannot be exported from Firebase.
      Players re-register; `scripts/import-firebase.mjs` imports their profiles so
      they keep the character data.
