# AGENTS — NTNU Campus

## Orientation (Read Before Grepping)

1. Read [`graphify-out/GRAPH_REPORT.md`](./graphify-out/GRAPH_REPORT.md) —
   architecture map, communities and god nodes — before searching the tree.
2. Ask the graph structural questions instead of grepping blind:

   ```bash
   graphify query "how does the campus game load and persist state?"
   graphify explain "CampusGame"
   graphify callers registerApi
   ```

   Install with `uv tool install graphifyy` if it is missing.
3. Use `rg`/read only for the specific files the graph points at.
4. `graphify-out/` is generated: never hand-edit `graph.json`,
   `GRAPH_REPORT.md`, `graph.html` or `manifest.json`.
   [`.github/workflows/graphify.yml`](./.github/workflows/graphify.yml)
   refreshes it on every push to `main`; run `graphify update . --force`
   locally (AST only, no API tokens). Only the four tracked outputs are
   committed; `graphify-out/cache/` and `graphify-out/.graphify_*` are ignored.
5. For cross-host fleet topology and live state, run `fleet-context` or consult
   `givilamer2/platform` (private).

## Stack
- Custom only: root `src/` client + `server/` API/WS + SQLite. No Firebase, no `firebase-game/`.
- Images: `Dockerfile.api`, `Dockerfile.game`. `main` push → `publish.yml` → GHCR → Argo (`givilamer2/oracle-vm`).

## Lanes (authoritative globs: `docs/ownership.json`)
- **game** — `src/App.tsx`, `src/sim/**`, `src/three/**`, `src/components/{PlayModeControls,NpcChatModal,CampusChatBox}.tsx`, `src/services/{npcPlanService,gemmaNpcService,astronomy,starCatalog,soundFx,weatherService}.ts`, `src/hooks/useNpcRoutineDirector.ts`.
- **ui** — `src/components/**` except the game files above; `src/index.css`, `src/theme.ts`, `src/changelog.ts`, `src/hooks/usePWAInstall.ts`.
- **platform** — `server/**`, `config/**`, `scripts/**`, `src/services/localBackend.ts`, `src/hooks/useCampusBackendSync.ts`, `src/main.tsx`, `src/vite-env.d.ts`, `vite.config.ts`, `package.json`, `index.html`, `Dockerfile*`, `.github/workflows/**`, `src/components/AuthModal.tsx`.
- **integrator** — no feature edits; merge/deploy/verify only.

## Protocol
- One owner per file. Do not edit outside your globs; report cross-lane needs.
- Worker notifications: `steer` to the integrator. If it is idle and rejects the steer, use `auto` **once** to wake it, then steer. Never `queue`. The integrator buffers 2–3 units or one batch before integrating.
- Integrator has full autonomy: integrate, deploy playable batches, verify live. No upward reports.
- Coordinator assigns user-driven tasks to lanes.
- No worker↔worker messages.

## Checks
- Full: `bun run lint && bun run test && bun run build`
- Client: `bun run check:client`
- Server: `bun run check:server`
- Sim/AI: `bun run check:sim`
- Lane: `bun run check:game` / `check:ui` / `check:platform`
- Build SHA: `GIT_SHA` → `__GIT_SHA__` (badge).

## Hot files
`App.tsx` and `campusEngine.ts` are monoliths. Prefer new hooks/modules over growing them.
