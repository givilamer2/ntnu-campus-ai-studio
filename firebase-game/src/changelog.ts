/**
 * Human-curated changelog for the build badge.
 *
 * Entries are squashed by the user request that drove them, newest first.
 * Every commit currently in `t3` appears in exactly one entry, except
 * `2027739`, which covered two requests and is listed in both. The special
 * `HEAD` token is rendered as the current build SHA at runtime.
 */
export interface ChangelogCommit {
  sha: string;
  subject: string;
}

export interface ChangelogGroup {
  heading: string;
  items: string[];
}

export interface ChangelogEntry {
  id: string;
  date: string;
  title: string;
  /** How this change was requested: a user prompt or an internal lane mission. */
  source?: 'prompt' | 'mission';
  /** Condensed version of the request, always shown. */
  request: string;
  /** Full original request, shown collapsed when it was long. */
  requestFull?: string;
  groups: ChangelogGroup[];
  commits: ChangelogCommit[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: 'npc-night-sleep',
    date: '2026-12-01',
    title: 'Students go home to sleep at night',
    source: 'mission',
    request:
      'Let campus NPCs sleep indoors overnight instead of wandering around all night.',
    groups: [
      {
        heading: 'Nights on campus',
        items: [
          'Between 22:00 and 07:00 the AI can send a student home to a house or building to sleep.',
          'A sleeping student stays inside until morning, wakes up rested, and then gets on with their normal day.',
          'Outside those hours the sleep option is ignored, so nobody heads to bed at noon.',
        ],
      },
      {
        heading: 'Tests',
        items: ['Night arrival, the long sleep, and the morning wake-up are covered by a regression test.'],
      },
    ],
    commits: [
      { sha: 'HEAD', subject: 'Let NPCs sleep indoors overnight' },
    ],
  },
  {
    id: 'custom-client-port',
    date: '2026-12-01',
    title: 'The production client now runs on our own backend',
    source: 'mission',
    request:
      'Swap the Firebase client for the self-hosted one in production while keeping the game as it plays today.',
    groups: [
      {
        heading: 'Client',
        items: [
          'Root `src/` now carries the current client — AI director, minigames, vending tycoon, car garage, dating, GTA HUD, NPC chat, and the changelog badge — instead of the older shell.',
          'Only the backend layer stays local: the `firebase.ts` shim, the local sync hook, the local auth modal, and `localBackend.ts`; no `firebase` import remains in `src/`.',
          'The simulation keeps the local live-pose path (`applyLivePlayerPose`, `removeRemotePlayer`, `preferLiveNet`) that the WebSocket feed needs.',
          'The build badge and changelog now ship in the production client, with `__GIT_SHA__` injected at build time.',
          'The custom game image takes `GIT_SHA` as a build arg, so the badge shows the deployed SHA instead of `dev`.',
          'The game image revalidates `sw.js`, `registerSW.js`, and the web manifest, so a new deploy is picked up immediately instead of after a stale service-worker cache.',
          'Signing in mid-session now hands the guest character to the new account (`pl_acct_*`), instead of leaving a guest-owned player the backend refuses to update; the adoption decision is unit-tested.',
          'Production now selects the self-hosted backend (`config/game-backend.json` → `custom`), so the release image is the root client with our own API.',
          'Live document subscriptions re-query after a WebSocket reconnect, so changes missed while offline arrive immediately instead of on the next unrelated update.',
          'NPCs no longer start with the two scripted coffee lines at Ankeret; they speak only through AI-authored plans or direct chat.',
          'Greeting an NPC in the world restores the `greet_npc` interaction: it opens the chat panel and starts the AI greeting again.',
        ],
      },
      {
        heading: 'Tests',
        items: [
          'Root `bun run test` now runs the simulation, gameplay, session-store, account-migration, error-boundary, and server suites: 87/87.',
          'Integrated from feat/bugfix (`02af764`), with the stale `ErrorBoundary` and `usePWAInstall` copies replaced by the fixed versions and their test restored.',
        ],
      },
    ],
    commits: [
      { sha: 'e531167', subject: 'Port the production client to the self-hosted backend' },
      { sha: 'ac04629', subject: 'Inject GIT_SHA into the custom game image' },
      { sha: '3811e2d', subject: 'Revalidate PWA entry files in the game image' },
      { sha: '5a1e5cc', subject: 'Adopt the guest character when a player signs in' },
      { sha: '088494d', subject: 'Switch production to the self-hosted backend' },
      { sha: '8bffe17', subject: 'Refresh live subscriptions after a WebSocket reconnect' },
      { sha: '74cbc8d', subject: 'Remove initial scripted NPC speech from the ported client' },
      { sha: 'aed11da', subject: 'Restore the greet_npc action and AI E-greeting path' },
    ],
  },
  {
    id: 'custom-client-hardening',
    date: '2026-12-01',
    title: 'Moving the live client off Firebase',
    source: 'mission',
    request:
      'Run the game on our own stack: root client + local backend, with behaviour parity so the switch is invisible to players.',
    groups: [
      {
        heading: 'Sync & sessions',
        items: [
          'The sync hook applies the remote player list before account auto-load and takeover checks, so control release targets an avatar that is really in the simulation.',
          'A missing own player document is verified against the backend before Play Mode is dropped, which covers admin deletes and guest purges that only remove the doc.',
          'A single-session takeover is reported only after this tab has claimed its own player document, so a reload is not mistaken for another device.',
          'A campus story retries after a transient publish failure instead of staying suppressed for the session.',
          'Integrated from feat/bugfix (`4989516`).',
          'Root `vite.config.ts` now injects `__GIT_SHA__` (from `GIT_SHA` / `VITE_GIT_SHA` / `GITHUB_SHA`, falling back to `git rev-parse`), with the global declared for TypeScript, so the self-hosted image can show its real build SHA.',
          'Integrated from feat/ui (`155b239`).',
        ],
      },
    ],
    commits: [
      { sha: '16454e0', subject: 'Harden the custom sync hook against deleted players and stale sessions' },
      { sha: '28e40f2', subject: 'Inject the build SHA into the production client bundle' },
    ],
  },
  {
    id: 'profile-import',
    date: '2026-12-01',
    title: 'Profile import for the self-hosted backend',
    source: 'mission',
    request:
      'Prepare a Firestore → SQLite import so existing campus profiles, friendships, chats, and builds can move to the self-hosted backend.',
    groups: [
      {
        heading: 'Import tool',
        items: [
          '`scripts/import-firebase.mjs` loads a Firestore export into the local document store, keeping the collection/id allow-lists and dry-run support.',
          'Optional `--owner-map uid-map.json` rewrites owner, sender, participant, author, and moderation UIDs, for use after players re-register on the new accounts.',
          'Firestore timestamp objects and strings become `createdMs`/`updatedMs`, and legacy field names are aliased (friendship `requesterUid` → `requestedBy`, inbox `message` → `body`, chat `authorUid` → `senderUid`).',
          'Dry-run no longer creates the database file; the SQLite parent directory is created on real imports only.',
          'Integrated from feat/backend (`abbd362`).',
        ],
      },
    ],
    commits: [
      { sha: 'f95a577', subject: 'Prepare Firestore profile import for the custom backend' },
    ],
  },
  {
    id: 'gameplay-store-hardening',
    date: '2026-12-01',
    title: 'Corrupt saved gameplay no longer breaks the game',
    source: 'mission',
    request:
      'Validate and normalise the persisted gameplay blob so a corrupt or hand-edited save cannot throw in sales, tycoon, or tuning code.',
    groups: [
      {
        heading: 'Load path',
        items: [
          '`loadGameplayState` now parses `unknown`, rejects non-object blobs, and deep-normalises every field instead of shallow-merging.',
          'Vending machines: null entries are skipped, partial machines merge by id over defaults, and slots, products, upgrades, recent sales, stock, prices, cash, revenue, and coordinates are validated and clamped.',
          'Car tuning levels/enums and mini-game records fall back to defaults when corrupt; inventory, unlocks, romances, delivery, date, Gemini usage, and top-level numbers are normalised too.',
          'An active delivery only resumes when its route id still exists; otherwise it is dropped cleanly.',
          'Storage access is wrapped, so blocked or private `localStorage` cannot crash the load.',
        ],
      },
      {
        heading: 'Tests',
        items: [
          'New test feeds a corrupt/partial blob (null machines, bad tuning, null mini-game, invalid arrays) and asserts load succeeds, then `simulateVendingSaleTick` runs without throwing.',
          'Firebase sim + gameplay now 49/49. Integrated from feat/backend (`0901640`).',
        ],
      },
    ],
    commits: [
      { sha: 'bc15721', subject: 'Normalise corrupt persisted gameplay state on load' },
    ],
  },
  {
    id: 'guest-avatar-cleanup',
    date: '2026-12-01',
    title: 'No leftover guest avatar after signing in',
    source: 'mission',
    request:
      'A guest who signs in keeps a duplicate guest-owned player document; retire the stale guest avatar so only the account character remains.',
    groups: [
      {
        heading: 'Client',
        items: [
          'Signing into an account now retires this tab’s own guest player document, for both the existing-character and new `pl_acct_*` paths.',
          'Only the active local guest player is eligible — remote ids and signed-in-owned players are refused by a new `retiredGuestDocId()` guard with its own tests.',
          'The delete is fire-and-forget, so account hydration is never blocked; retired ids cannot be re-created by a queued or already in-flight checkpoint.',
        ],
      },
      {
        heading: 'Rules',
        items: [
          '`firestore.rules` now lets a signed-in, non-banned user delete a guest-owned player document, which is required once the guest is authenticated.',
          'This adds no new capability: the existing rules already allow an unauthenticated client to delete any guest-owned document, and guest avatars self-heal on the guest’s next checkpoint.',
          'Unlike the rest of the release, rules are **not** shipped by `publish.yml` — they need a separate Firestore rules deploy.',
        ],
      },
    ],
    commits: [
      { sha: 'ebc8ead', subject: 'Retire the stale guest avatar on account sign-in' },
    ],
  },
  {
    id: 'world-summary-hardening',
    date: '2026-12-01',
    title: 'Reject poisoned world summaries',
    source: 'mission',
    request:
      'Harden the remote world-summary parser so a malicious or corrupt public `campus_worlds` payload cannot poison every client.',
    groups: [
      {
        heading: 'Input validation',
        items: [
          'Clock, day, weather, and campus event are accepted only when valid; unknown weather/event strings are ignored.',
          'Every NPC, bus, car, bike, and moved-entity row must be the expected array shape with finite, in-bounds coordinates; otherwise that row is skipped.',
          'Velocities, state timers, mood/state indexes, route indexes, seats, and passenger ids are clamped or wrapped; thought and speech text is length-capped.',
          'Deleted ids are validated and capped at 160; moved-entity maps at 120 entries; legacy NPC rows at 100 and passenger lists at 30.',
        ],
      },
      {
        heading: 'Failure handling',
        items: [
          'A malformed row no longer aborts or corrupts the rest of an otherwise valid summary — the other rows still apply.',
          'An empty moved-entity map is still the routine “nothing moved” payload and clears state; a map whose entries are all invalid keeps the previous placements.',
          'The local AI narrative is still restored after a remote snapshot, so snapshot sync does not overwrite the director’s will/thought.',
        ],
      },
      {
        heading: 'Tests',
        items: [
          'New regression feeds NaN strings and 10,000-unit coordinates through buses, cars, bikes, NPCs, moved entities, and deleted ids: the sim stays finite, in bounds, and unchanged where rows are rejected.',
          'Second regression covers empty-map clearing versus malformed-map preservation; Firebase sim + gameplay now 48/48.',
          'Integrated from feat/backend (`251c944`, `3858025`).',
        ],
      },
    ],
    commits: [
      { sha: 'cf0f747', subject: 'Harden remote world-summary parsing' },
    ],
  },
  {
    id: 'defect-hardening',
    date: '2026-12-01',
    title: 'Session, control, and offline defect hardening',
    source: 'mission',
    request:
      'Audit save/load, session, timer, network-failure, offline, and error-boundary paths for real defects, fix them, and add regression tests.',
    groups: [
      {
        heading: 'Save & session',
        items: [
          'Blocked or private `localStorage` no longer crashes the first render; restored sessions are schema-normalised (ids, enums, colours, personality, coordinates).',
          'Setup-cabin progress is persisted, so a reload no longer skips or repeats the tutorial.',
          'An account character merges the remote player list before it is applied, so a stale `isHumanControlled` flag no longer leaves the loaded avatar frozen.',
          'A stale remote session id is ignored until this tab has claimed its own player document, so a reload is not mistaken for another device.',
        ],
      },
      {
        heading: 'Control & admin',
        items: [
          'Kick and session takeover now release local Play Mode control instead of leaving the avatar human-controlled.',
          'An admin delete of the local player document drops Play Mode, after confirming the doc is really gone so a truncated query cannot false-trigger it.',
        ],
      },
      {
        heading: 'Offline & errors',
        items: [
          'The error boundary survives non-Error throws (null, string, object) and still shows the recovery screen.',
          'Install-prompt rejections are consumed instead of becoming unhandled promise errors; the stale prompt is cleared.',
          'Best-effort RTDB writes no longer leak unhandled rejections, and a failed story publish retries on the next sync tick.',
        ],
      },
      {
        heading: 'Tests',
        items: [
          'New session-store normalisation and error-boundary tests; root suite 55/55, Firebase simulation 46/46 across sim + gameplay.',
          'Integrated from feat/bugfix (`b3c52b7`, `b8e8237`, `f5b107c`, `3e5ede1`, `4b44585`, `02769b0`, `cacea96`, `4a0a7cd`).',
        ],
      },
    ],
    commits: [
      { sha: 'fbccce4', subject: 'Harden sessions, control handoff, and offline failure paths' },
    ],
  },
  {
    id: 'mobile-hud-usability',
    date: '2026-12-01',
    title: 'Mobile HUD, panels, and touch targets',
    source: 'mission',
    request:
      'Audit the live client at 1440×900 and 390×844, then fix concrete layout, overlap, contrast, and tap-target problems without redesigning.',
    groups: [
      {
        heading: 'Layout',
        items: [
          'The mobile bottom docks sit clear of the fixed bottom-left version badge, with an 8px gap at 390×844.',
          'Inspector, people search, stories, GTA/delivery/date/offline banners, and the NPC chat box now start below the taller mobile HUD and above the dock.',
          'Panels cap their height with `max(12rem, calc(100vh - …))`, so they stay usable in short landscape viewports.',
          'Transient app banners that could not be edited in `App.tsx` are lifted by a scoped mobile rule in `index.css`; desktop density is unchanged.',
        ],
      },
      {
        heading: 'Touch & readability',
        items: [
          'HUD and dock controls get a 40px minimum height on screens up to 767px, dense panels 36px, plus `touch-action: manipulation`.',
          'Inside dialogs on phones, buttons and tabs get 36px minimum height and inputs/selects/textareas 40px; the wardrobe title wraps instead of truncating the outfit count, and its outfit grid keeps 135px cards instead of collapsing under the taller header.',
          'The chat composer is 150px under 380px and 180px from 380px, so it fits 360px and 390px phones.',
          'Placeholder and title-screen contrast raised; no behavior changes in the chat components.',
        ],
      },
      {
        heading: 'Verification',
        items: [
          'Checked by screenshot and measurement at 1440×900 and 390×844: no HUD overlap, no dock/version-badge overlap, no horizontal overflow.',
          'Date/time pill and build badge still render correctly; `VersionBadge` and the changelog were not touched.',
          'Integrated from feat/ui (`655cf4b`, `b8178df`).',
        ],
      },
    ],
    commits: [
      { sha: '87b369e', subject: 'Keep the mobile HUD, panels, and touch targets usable' },
      { sha: '8a7ac3e', subject: 'Make mobile modal controls touch-friendly' },
    ],
  },
  {
    id: 'ai-session-cap',
    date: '2026-12-01',
    title: 'Cap AI sessions at two',
    request: 'Limit the AI sessions for the game to 2.',
    requestFull:
      'merge the backend and game mechanics, too much threads being used, and also limit the ai sessions for the game to 2',
    groups: [
      {
        heading: 'Capacity',
        items: [
          '`config/npc-ai.json` sets `maxConcurrency` to 2, so at most two live NPC conversations stream at once; the server reads this at runtime and no code constant changed.',
          'The bulk routine planner keeps its own serial lane, so it never uses one of the live conversation slots.',
          'Docs and the planner comment now say two streams: `agent.md`, `tasks.md`, `work.md`, and `server/npc-plan.ts`.',
          'The server default (`server/npc-ai.ts`) and the client planner comment (`npcPlanService.ts`) now match the two-slot cap; integrated from feat/npc-ai `148ca4a`.',
          'Integrated from feat/backend (`e994417`).',
        ],
      },
    ],
    commits: [
      { sha: 'f6a1d16', subject: 'Cap NPC AI sessions at two' },
      { sha: 'aadcd6c', subject: 'Align NPC concurrency defaults with the two-slot cap' },
    ],
  },
  {
    id: 'campus-layout-fixes',
    date: '2026-12-01',
    title: 'Clear vehicle lanes and reachable interaction spots',
    source: 'mission',
    request:
      'Audit campus routes, vehicle lanes, interiors, and interaction spots for clipping or unreachable geometry, then add layout regressions.',
    groups: [
      {
        heading: 'Vehicles',
        items: [
          'The bus loop no longer cuts through bldg_nmk_north or the roundabout island; stop_nmk_north is within boarding reach.',
          'The car arc is wider around the roundabout; the bike loop is rerouted around parked cars and trees.',
        ],
      },
      {
        heading: 'Layout',
        items: [
          'Roadside and stop trees removed from roads and parking rows; the Fogdegården nav node is out of a bench.',
          'naust_3 moved onto dry land; doorway markers pushed just outside walls so interiors exit dry and collision-free.',
          'Boat interaction spots moved to shore; parked-car interaction spots respect rotation.',
        ],
      },
      {
        heading: 'Follow-up',
        items: [
          'Vehicle exit spots now clamp to campus walkable bounds (±125), so west/north-loop bus exits stay beside the bus instead of teleporting inland.',
          'Summoned cars use the same atan2(dz, dx) heading convention as vehicle movement, so they spawn aligned with their lane.',
          'Added regressions for north-west bus exit distance and summoned-car lane heading.',
          'Integrated from feat/game-mechanics (`b90013d`).',
        ],
      },
      {
        heading: 'Tests',
        items: [
          'Added route, layout, interaction, and floor regressions in gameplay.test.ts (13/13, then 15/15 with the follow-up).',
          'Integrated from feat/game-mechanics (`f819a25`, `1e49c0c`).',
        ],
      },
    ],
    commits: [
      { sha: 'b0d3955', subject: 'Clear campus vehicle lanes and fix campus interaction spots' },
      { sha: 'e9dcd95', subject: 'Fix vehicle exit bounds and summoned car heading' },
    ],
  },
  {
    id: 'backend-hardening',
    date: '2026-12-01',
    title: 'API, realtime, planner, and CI hardening',
    source: 'mission',
    request:
      'Audit the API, realtime relay, NPC planner state, and CI for real defects, close them, and add regression coverage.',
    groups: [
      {
        heading: 'CI',
        items: [
          'The Firebase game now gets TypeScript, both simulation suites, and a production build in a parallel CI job.',
          'Workflow triggers stay t3 / PRs to t3 or main; no extra deployment steps.',
        ],
      },
      {
        heading: 'API & auth',
        items: [
          'Rate limiting uses the trust-proxy client IP instead of spoofable X-Forwarded-For.',
          'Friend requests start pending; requestedBy is server-managed; only the recipient can accept.',
          'PATCH enforces the 96 KB merged-document cap; fractional query limits no longer crash SQLite.',
          'An unverified OAuth email cannot take over an existing password account.',
        ],
      },
      {
        heading: 'Realtime & relay',
        items: [
          'Repeated realtime subscriptions replace rather than duplicate.',
          'The player relay blocks another account from moving or upserting an existing playerId.',
        ],
      },
      {
        heading: 'NPC planner state',
        items: [
          'In-flight planner requests are keyed by worldId + full NPC signature, so a changed signature cannot join an older prefetch.',
          'Late older results cannot overwrite newer plans; prefetch compares the current signature.',
          'Idle snapshots, cache, and retry state expire after 3 minutes and stop starting background planning.',
        ],
      },
      {
        heading: 'Tests',
        items: [
          'Server suite 55/55; Firebase checks 38/38.',
          'Integrated from feat/backend (`fe11265`, `5885127`, `db8f3b9`, `c40ce52`).',
        ],
      },
    ],
    commits: [
      { sha: 'd1b4766', subject: 'Harden backend security, realtime scoping, planner state, and CI coverage' },
    ],
  },
  {
    id: 'changelog-badge',
    date: '2026-12-01',
    title: 'Clickable build badge with a prompt-matched changelog',
    request:
      'Make the bottom-left commit hash clickable and show a changelog for all commits, grouped to match my prompts.',
    requestFull:
      'next job, i want the commit hashes at the bottom left to also be clickable, and show the changelogs of all the commits (so do squash and rebase), they should match my prompts (and if my prompts are too long break and group them into related changes)',
    groups: [
      {
        heading: 'Badge',
        items: [
          'The bottom-left build stamp is now a button that opens the changelog.',
          'The short SHA still matches the deployed build.',
        ],
      },
      {
        heading: 'Changelog',
        items: [
          'History is squashed into prompt-sized entries, newest first.',
          'Each entry shows the original request, grouped changes, and every commit it contains.',
          'Long requests are condensed, with the full text available under “Full request”.',
        ],
      },
    ],
    commits: [
      { sha: 'fbd2171', subject: 'Clickable build badge and prompt-matched changelog' },
    ],
  },
  {
    id: 'ai-npc-director',
    date: '2026-12-01',
    title: 'AI takes control of NPC routines',
    request:
      'Let the AI fully control the NPCs with a bulk routine planner, and let live chat take over when a player interacts.',
    requestFull:
      'also also after this , i want the AI to fully take control of the npcs, i dont know how you are going to optimise this but maybe have a dedicated bulk processing thread going on that processes the future routine of all the npcs for the next 2 min or something, they need to be alive. and only if theres some player interaction will the live ai thread take over',
    groups: [
      {
        heading: 'Bulk director',
        items: [
          'Every ~100 seconds the server receives one snapshot of all 36 NPCs and returns a plan for the next ~2 minutes.',
          'Each plan sets intent, destination, mood, will/thought, and AI-spoken social lines.',
        ],
      },
      {
        heading: 'Dedicated lane',
        items: [
          'The planner runs serially on its own limiter, so it never consumes a live conversation slot.',
          'The next plan is prefetched before the current one expires.',
        ],
      },
      {
        heading: 'Live interaction wins',
        items: [
          'Opening a dialogue, Quick Hi, or sending a message clears that NPC’s bulk plan and opens a 45-second live window.',
          'A Spark Thought action also clears the NPC’s bulk plan and opens a 30-second live window, so the player’s thought is not overwritten by the background director (integrated from feat/npc-ai `9c82c38`).',
          'Closing the chat, switching NPCs, or sending a new message aborts the in-flight stream, so a closed panel cannot release or re-enter the conversation late (integrated from feat/npc-ai `237aad8`).',
          'AI-authored will and thought persist through arrival and state changes.',
        ],
      },
      {
        heading: 'Reliability & narrative',
        items: [
          'The planner queue is capped at 10 seconds, separate from the 60-second generation budget; the client waits 80 seconds total.',
          'Failed planner requests retry after 30 seconds instead of waiting the full 100-second cadence.',
          'Malformed or incomplete plans are ignored; missing thoughts fall back to the AI-authored will text.',
          'A valid AI plan’s will, thought, and mood are restored after POI arrival, bus boarding, weather changes, and remote world snapshots.',
          'Integrated from feat/npc-ai (`06ea64e`, `16719f9`).',
        ],
      },
    ],
    commits: [
      { sha: '7d898bb', subject: 'Let AI direct all NPC routines in two-minute bulk plans' },
      { sha: '00b015a', subject: 'Give AI-planned social meetings AI-spoken lines' },
      { sha: 'e71a7d4', subject: 'Keep AI-authored will, thought, and social voice through state changes' },
      { sha: '164381a', subject: 'Keep the NPC clock and live interaction window aligned' },
      { sha: '15de8d5', subject: 'Harden the AI director: retries, validation, and narrative persistence' },
      { sha: '19cbc56', subject: 'Let player-sparked thoughts preempt the AI director' },
      { sha: '11d9632', subject: 'Abort in-flight NPC streams when closing or switching chat' },
    ],
  },
  {
    id: 'ai-only-dialogue',
    date: '2026-12-01',
    title: 'AI-only NPC dialogue, streamed live',
    request:
      'NPCs should speak only through the AI — no scripted lines — and replies should stream into the dialogue panel and 3D bubbles.',
    groups: [
      {
        heading: 'AI-only',
        items: [
          'Removed scripted replies and NPC-to-NPC chatter.',
          'Direct player→NPC chat goes through the AI; if the provider is down the NPC stays silent instead of inventing a line.',
        ],
      },
      {
        heading: 'Model routing',
        items: [
          'NTNU DeepSeek Flash is the primary model; fast Gemini Flash Lite is the fallback.',
          'Stalled requests time out after 60 seconds.',
        ],
      },
      {
        heading: 'Streaming',
        items: [
          'SSE streams replies into the dialogue panel with a typing cursor.',
          '3D speech bubbles and Quick Hi stream too.',
        ],
      },
    ],
    commits: [
      { sha: '7c4d174', subject: 'Make NPC dialogue AI-only and direct' },
      { sha: 'fcffed1', subject: 'Timeout stalled Gemma requests after 60s' },
      { sha: '017d070', subject: 'Use NTNU DeepSeek Flash as the primary NPC model' },
      { sha: 'd19d3bb', subject: 'Keep non-streaming NPC endpoint and rename AI client' },
      { sha: 'db52479', subject: 'Use fast Gemini Flash Lite as the NPC AI fallback' },
      { sha: 'b751aa9', subject: 'Stream NPC replies into the dialogue panel' },
      { sha: 'e62e7f2', subject: 'Stream NPC speech in the 3D world and remove scripted fallbacks' },
      { sha: '4c08252', subject: 'Remove scripted NPC-to-NPC chatter' },
    ],
  },
  {
    id: 'chatbox-polish',
    date: '2026-12-01',
    title: 'A chatbox that gets out of the way',
    request:
      'Close the chatbox after sending; don’t let NPC chatter flood it; make it translucent and show only the last few chats.',
    requestFull:
      'can you add these few quick fixes, after i sent a message i want the chatbox to exit, so i have to press enter to chat again, and i dont want to see npc chats fill up the chatbox. the chat box should also be translucent (take notes from maplestory, only show the last few chats).',
    groups: [
      {
        heading: 'After sending',
        items: [
          'The box closes and requires Enter to chat again.',
          'Your own message does not reopen it.',
        ],
      },
      {
        heading: 'History',
        items: [
          'Nearby NPC chatter no longer fills the box.',
          'The translucent panel shows only the last few lines, MapleStory-style.',
        ],
      },
    ],
    commits: [
      { sha: '2027739', subject: 'Improve campus chat and add a real Ålesund night sky' },
      { sha: 'f9c334c', subject: 'Finish chat exit and suppress nearby NPC chatter' },
    ],
  },
  {
    id: 'alesund-sky',
    date: '2026-12-01',
    title: 'Real Ålesund sky and astronomical day/night',
    request:
      'Add a full day/night cycle — sunrise, sunset, dusk, night — synchronised astronomically with real life, with Ålesund’s stars at night.',
    requestFull:
      'also add a proper day-night cycle with the full spectrum of the day (sunrise, sunset, dusk, night), basically make it synchronise astronomically with real life and i wanna see stars at night that mimic the same stars i can see in alesund',
    groups: [
      {
        heading: 'Sky',
        items: ['Real sun and moon positions for Ålesund, including twilight phases.'],
      },
      {
        heading: 'Stars',
        items: ['A 925-star HYG catalogue mapped to the local sky.'],
      },
      {
        heading: 'Clock',
        items: [
          'The campus runs 1:1 with the real Ålesund clock; time controls were removed.',
          'The HUD shows “Clear night” with a moon after dark; NPC dialogue knows the live sky.',
        ],
      },
    ],
    commits: [
      { sha: '2027739', subject: 'Improve campus chat and add a real Ålesund night sky' },
      { sha: '29040cb', subject: 'Make NPC dialogue aware of the live Ålesund sky' },
      { sha: '7d2ff1a', subject: 'Show a moon and Clear night in the HUD after dark' },
      { sha: '8e7e6da', subject: 'Run campus time at real speed and remove time controls' },
    ],
  },
  {
    id: 'hud-date-time',
    date: '2026-12-01',
    title: 'One real time, one real date',
    request:
      'There are still two separate time displays — make the real time THE time and replace “Day 2” with the real date.',
    requestFull:
      'theres also two seperate time displays still, just make the real time THE time, and replace the day 2 with the real date',
    groups: [
      {
        heading: 'Single clock',
        items: [
          'The HUD now shows one pill with the real Ålesund date and local time, e.g. “Mon 1 Dec · 14:32”.',
          'The duplicate “Live HH:MM” badge is gone.',
        ],
      },
      {
        heading: 'Real date',
        items: [
          'The “Day N” counter is replaced by the real local date.',
          'The date refreshes on the same 30-second clock as the time.',
        ],
      },
    ],
    commits: [{ sha: '695bbc3', subject: 'Show real Ålesund date and time in HUD' }],
  },
  {
    id: 'version-badge',
    date: '2026-12-01',
    title: 'Build commit on screen',
    request:
      'Add the short commit hash at the bottom left so I can see that a change actually deployed.',
    requestFull:
      'can you add a version on the bottom left that aligns with the commit hash (short ver), so i can see that your change actually went through',
    groups: [
      {
        heading: 'Badge',
        items: ['Bottom-left pill shows the short build SHA (e.g. v695bbc3).'],
      },
      {
        heading: 'Build stamp',
        items: [
          'CI passes GITHUB_SHA into the Firebase game image; local builds fall back to git rev-parse.',
          'The badge shows “dev” if no SHA is available.',
        ],
      },
    ],
    commits: [{ sha: 'e52c6ad', subject: 'Show build commit SHA in bottom-left version badge' }],
  },
  {
    id: 'main-only-deploy',
    date: '2026-12-01',
    title: 'Publish only from main',
    request: 'Make main the only branch that triggers the deployment loop; t3 changes must merge in.',
    requestFull:
      'i want you to make only changes in main (pushes/pulls/merges) will trigger the new deployment loop, so if you work in t3 then you have to merge in',
    groups: [
      {
        heading: 'Workflow',
        items: [
          'publish.yml runs only on main pushes/merges and manual dispatch from main.',
          't3 pushes run CI only; PRs still target t3/main.',
        ],
      },
      {
        heading: 'Docs',
        items: ['README, agent.md, work.md, tasks.md and oracle-vm docs updated.'],
      },
    ],
    commits: [{ sha: 'dea58f8', subject: 'Publish and deploy only from main' }],
  },
  {
    id: 'ci-speed',
    date: '2026-12-01',
    title: 'Faster CI, fewer legacy checks',
    request: 'Trim the build job — it tests too much irrelevant stuff like Nakama; make it quick.',
    requestFull:
      'very good, i see the latest one live. can you trim down the build job in this repo, it tests way too much unnecessary stuff like nakama, you can remove all the useless stuff like that now, i want things to go quick',
    groups: [
      {
        heading: 'Removed',
        items: ['Legacy Nakama and unrelated checks removed.', 'Fewer redundant build steps.'],
      },
      {
        heading: 'Faster',
        items: [
          'Native ARM runners for image publishing.',
          'CI keeps the checks that matter for the game.',
        ],
      },
    ],
    commits: [
      { sha: '512acfb', subject: 'Speed up publishing with native ARM runners and fewer checks' },
      { sha: '5d22138', subject: 'Speed up publishing with native ARM runners and fewer checks' },
      { sha: '08e405a', subject: "Merge remote-tracking branch 'origin/t3' into t3" },
    ],
  },
  {
    id: 'oracle-vm-split',
    date: '2026-12-01',
    title: 'Deployment split into oracle-vm',
    request:
      'Move deployment out of this repo into oracle-vm; publish immutable ARM64 images and let the cluster pull them.',
    groups: [
      {
        heading: 'Repo boundary',
        items: [
          'Terraform, k3s, Argo CD, Caddy and VM operations moved to givilamer2/oracle-vm.',
          'This repo publishes images only; it never touches the VM.',
        ],
      },
      {
        heading: 'Release contract',
        items: [
          'The API image is pushed first, then the same-SHA game image as the release marker.',
          'No mutable latest tag.',
        ],
      },
    ],
    commits: [
      { sha: 'e5d9eb5', subject: 'Publish images only; move Oracle deployment to oracle-vm' },
      { sha: 'f01d132', subject: 'Retag prebuilt game image as the release marker' },
      { sha: '792fff9', subject: 'Merge pull request #1 from givilamer2/t3-extract-oracle-vm-deployment' },
    ],
  },
  {
    id: 'firebase-frontend',
    date: '2026-12-01',
    title: 'Production switched to the Firebase frontend',
    request:
      'Serve the AI Studio Firebase frontend from the game image, with main as the only publish trigger.',
    groups: [
      {
        heading: 'Frontend',
        items: [
          'config/game-backend.json selects the firebase build.',
          'Dockerfile.game.firebase builds firebase-game/ into the game image.',
        ],
      },
      {
        heading: 'Rollout',
        items: ['The API stays Firebase-free; game and API roll together by SHA.'],
      },
    ],
    commits: [
      { sha: '7466c70', subject: 'Deploy the AI Studio Firebase frontend in production' },
      { sha: '3cf7fc1', subject: 'Keep the custom frontend in production for now' },
      { sha: '8bb03a4', subject: 'Deploy the AI Studio Firebase frontend' },
    ],
  },
  {
    id: 'docs-monorepo',
    date: '2026-12-01',
    title: 'Monorepo and backend documentation',
    request: 'Document the AI Studio monorepo, the custom backend, and how the two deployment paths work.',
    groups: [
      {
        heading: 'Docs',
        items: [
          'README covers the monorepo layout and backend switch.',
          'agent.md and work.md describe the image split and deploy flow.',
        ],
      },
    ],
    commits: [
      { sha: 'ec660c4', subject: 'Document AI Studio monorepo and custom backend [skip ci]' },
      { sha: 'bc2d3c4', subject: 'Clarify AI Studio monorepo deployment docs [skip ci]' },
    ],
  },
  {
    id: 'foundation',
    date: '2026-11-30',
    title: 'Project foundation',
    request:
      'Stand up the NTNU Campus project: initial game, infrastructure, and the consolidated AI Studio repository.',
    groups: [
      {
        heading: 'Initial build',
        items: ['Initial commit and project infrastructure.'],
      },
      {
        heading: 'Consolidation',
        items: [
          'Merged the NTNU Campus game and deployment into the AI Studio repo.',
          'Beszel token kept stable across deploys.',
        ],
      },
    ],
    commits: [
      { sha: '1c7b70c', subject: 'Consolidate NTNU Campus deployment into AI Studio repo' },
      { sha: '66a8e4b', subject: 'Keep Beszel universal token stable across deploys' },
      { sha: '47424a6', subject: 'chore: initialize project infrastructure' },
      { sha: '7c5992e', subject: 'Initial commit' },
    ],
  },
];
