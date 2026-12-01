# NTNU Ålesund — Campus Liv

Production monorepo for the NTNU Ålesund campus game.

- **Live:** https://ntnucampus.duckdns.org
- **Working/deployment branch:** `t3`
- **Stable mirror:** `main`
- **Current backend:** `custom` (`config/game-backend.json`) — the custom game and API in the repository root
- **AI Studio frontend:** retained under `firebase-game/` and selected with `"backend": "firebase"`

## Layout

| Path | Purpose |
| --- | --- |
| `src/`, `server/`, `server.ts` | Custom game, API, WebSocket relay, and auth |
| `firebase-game/` | AI Studio Firebase frontend (optional backend) |
| `infra/` | Oracle VM, Caddy, Terraform, deploy, and monitoring scripts |
| `.github/workflows/` | CI/CD, backup/audit, game-only deploy, SSH key helper |
| `config/game-backend.json` | The only backend switch |

## Deploy

Push to `t3`. GitHub Actions in this repository runs the tests, builds the API
and selected game images, applies Terraform, deploys to the Oracle VM, and
verifies the public site. Keep `main` fast-forwarded to the verified `t3` state.

Deployment credentials live in Google Secret Manager through Workload Identity
Federation. Do not commit secrets.
