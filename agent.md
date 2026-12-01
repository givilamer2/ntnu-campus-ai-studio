# Agent instructions

Current workflow and file ownership: `AGENTS.md` and `docs/ownership.json`. This file is the hard-rules digest.

## Hard rules
1. `t3` is the integration branch; `main` is the deploy branch. Only `main` publishes images.
2. Never ask for secrets in chat; never commit secrets. Runtime credentials live in Secret Manager / Kubernetes (`givilamer2/oracle-vm`).
3. This repository builds images only; deployment belongs to `givilamer2/oracle-vm`.
4. Keep API and game images separate; the API must not serve the game (`SERVE_GAME=0`).
5. Do not claim something works without verifying: `bun run lint`, `bun run test`, `bun run build`.
6. Publish immutable ARM64 tags; no mutable `latest` tag.
7. **Custom stack only** — no Firebase, no Firestore/RTDB, no `firebase-game/`.
8. One owner per file; see `docs/ownership.json`. Do not edit outside your globs.
