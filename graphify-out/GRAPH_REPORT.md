# Graph Report - ntnu-campus-ai-studio  (2026-12-06)

## Corpus Check
- 118 files · ~217,579 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 15 file(s) not represented in the graph (top: (none) 4, .example 2, .lock 2)

## Summary
- 1505 nodes · 3648 edges · 58 communities (52 shown, 6 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 159 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `637eaa47`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- npc-ai.ts
- CampusViewport.tsx
- PlayerSetupModal.tsx
- LocalBackend
- server.ts
- registerApi
- AuthService
- drivingPhysics.ts
- gameplayStore.ts
- PlayerRelay
- ref_node_assert
- interiorCatalog.ts
- api.test.ts
- CampusDatabase
- buildCatalog.ts
- campusEngine.ts
- CampusGame.tsx
- nakama
- gameplay.test.ts
- steps
- NpcChatModal.tsx
- environment
- runtime.ts
- package.json
- CampusThemeTokens
- sim.test.ts
- graphify.yml
- useNpcRoutineDirector.ts
- stepSimulation
- EntityInspector.tsx
- steps
- dependencies
- realtime.ts
- bilingualBrain.ts
- collision.ts
- vite.config.ts
- withApi
- MiniGamesHubModal.tsx
- useCampusBackendSync.ts
- compilerOptions
- Work completed
- scripts
- react
- TopBarHUD.tsx
- types.ts
- load-test.mjs
- VendingTycoonModal.tsx
- CampusSoundFx
- nakama/package.json
- compilerOptions
- Done and working
- gtaSystem.ts
- AGENTS — NTNU Campus
- AuthModal
- NTNU Ålesund — Campus Liv
- Agent instructions

## God Nodes (most connected - your core abstractions)
1. `CampusGame()` - 77 edges
2. `CampusDatabase` - 59 edges
3. `registerApi()` - 43 edges
4. `AuthService` - 43 edges
5. `LocalBackend` - 43 edges
6. `CampusViewport()` - 37 edges
7. `react` - 35 edges
8. `startServer()` - 33 edges
9. `CampusThemeTokens` - 31 edges
10. `lucide-react` - 27 edges

## Surprising Connections (you probably didn't know these)
- `startServer()` --calls--> `registerApi()`  [EXTRACTED]
  server.ts → server/api.ts
- `startServer()` --calls--> `readAppleConfig()`  [EXTRACTED]
  server.ts → server/apple-oauth.ts
- `startServer()` --calls--> `registerAppleOAuth()`  [EXTRACTED]
  server.ts → server/apple-oauth.ts
- `startServer()` --calls--> `AuthService`  [EXTRACTED]
  server.ts → server/auth.ts
- `startServer()` --calls--> `BackupService`  [EXTRACTED]
  server.ts → server/backups.ts

## Import Cycles
- None detected.

## Communities (58 total, 6 thin omitted)

### Community 0 - "npc-ai.ts"
Cohesion: 0.05
Nodes (48): buildPlanPrompt(), buildPrompt(), cleanStr(), ConversationLimiter, DEFAULT_CONFIG, extractGeminiError(), isAbortError(), loadConfig() (+40 more)

### Community 1 - "CampusViewport.tsx"
Cohesion: 0.06
Nodes (62): three, LiveAvatarPreview3DProps, aiWeatherLabel(), useLiveAlesundClock(), ALESUND_LAT, ALESUND_LON, EquatorialPoint, equatorialToHorizontal() (+54 more)

### Community 2 - "PlayerSetupModal.tsx"
Cohesion: 0.05
Nodes (54): createSoftShadowTexture(), LiveAvatarPreview3D(), FASHION_LABELS, GENDERS, HAIR_STYLES, ORIENTATIONS, PlayerSetupModal(), handleEquipTryOn() (+46 more)

### Community 3 - "LocalBackend"
Cohesion: 0.06
Nodes (14): ADMIN_EMAIL, AuthListener, BackendError, DocFilter, DocListener, DocQuery, isRetryableRequestError(), LocalBackend (+6 more)

### Community 4 - "server.ts"
Cohesion: 0.07
Nodes (37): express@^4.21.2, express, AppleOAuthConfig, AppleUserPayload, base64urlJson(), createAppleClientSecret(), displayNameFromPayload(), parseAppleUser() (+29 more)

### Community 5 - "registerApi"
Cohesion: 0.07
Nodes (34): ADMIN_ONLY_COLLECTIONS, ApiOptions, asRecord(), AUTH_RATE, canAcceptFriendship(), canMutateDoc(), canReadDoc(), GUEST_WRITE_COLLECTIONS (+26 more)

### Community 6 - "AuthService"
Cohesion: 0.12
Nodes (11): AuthError, AuthService, EMAIL_TOKEN_RESET, EMAIL_TOKEN_VERIFY, hashPassword(), isValidEmail(), isValidUsername(), normalizeEmail() (+3 more)

### Community 7 - "drivingPhysics.ts"
Cohesion: 0.09
Nodes (37): CarGarageModal(), CarGarageModalProps, RIM_OPTIONS, ROOF_OPTIONS, SPOILER_OPTIONS, UNDERGLOW_OPTIONS, DrivingHUD(), DrivingHUDProps (+29 more)

### Community 8 - "gameplayStore.ts"
Cohesion: 0.12
Nodes (38): createInitialGameplayState(), createInitialVendingMachines(), DATE_VENUE_IDS, GeminiTokenUsageStats, getSafeStorage(), GIFT_IDS, isRecord(), loadGameplayState() (+30 more)

### Community 9 - "PlayerRelay"
Cohesion: 0.11
Nodes (12): cellId(), clampAngle(), clampCoord(), clampFloor(), cleanText(), isMovementAllowed(), LivePlayerPacket, PlayerRelay (+4 more)

### Community 10 - "ref_node_assert"
Cohesion: 0.07
Nodes (10): registered, sandbox, App(), ErrorBoundary, ErrorBoundaryState, accountPlayerIdFor(), isAdoptableGuest(), retiredGuestDocId() (+2 more)

### Community 11 - "interiorCatalog.ts"
Cohesion: 0.10
Nodes (32): changeIndoorFloor(), executePlayerInteraction(), findNearestPlayerInteractable(), getInteriorCatalog(), applyFurnitureBoost(), buildExitDoors(), BuildingInteriorSpec, buildInteriorCatalog() (+24 more)

### Community 12 - "api.test.ts"
Cohesion: 0.08
Nodes (15): ApiContext, MAIL_CONFIG, makeService(), database, dbPath, outPath, isBunRuntime(), nodeRequire (+7 more)

### Community 14 - "buildCatalog.ts"
Cohesion: 0.11
Nodes (26): BottomDock(), BottomDockProps, EVENTS, BuildItemThumbnail(), BuildItemThumbnailProps, CampusChatBox(), stopRecording(), toggleVoiceRecord() (+18 more)

### Community 15 - "campusEngine.ts"
Cohesion: 0.09
Nodes (33): buildHitboxForPlacedItem(), ACCENT_COLORS, AI_PLAN_KINDS, applyDeletedEntitiesToState(), applyMovedOffsetsToHitboxes(), applyRemoteWorldSummary(), CITIZEN_SEEDS, clampRemoteCoord() (+25 more)

### Community 16 - "CampusGame.tsx"
Cohesion: 0.08
Nodes (22): AdminPanelModal(), DATE_BEATS, DatingOverlay(), DatingOverlayProps, ACCENT_STYLES, SimsPieAction, SimsPieMenu(), SimsPieMenuProps (+14 more)

### Community 17 - "nakama"
Cohesion: 0.06
Nodes (31): context, dockerfile, postgres, NAKAMA_DB_PASSWORD, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval (+23 more)

### Community 18 - "gameplay.test.ts"
Cohesion: 0.08
Nodes (28): ARRIVAL_DROP_OFF_ROUTE, BIKE_ROUTE_POINTS, buildCampusHitboxes(), buildCampusTrees(), BUS_LANE_POINTS, BUS_ROUTE_POINTS, CAMERA_PRESETS, CameraPreset (+20 more)

### Community 19 - "steps"
Cohesion: 0.07
Nodes (28): concurrency, cancel-in-progress, group, jobs, publish, name, on, push (+20 more)

### Community 20 - "NpcChatModal.tsx"
Cohesion: 0.11
Nodes (24): ChatBubble, NpcChatModal(), sendMessage(), NpcChatModalProps, buildNpcPayload(), GemmaConversationResult, GemmaHealthStatus, GemmaModelId (+16 more)

### Community 21 - "environment"
Cohesion: 0.08
Nodes (26): build, environment, expose, volumes, context, dockerfile, ADMIN_EMAILS, ALLOW_DEV_AUTH_LINKS (+18 more)

### Community 22 - "runtime.ts"
Cohesion: 0.15
Nodes (26): addToCell(), ALLOWED_ACTIVITIES, CampusMatchState, CampusPlayer, cellId(), clamp(), cleanText(), findActiveWorldMatch() (+18 more)

### Community 23 - "package.json"
Cohesion: 0.11
Nodes (25): devDependencies, autoprefixer@^10.4.21, esbuild@^0.28.0, tailwindcss@^4.3.3, tsx@^4.21.0, @types/express@^4.17.21, @types/node@^22.14.0, @types/nodemailer@^8.0.2 (+17 more)

### Community 24 - "CampusThemeTokens"
Cohesion: 0.18
Nodes (21): AdminPanelModalProps, AdminTab, TELEPORT_PRESETS, AuthModalProps, AuthTab, EntityInspectorProps, SocialFriendsModalProps, LANDMARKS (+13 more)

### Community 25 - "sim.test.ts"
Cohesion: 0.19
Nodes (24): CampusGame(), addStory(), applyGemmaConversation(), completeCabinDiary(), completeCabinLooks(), deleteWorldEntity(), exitIndoorBuilding(), formatSimTime() (+16 more)

### Community 26 - "graphify.yml"
Cohesion: 0.08
Nodes (23): concurrency, cancel-in-progress, group, jobs, update-graph, name, on, push (+15 more)

### Community 27 - "useNpcRoutineDirector.ts"
Cohesion: 0.12
Nodes (21): INTENTS, MOODS, NpcRoutineDirectorOptions, PLAN_POI_KINDS, useNpcRoutineDirector(), refresh(), scheduleRetry(), NpcPlan (+13 more)

### Community 28 - "stepSimulation"
Cohesion: 0.21
Nodes (22): pickRoutineAwareThought(), pickThoughtForNpc(), chooseNextGoal(), countOutdoorWalkers(), createInitialSimulation(), evaluateMood(), getSafeWalkPoint(), isOutdoorWalker() (+14 more)

### Community 29 - "EntityInspector.tsx"
Cohesion: 0.16
Nodes (19): describeActivity(), EntityInspector(), FASHION_LABELS, MeterRow(), MOOD_LIST, getActivityBadge(), PeopleSearch(), PeopleSearchProps (+11 more)

### Community 30 - "steps"
Cohesion: 0.10
Nodes (19): jobs, verify, name, on, pull_request, push, permissions, contents (+11 more)

### Community 31 - "dependencies"
Cohesion: 0.10
Nodes (20): dependencies, dotenv@^17.2.3, eslint@^10.15.0, @google/genai@^2.4.0, lucide-react@^0.546.0, motion@^12.23.24, nodemailer@^10.6.1, react@^19.0.1 (+12 more)

### Community 32 - "realtime.ts"
Cohesion: 0.15
Nodes (11): ws@^8.23.0, ws, PublicUser, ADMIN_COLLECTIONS, canReceive(), ChangeEvent, ChangeFeed, PUBLIC_COLLECTIONS (+3 more)

### Community 33 - "bilingualBrain.ts"
Cohesion: 0.10
Nodes (15): BilingualLine, DialogueScript, generateConversation(), GOD_SPARK_PRESETS, GROUP_CHIME_LINES, LIFE_GOALS, PLAYER_REPLY_BANK, reactionForEntity() (+7 more)

### Community 34 - "collision.ts"
Cohesion: 0.21
Nodes (18): commandPlayerWalkTo(), exitPlayerCurrentActivity(), findSafeExitSpot(), moveWorldEntity(), summonPlayerPersonalCar(), computeAvoidanceSteer(), fjordShorelineX(), isBusClearToMove() (+10 more)

### Community 35 - "vite.config.ts"
Cohesion: 0.11
Nodes (11): @tailwindcss/vite@^4.3.3, vite@^8.3.0, @vitejs/plugin-react@^6.1.1, vite-plugin-pwa@^2.0.0, @tailwindcss/vite, vite, vite-plugin-pwa, @vitejs/plugin-react (+3 more)

### Community 36 - "withApi"
Cohesion: 0.14
Nodes (5): withApi(), BackupOptions, BackupService, timestamp(), SqliteDatabase

### Community 37 - "MiniGamesHubModal.tsx"
Cohesion: 0.17
Nodes (14): BaristaCatchGame(), FjordSurferGame(), GAME_META, makeRandomWaffleOrder(), MiniGamesHubModal(), MiniGamesHubModalProps, SnowballTossGame(), ToppingId (+6 more)

### Community 38 - "useCampusBackendSync.ts"
Cohesion: 0.18
Nodes (16): buildFriendshipId(), createClientSessionId(), DEFAULT_PLAYER_NEEDS, num(), OnlineFriendAlert, parsePlayerDoc(), useCampusBackendSync(), applyLivePlayerPose() (+8 more)

### Community 39 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+9 more)

### Community 40 - "Work completed"
Cohesion: 0.11
Nodes (17): Backend, Blockers found and fixed, Browser verification, Configuration, Conventions, Current architecture, Decoupled API and game, Deployment pipeline (+9 more)

### Community 41 - "scripts"
Cohesion: 0.12
Nodes (16): scripts, build, check, check:client, check:game, check:platform, check:server, check:sim (+8 more)

### Community 42 - "react"
Cohesion: 0.19
Nodes (12): lucide-react, react, CHANGELOG_ENTRIES, ChangelogCommit, ChangelogEntry, ChangelogGroup, ChangelogModal(), ChangelogModalProps (+4 more)

### Community 43 - "TopBarHUD.tsx"
Cohesion: 0.21
Nodes (12): describePlayerActivity(), TopBarHUD(), TopBarHUDProps, WEATHERS, ALESUND_COORDS, AlesundLiveWeather, describeWmoCode(), fetchAlesundWeather() (+4 more)

### Community 44 - "types.ts"
Cohesion: 0.21
Nodes (11): GENDER_OPTIONS, SAMPLE_STUDENT_NAMES, TitleScreenProps, CitizenSeed, BuildingEntrance, GenderIdentity, MbtiType, NpcActivityState (+3 more)

### Community 45 - "load-test.mjs"
Cohesion: 0.17
Nodes (9): healthUrl, hz, players, seconds, sockets, spread, startedAt, stats (+1 more)

### Community 46 - "VendingTycoonModal.tsx"
Cohesion: 0.27
Nodes (10): VendingTycoonModal(), VendingTycoonModalProps, computePriceAppeal(), getVendingDemandMultiplier(), getVendingMaxCapacity(), simulateVendingSaleTick(), VENDING_PRODUCTS, VENDING_UPGRADES (+2 more)

### Community 48 - "nakama/package.json"
Cohesion: 0.22
Nodes (10): devDependencies, nakama-runtime@https://github.com/heroiclabs/nakama-..., typescript@5.9.3, typescript, name, private, scripts, build (+2 more)

### Community 49 - "compilerOptions"
Cohesion: 0.18
Nodes (10): compilerOptions, lib, module, outFile, skipLibCheck, strict, target, typeRoots (+2 more)

### Community 50 - "Done and working"
Cohesion: 0.18
Nodes (10): Backend, Configuration still required for optional services, Deployment, Done and working, Features present in repo, Gameplay / realtime, Open decisions, Repository and CI/CD (+2 more)

### Community 51 - "gtaSystem.ts"
Cohesion: 0.24
Nodes (9): addWantedHeat(), CAMPUS_PRANKS, CampusPrankDef, CampusPrankId, clearWantedState(), GtaStatus, heatToStars(), SecurityPatrolUnit (+1 more)

### Community 52 - "AGENTS — NTNU Campus"
Cohesion: 0.29
Nodes (6): AGENTS — NTNU Campus, Checks, Hot files, Lanes (authoritative globs: `docs/ownership.json`), Protocol, Stack

### Community 54 - "NTNU Ålesund — Campus Liv"
Cohesion: 0.33
Nodes (5): Deployment, Images, Layout, Local development, NTNU Ålesund — Campus Liv

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `CampusViewport.tsx`, `PlayerSetupModal.tsx`, `MiniGamesHubModal.tsx`, `useCampusBackendSync.ts`, `drivingPhysics.ts`, `ref_node_assert`, `TopBarHUD.tsx`, `types.ts`, `buildCatalog.ts`, `VendingTycoonModal.tsx`, `CampusGame.tsx`, `NpcChatModal.tsx`, `package.json`, `CampusThemeTokens`, `useNpcRoutineDirector.ts`, `EntityInspector.tsx`, `dependencies`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Are the 20 inferred relationships involving `registerApi()` (e.g. with `.authenticate()` and `.banUser()`) actually correct?**
  _`registerApi()` has 20 INFERRED edges - model-reasoned connections that need verification._
- **Should `npc-ai.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.050837496326770495 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `react` to `PlayerSetupModal.tsx`, `MiniGamesHubModal.tsx`, `drivingPhysics.ts`, `TopBarHUD.tsx`, `types.ts`, `buildCatalog.ts`, `VendingTycoonModal.tsx`, `CampusGame.tsx`, `NpcChatModal.tsx`, `package.json`, `CampusThemeTokens`, `EntityInspector.tsx`, `dependencies`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `CampusViewport.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.06259780907668232 - nodes in this community are weakly interconnected._
- **Why does `CampusDatabase` connect `CampusDatabase` to `server.ts`, `registerApi`, `withApi`, `AuthService`, `PlayerRelay`, `api.test.ts`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `PlayerSetupModal.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05341614906832298 - nodes in this community are weakly interconnected._