# NTNU Ålesund Campus Liv — Expansion Progress Log

## Roadmap & Checkpoints

- [x] **Phase 0: Audit & Setup**
  - [x] Inspect codebase (`server.ts`, `campusEngine.ts`, `CampusViewport.tsx`, `App.tsx`, `EntityInspector.tsx`, HUD)
  - [x] Upgrade `@google/genai` to latest for `gemini-3.1-flash-lite` & `ThinkingLevel.MINIMAL`
  - [x] Fix dev server cold-start latency (`server.ts` immediate port 3000 bind + async Vite readiness gate + disable slow VitePWA dev-mode Workbox build)
- [x] **Phase 1 (Backend & Data): Free-Tier Token-Conserving Gemini NPC Chat + Rich Backstories**
  - [x] Add unique backstories, favorite gifts, quirks, and MBTI voice hints for all 36 NPCs (`src/sim/npcBackstories.ts`)
  - [x] Upgrade `server.ts` `/api/npc/converse` to `gemini-3.1-flash-lite` (`ThinkingLevel.MINIMAL`) + `gemini-4-hydrogen` (`ThinkingLevel.LOW`), compact prompt format, server-side LRU response cache, rate limiter, and real `usageMetadata` token telemetry
  - [x] Upgrade `src/services/gemmaNpcService.ts` with rich lore/romance/history payload & usage stats
  - [x] Build dedicated `NpcChatModal.tsx` with MBTI badge, backstory, life goal, romance/affinity meter, multi-turn chat, quick actions, dating/gifts/WooHoo, and Eco/Rich mode toggle
- [x] **Phase 2–4 (Core Engines): Economy, Vending Tycoon, Driving Physics & GTA System**
  - [x] Create `src/sim/gameplayStore.ts` (NOK wallet, gift shop/inventory, Vending Machine Tycoon, Car Garage tuning, Romance/Dating/WooHoo, Club Penguin Arcade scores, `localStorage` persistence)
  - [x] Create `src/sim/drivingPhysics.ts` (Manual `R/N/1-5` & Automatic transmission, RPM, redline, gear ratios, handbrake drift, turbo nitrous, fuel, 6 Euro Truck campus delivery routes)
  - [x] Create `src/sim/gtaSystem.ts` (1–5 Wanted Stars, campus pranks, heat decay, Security Patrol chases, Busted/Escaped)
  - [x] Create `src/services/soundFx.ts` (procedural Web Audio SFX)
  - [x] Upgrade `src/sim/campusEngine.ts` (fix car/bus/bike exit collision bug, add `summonPlayerPersonalCar`, wire realistic driving physics & active-date companion follow)
- [x] **Phase 3B–6 (Interactive UI & 3D Integration)**
  - [x] Build `NpcChatModal.tsx` (Gemini MBTI/Backstory/Life-Goal chat + Dating + Gift Shop + Sims-style WooHoo cutscene)
  - [x] Build `VendingTycoonModal.tsx` (buy machines, stock 4 products, tune prices, buy upgrades, collect NOK)
  - [x] Build `CarGarageModal.tsx` (Pimp My Car visual/performance workshop + Euro Truck Delivery dispatch) & `DrivingHUD.tsx` (RPM tachometer, speedo, manual/auto shifter, delivery GPS)
  - [x] Build `MiniGamesHubModal.tsx` with 4 playable Club Penguin-inspired mini-games (Barista Catch, Fjord Surfer, Waffletron 3000, Snowball Toss)
  - [x] Build `GtaHudOverlay.tsx` (Wanted Stars, Security chase warning, Prank menu, Busted/Escaped cinematic banner) & `DatingOverlay.tsx` (Active Scenic Date tracker + WooHoo fireworks cutaway)
  - [x] Upgrade `CampusViewport.tsx` for 3D Pimp My Car upgrades (paint, spoilers, neon underglow, rims, hood scoop/roof rack, turbo flames), 3D Campus Security patrol cars with flashing sirens, and 3D glowing Waypoint Beacons
  - [x] Wire everything cleanly into `App.tsx`, `PlayModeControls.tsx`, and `EntityInspector.tsx`
- [x] **Phase 7: Unit Tests, Build & Browser Verification**
  - [x] Write `src/sim/gameplay.test.ts`
  - [x] Pass all 34/34 unit tests (`src/sim/sim.test.ts` & `src/sim/gameplay.test.ts`)
  - [x] Pass `compile_applet` + `lint_applet` (`tsc --noEmit`, 0 errors) & fast-boot dev server
  - [x] Run live Playwright browser verification (`computer-use`), fix modal-close pointer-lock capture bug and snap summoned cars cleanly to nearest paved campus road, re-verify with zero console errors
- [x] **Phase 8: Free Mode Default, In-Game Fast Gemini Chat & Arrival Speed Polish**
  - [x] Rename "Creator Mode" -> "Free Mode" across all UI & start directly in Free Mode by default (with 1-click Play Mode & instant Summon & Drive from Free Mode)
  - [x] Transform NPC chat from fullscreen popup into a sleek, non-blocking in-game floating HUD panel over the live 3D campus + wire Free Mode `Enter` chatbox directly to live Gemini NPC 3D speech bubbles
  - [x] Accelerate Gemini NPC replies (~3x faster & ~65% lower output tokens via singleton `GoogleGenAI` client, `maxOutputTokens: 105`, ultra-compact JSON schema, deterministic quick-replies, and expanded 400-entry LRU cache)
  - [x] Boost arrival drop-off car speed by 3.6x (~3.2s crisp drop-off instead of 12s)
  - [x] Expose NOK wallet, Vending Tycoon, Car Garage & Drive, GTA Wanted Stars/Pranks, Dating/WooHoo, and Club Penguin Arcade directly in Free Mode
- [x] **Phase 9: Pure Free Mode + Minimal Sims Play Mode + Click/Tap-to-Move & 3D Pie Menus**
  - [x] Restore pure Free Mode (`Events | Move | Build | Chat` + sandbox `EntityInspector`); gate all Play Mode sub-systems (Vending Tycoon, Garage & Freight, Arcade, GTA Wanted Stars, Dating/WooHoo, NOK wallet, Gemini NPC chat panel) strictly to Play Mode
  - [x] Strip Play Mode 3rd-person HUD down to ultra-minimal docked Chat + NOK badge + queued action pill; hide `GtaHudOverlay` completely until Wanted Stars > 0
  - [x] Implement The Sims-style 3rd-person click/tap-to-move (`commandPlayerWalkTo` + glowing 3D emerald destination ring & plumbob marker + right-drag camera orbit + free cursor with zero pointer lock)
  - [x] Build radial `SimsPieMenu.tsx` anchored directly at clicked 3D people, cars, vending machines, 3D Club Arcade Cabinet, 3D Ålesund Auto Works Garage Booth, benches, boathouses, and buildings with automatic walk-to-interact queueing
  - [x] Preserve 1st-Person POV (`[F5]`) controls completely untouched (crosshair, pointer lock, WASD/Arrows, Space jump, Shift sprint, `[E]` interact)
- [x] **Phase 10: Club Penguin UI Revamp, Cartoon Cel-Shaded 3D Outlines, Action-Only Right-Click Wheel & Session Persistence**
  - [x] Backed up pre-overhaul UI layout to `/backups/pre-club-penguin-ui/`
  - [x] Revamped entire UI (`theme.ts`, `index.css`, `TopBarHUD`, `PlayModeControls`, `BottomDock`, `CampusChatBox`, `TitleScreen`, `EntityInspector`, `SimsPieMenu`) into glossy Club Penguin arctic sky-blue bars, white cards with chunky `#003E7E` cartoon navy outlines, sunny `#FFE45E` accents, and springy radial action wheel animations
  - [x] Upgraded Three.js viewport (`CampusViewport.tsx`) to 3-band cel-shaded `MeshToonMaterial` + crisp dark `#102744` outlines (`EdgesGeometry` + `BackSide` inverted-hull shells) across buildings, cars, NPCs, players, trees, and props
  - [x] Split Play Mode click controls: Left-click entity = Club Penguin stats card (`EntityInspector`), Left-click ground = walk/jog, Right-click entity (or touch long-press) = animated radial physical Action Menu (stripped `Chat`/`Flirt`/`Ask on Date` from NPC right-click actions)
  - [x] Removed `[E]` to interact and 1st-Person POV (`F5`/`F1`/pointer lock) completely; added clickable `Exit Vehicle / Stand Up` pill
  - [x] Added automatic NPC proximity pause (`18–22s`) when walking near or typing to an NPC + fast Gemini AI chat replies via `[Enter]` into both 3D comic speech bubbles and the docked Club Penguin chat log
  - [x] Added automatic `localStorage` session persistence (`src/sim/sessionStore.ts`) so reloads skip character creation and restore the player's profile, position, and mode automatically


