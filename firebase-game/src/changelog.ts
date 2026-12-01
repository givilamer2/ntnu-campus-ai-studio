/**
 * Player-facing release notes for the build badge.
 *
 * Entries are grouped by the update that shipped them, newest first. Keep the
 * copy readable for players: describe what changed and why it matters, and
 * leave build details in the collapsed commit list.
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
  /** Short player-facing summary. */
  request: string;
  groups: ChangelogGroup[];
  commits: ChangelogCommit[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: 'play-mode-feel',
    date: '2026-12-01',
    title: 'Play Mode feels better',
    request:
      'A batch of play-mode fixes reported while playing: actions, jumping, selection, and logged-off players.',
    groups: [
      {
        heading: 'Controls',
        items: [
          'Right-clicking an object or the ground in Play Mode reliably opens its action wheel or dismisses it.',
          'Jumping is less floaty: a walk jump stays under about a metre and a sprint jump under about 1.8 m.',
          'Selected objects no longer get a muddy see-through box; a clean ground ring marks the selection.',
        ],
      },
      {
        heading: 'Other players',
        items: [
          'When someone logs off or closes the tab, their character disappears for everyone instead of lingering as a frozen avatar.',
          'Only players who are actually playing are shown on campus, and a reconnect brings them back.',
        ],
      },
    ],
    commits: [{ sha: 'HEAD', subject: 'Play Mode input, jump, selection, and logoff fixes' }],
  },
  {
    id: 'player-release-notes',
    date: '2026-12-01',
    title: 'Release notes in plain language',
    request:
      'Release notes now read like player updates instead of a developer changelog.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Each update has a plain-language title and a short summary of what it means for your campus.',
          'Build details moved into a collapsed list, so the notes stay readable.',
          'The badge opens “What’s new” and shows how many updates there are.',
        ],
      },
    ],
    commits: [{ sha: '5805274', subject: 'Make the release notes player-facing' }],
  },
  {
    id: 'npc-night-sleep',
    date: '2026-12-01',
    title: 'Students go home to sleep at night',
    request:
      'Campus NPCs can now head indoors to sleep overnight instead of wandering all night.',
    groups: [
      {
        heading: 'Nights on campus',
        items: [
          'Between 22:00 and 07:00 the AI can send a student home to a house or building to sleep.',
          'A sleeping student stays inside until morning, wakes up rested, and then gets on with their normal day.',
          'Outside those hours the sleep option is ignored, so nobody heads to bed at noon.',
        ],
      },
    ],
    commits: [{ sha: '2e6676a', subject: 'Let NPCs sleep indoors overnight' }],
  },
  {
    id: 'custom-client-port',
    date: '2026-12-01',
    title: 'The full campus client is live',
    request:
      'Production now runs the same full campus client as development, with accounts and live updates on our own campus servers.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'NPCs, mini-games, the garage, dating, chat, and build notes are all part of the live client.',
          'Accounts, saves, and live campus updates run through our own campus servers.',
          'Signing in keeps your character, and reconnecting catches up on updates you missed.',
          'The build badge shows the deployed version, and new releases appear without a stale cache.',
          'NPCs start quiet and greet you through AI instead of scripted opening lines.',
        ],
      },
    ],
    commits: [
      { sha: 'e531167', subject: 'Bring the full campus client to production' },
      { sha: 'ac04629', subject: 'Show the deployed build in the badge' },
      { sha: '3811e2d', subject: 'Pick up new releases without a stale cache' },
      { sha: '5a1e5cc', subject: 'Keep your character when you sign in' },
      { sha: '088494d', subject: 'Move production to our own campus servers' },
      { sha: '8bffe17', subject: 'Catch up after a reconnect' },
      { sha: '74cbc8d', subject: 'Remove scripted NPC opening lines' },
      { sha: 'aed11da', subject: 'Restore world greetings' },
    ],
  },
  {
    id: 'custom-client-hardening',
    date: '2026-12-01',
    title: 'The new client is steadier',
    request:
      'Moving to the new client also brought fixes for reloads, takeovers, deleted characters, and story publishing.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Reloads and single-session checks no longer mistake your tab for another device.',
          'Deleted or purged characters release Play Mode cleanly.',
          'Campus stories retry after a temporary publish failure.',
          'The badge always shows the real build.',
        ],
      },
    ],
    commits: [
      { sha: '16454e0', subject: 'Keep sync steady after deletes and reloads' },
      { sha: '28e40f2', subject: 'Show the real build version in production' },
    ],
  },
  {
    id: 'profile-import',
    date: '2026-12-01',
    title: 'Existing campus profiles can move over',
    request:
      'A new import tool can bring existing profiles, friendships, chats, and builds over to the new campus servers.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Profiles, friendships, chats, and builds can be imported in one pass.',
          'Owners can be remapped when players re-register on the new accounts.',
          'Timestamps and older field names are converted automatically.',
          'A dry run checks the import without creating a database file.',
        ],
      },
    ],
    commits: [
      { sha: 'f95a577', subject: 'Import existing profiles into the new campus servers' },
    ],
  },
  {
    id: 'gameplay-store-hardening',
    date: '2026-12-01',
    title: 'Your saved campus keeps working',
    request:
      'If a save file gets damaged or edited, the game now repairs what it can instead of breaking the vending, garage, or mini-game screens.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Vending machines, car tuning, mini-games, inventory, and deliveries fall back safely when part of the save is missing or invalid.',
          'An active delivery only resumes when its route still exists; otherwise it is cleared cleanly.',
          'Blocked or private browser storage no longer stops the game from loading.',
        ],
      },
    ],
    commits: [
      { sha: 'bc15721', subject: 'Repair damaged save data instead of crashing' },
    ],
  },
  {
    id: 'guest-avatar-cleanup',
    date: '2026-12-01',
    title: 'One character after signing in',
    request:
      'Signing in no longer leaves a duplicate guest character behind. Your account character is the only one that stays on campus.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The guest avatar owned by the current tab is retired when you sign in.',
          'Only your active guest character can be cleaned up; other players are never touched.',
          'Signing in is not blocked while the old guest avatar is being removed.',
        ],
      },
    ],
    commits: [
      { sha: 'ebc8ead', subject: 'Remove the leftover guest character after sign-in' },
    ],
  },
  {
    id: 'world-summary-hardening',
    date: '2026-12-01',
    title: 'Campus updates stay safe',
    request:
      'A broken or malicious campus update can no longer corrupt your view of the world.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Invalid weather, events, players, vehicles, and props are ignored while the rest of the update still applies.',
          'Movement and text values are kept within safe limits.',
          'A damaged update no longer freezes or poisons the campus for everyone else.',
        ],
      },
    ],
    commits: [
      { sha: 'cf0f747', subject: 'Ignore broken campus updates' },
    ],
  },
  {
    id: 'defect-hardening',
    date: '2026-12-01',
    title: 'Smoother reloads and recovery',
    request:
      'Reloading, switching devices, and losing connection are now less likely to leave your character stuck or your session confused.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Saved sessions are repaired on load, and your setup-cabin progress is kept after a reload.',
          'Kicks, account takeovers, and admin actions release your character cleanly.',
          'Offline errors show the recovery screen instead of breaking the page.',
        ],
      },
    ],
    commits: [
      { sha: 'fbccce4', subject: 'Fix save, session, admin, and offline edge cases' },
    ],
  },
  {
    id: 'mobile-hud-usability',
    date: '2026-12-01',
    title: 'A cleaner mobile campus',
    request:
      'The HUD, menus, and panels are easier to read and tap on a phone, without changing the desktop layout.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The bottom docks sit clear of the build badge; panels stay below the HUD and above the dock.',
          'Buttons and inputs are larger on touch screens, and the chat composer fits narrow phones.',
          'Story, search, outfit, and status panels no longer overlap or run off-screen.',
        ],
      },
    ],
    commits: [
      { sha: '87b369e', subject: 'Polish the mobile HUD and panels' },
      { sha: '8a7ac3e', subject: 'Make mobile dialog controls easier to tap' },
      { sha: '8a7ac3e', subject: 'Make mobile dialogs easier to tap' },
    ],
  },
  {
    id: 'ai-session-cap',
    date: '2026-12-01',
    title: 'NPC chats stay responsive',
    request:
      'NPC conversations are limited to two at a time so replies stay quick and the campus stays smooth.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'At most two live NPC conversations run at once.',
          'Background NPC planning uses its own lane and never takes a conversation slot.',
        ],
      },
    ],
    commits: [
      { sha: 'f6a1d16', subject: 'Limit live NPC chats to two' },
      { sha: 'aadcd6c', subject: 'Apply the two-chat limit consistently' },
    ],
  },
  {
    id: 'campus-layout-fixes',
    date: '2026-12-01',
    title: 'Campus routes and interaction spots cleaned up',
    request:
      'Buses, cars, bikes, doorways, boats, and interaction markers now line up with the campus instead of clipping through it.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Bus and car routes no longer cut through buildings or the roundabout island.',
          'Trees and props were moved out of roads, parking rows, and interaction spots.',
          'Vehicle exits and summoned cars now appear where they should, in the right direction.',
        ],
      },
    ],
    commits: [
      { sha: 'b0d3955', subject: 'Clean up campus roads and interaction spots' },
      { sha: 'e9dcd95', subject: 'Fix vehicle exits and summoned car heading' },
    ],
  },
  {
    id: 'backend-hardening',
    date: '2026-12-01',
    title: 'A safer campus account and world',
    request:
      'Account data, campus updates, and admin actions are better protected, and the release checks are stronger.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Campus updates and account actions are limited to the people they belong to.',
          'NPC planning and realtime data recover more reliably from bad input.',
          'The test suite now covers more of the account, realtime, and planner paths.',
        ],
      },
    ],
    commits: [
      { sha: 'd1b4766', subject: 'Harden accounts, realtime data, and tests' },
    ],
  },
  {
    id: 'changelog-badge',
    date: '2026-12-01',
    title: 'Build notes are one click away',
    request:
      'Click the build badge in the bottom-left corner to see what changed in the current campus build.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The bottom-left version badge is now a button.',
          'Updates are grouped into readable release notes, with build details tucked away for anyone who wants them.',
        ],
      },
    ],
    commits: [
      { sha: 'fbd2171', subject: 'Add clickable build notes' },
    ],
  },
  {
    id: 'ai-npc-director',
    date: '2026-12-01',
    title: 'NPCs make their own plans',
    request:
      'Campus citizens now plan longer routines and react to players during live conversations.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'NPCs choose two-minute plans instead of hopping between scripted actions.',
          'Social meetings get their own AI-written lines.',
          'Talking to an NPC pauses their background plan so the conversation stays in charge.',
        ],
      },
    ],
    commits: [
      { sha: '7d898bb', subject: 'Let AI plan longer NPC routines' },
      { sha: '00b015a', subject: 'Give planned social meetings their own lines' },
      { sha: 'e71a7d4', subject: 'Keep AI-written thoughts and voices consistent' },
      { sha: '164381a', subject: 'Keep the NPC clock and live chat aligned' },
      { sha: '15de8d5', subject: 'Make NPC planning recover from failures' },
      { sha: '19cbc56', subject: 'Let player-sparked thoughts take priority' },
      { sha: '11d9632', subject: 'Stop NPC replies when the chat closes' },
    ],
  },
  {
    id: 'ai-only-dialogue',
    date: '2026-12-01',
    title: 'NPCs speak with AI, live',
    request:
      'NPC dialogue now comes from AI in real time, with no scripted fallback chatter.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Replies stream into the dialogue panel and the 3D speech bubble as they are written.',
          'NTNU DeepSeek Flash is the primary model, with Gemini as a fallback.',
          'Scripted NPC-to-NPC chatter was removed so conversations feel less repetitive.',
        ],
      },
    ],
    commits: [
      { sha: '7c4d174', subject: 'Make NPC dialogue AI-only and direct' },
      { sha: 'fcffed1', subject: 'Stop stalled AI replies after 60 seconds' },
      { sha: '017d070', subject: 'Use NTNU DeepSeek Flash as the primary NPC model' },
      { sha: 'd19d3bb', subject: 'Keep the non-streaming dialogue endpoint' },
      { sha: 'db52479', subject: 'Use Gemini Flash Lite as the fallback' },
      { sha: 'b751aa9', subject: 'Stream replies into the dialogue panel' },
      { sha: 'e62e7f2', subject: 'Stream NPC speech in the 3D world' },
      { sha: '4c08252', subject: 'Remove scripted NPC-to-NPC chatter' },
    ],
  },
  {
    id: 'chatbox-polish',
    date: '2026-12-01',
    title: 'Chat that stays out of the way',
    request:
      'The campus chat is easier to open, read, and close without covering the game.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The chatbox hides itself when you are not using it and keeps a short history.',
          'Nearby NPC chatter no longer interrupts player chat.',
          'Closing the chat returns you to the game cleanly.',
        ],
      },
    ],
    commits: [
      { sha: '2027739', subject: 'Improve campus chat and the night sky' },
      { sha: 'f9c334c', subject: 'Finish chat exit and quiet nearby NPC chatter' },
    ],
  },
  {
    id: 'alesund-sky',
    date: '2026-12-01',
    title: 'The Ålesund sky feels real',
    request:
      'The campus sky now follows the real sun, moon, and stars over Ålesund.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The sun and moon move with the real date and time.',
          'Stars appear after dark, and the HUD shows a clear night when the sky is dark.',
          'Campus time runs at real speed.',
        ],
      },
    ],
    commits: [
      { sha: '2027739', subject: 'Improve campus chat and the night sky' },
      { sha: '29040cb', subject: 'Make NPCs aware of the live sky' },
      { sha: '7d2ff1a', subject: 'Show the moon and clear night in the HUD' },
      { sha: '8e7e6da', subject: 'Run campus time at real speed' },
    ],
  },
  {
    id: 'hud-date-time',
    date: '2026-12-01',
    title: 'The HUD shows real Ålesund time',
    request:
      'The top-left clock now shows the real local date and time in Ålesund.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The simulated day counter was replaced by a real date and time pill.',
          'The clock refreshes every 30 seconds, even after the tab has been in the background.',
        ],
      },
    ],
    commits: [
      { sha: '695bbc3', subject: 'Show the real Ålesund date and time' },
    ],
  },
  {
    id: 'version-badge',
    date: '2026-12-01',
    title: 'See which build you are playing',
    request:
      'A small badge in the bottom-left corner shows the current build.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The short build version is visible in-game.',
          'The badge later became the entry point for the changelog.',
        ],
      },
    ],
    commits: [
      { sha: 'e52c6ad', subject: 'Show the build version in the bottom-left badge' },
    ],
  },
  {
    id: 'main-only-deploy',
    date: '2026-12-01',
    title: 'Safer releases',
    request:
      'Only verified changes from the release branch can trigger a production release.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'Work is prepared on a development branch; only the release branch can publish.',
          'Preparing and deploying a release are separate steps, so a failed check cannot ship a partial update.',
        ],
      },
    ],
    commits: [
      { sha: 'dea58f8', subject: 'Publish and deploy only from the release branch' },
    ],
  },
  {
    id: 'ci-speed',
    date: '2026-12-01',
    title: 'Faster checks, less waiting',
    request:
      'The release checks finish sooner by skipping unrelated legacy work.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The build machines finish releases faster.',
          'Releases skip checks that no longer affect the game.',
        ],
      },
    ],
    commits: [
      { sha: '512acfb', subject: 'Use faster build machines' },
      { sha: '5d22138', subject: 'Skip checks that no longer affect the game' },
      { sha: '08e405a', subject: 'Bring in the latest development work' },
    ],
  },
  {
    id: 'oracle-vm-split',
    date: '2026-12-01',
    title: 'Deployment moved to its own home',
    request:
      'The campus build and the server that runs it can now be updated independently.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The project produces the game and server builds.',
          'The server host manages updates, backups, and rollout.',
          'The game build marks a release, so both parts roll together.',
        ],
      },
    ],
    commits: [
      { sha: 'e5d9eb5', subject: 'Publish the builds and split the server runtime' },
      { sha: 'f01d132', subject: 'Use the game build as the release marker' },
      { sha: '792fff9', subject: 'Merge the runtime split' },
    ],
  },
  {
    id: 'firebase-frontend',
    date: '2026-12-01',
    title: 'The campus client can be swapped',
    request:
      'The campus client can now change without rebuilding the server.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The AI Studio client can be selected as the game build.',
          'The campus service stays independent and continues to serve accounts and campus data.',
          'The custom client remains available as an alternative.',
        ],
      },
    ],
    commits: [
      { sha: '7466c70', subject: 'Ship the AI Studio client' },
      { sha: '3cf7fc1', subject: 'Keep the custom client in production for now' },
      { sha: '8bb03a4', subject: 'Ship the AI Studio client' },
    ],
  },
  {
    id: 'docs-monorepo',
    date: '2026-12-01',
    title: 'Clearer project docs',
    request:
      'The project layout, server, and deployment paths are documented in one place.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The project docs explain the layout and the server switch.',
          'The deployment and build split are easier to follow.',
        ],
      },
    ],
    commits: [
      { sha: 'ec660c4', subject: 'Document the project layout and custom server' },
      { sha: 'bc2d3c4', subject: 'Clarify the deployment docs' },
    ],
  },
  {
    id: 'foundation',
    date: '2026-11-30',
    title: 'Campus Liv begins',
    request:
      'The first campus build, deployment setup, and project foundation.',
    groups: [
      {
        heading: 'What changed',
        items: [
          'The NTNU Ålesund campus, citizens, buses, and buildings arrived.',
          'The project was moved into the AI Studio workspace.',
          'The server monitor and deployment foundation were put in place.',
        ],
      },
    ],
    commits: [
      { sha: '1c7b70c', subject: 'Bring the campus into one project' },
      { sha: '66a8e4b', subject: 'Keep the server monitor token stable' },
      { sha: '47424a6', subject: 'Set up the project foundation' },
      { sha: '7c5992e', subject: 'Start the project' },
    ],
  },
];
