/**
 * Player-facing release notes.
 *
 * Policy: keep the list to a few high-level area groups for the current
 * release — not one entry per mission or integration. Fold new work into the
 * matching area; start a new set of groups only when a new batch ships. Build
 * SHAs stay collapsed.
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
    id: 'ai-and-npcs',
    date: '2026-12-01',
    title: 'AI & NPCs',
    request:
      'Campus citizens plan their own days, speak through AI, and keep conversations responsive.',
    groups: [
      {
        heading: 'Highlights',
        items: [
          'NPCs plan two-minute routines, social meetings, and AI-written thoughts instead of hopping between scripted actions.',
          'NPC dialogue is AI-only and streams into the dialogue panel and 3D speech bubbles as it is written.',
          'Students head indoors to sleep between 22:00 and 07:00, then wake up rested.',
          'Live chat pauses background plans and takes priority; at most two conversations run at once.',
          'NPCs no longer open with scripted lines, and greeting one in the world restores the AI chat path.',
          'Every citizen has a hometown, dialect, current-week detail, and signature topic that the AI uses in both dialogue and routines.',
          'Coffee is no longer the default conversation: plans and greetings now reflect each person’s own life, work, and study.',
        ],
      },
    ],
    commits: [
      { sha: '4ebbf74', subject: 'Give NPCs a local life and reliable routines' },
      { sha: 'fa0fde2', subject: 'Give every NPC a life beyond coffee' },
      { sha: 'aed11da', subject: 'Restore world greetings' },
      { sha: '2e6676a', subject: 'Let NPCs sleep indoors overnight' },
      { sha: '74cbc8d', subject: 'Remove scripted NPC opening lines' },
      { sha: '7d898bb', subject: 'Let AI plan longer NPC routines' },
      { sha: '00b015a', subject: 'Give planned social meetings their own lines' },
      { sha: 'e71a7d4', subject: 'Keep AI-written thoughts and voices consistent' },
      { sha: '164381a', subject: 'Keep the NPC clock and live chat aligned' },
      { sha: '15de8d5', subject: 'Make NPC planning recover from failures' },
      { sha: '19cbc56', subject: 'Let player-sparked thoughts take priority' },
      { sha: '11d9632', subject: 'Stop NPC replies when the chat closes' },
      { sha: '7c4d174', subject: 'Make NPC dialogue AI-only and direct' },
      { sha: 'fcffed1', subject: 'Stop stalled AI replies after 60 seconds' },
      { sha: '017d070', subject: 'Use NTNU DeepSeek Flash as the primary NPC model' },
      { sha: 'd19d3bb', subject: 'Keep the non-streaming dialogue endpoint' },
      { sha: 'db52479', subject: 'Use Gemini Flash Lite as the fallback' },
      { sha: 'b751aa9', subject: 'Stream replies into the dialogue panel' },
      { sha: 'e62e7f2', subject: 'Stream NPC speech in the 3D world' },
      { sha: '4c08252', subject: 'Remove scripted NPC-to-NPC chatter' },
      { sha: 'f6a1d16', subject: 'Limit live NPC chats to two' },
      { sha: 'aadcd6c', subject: 'Apply the two-chat limit consistently' },
    ],
  },
  {
    id: 'world-and-gameplay',
    date: '2026-12-01',
    title: 'World & Gameplay',
    request:
      'Saves, campus routing, Play Mode, the sky, and your character stay consistent while you play.',
    groups: [
      {
        heading: 'Highlights',
        items: [
          'The women of campus have fresh, varied looks: layered hair, tailored Nordic outfits, and subtle low-poly faces, with their backstories and behavior unchanged.',
          'Damaged save data is repaired, so vending, the garage, mini-games, and deliveries recover instead of breaking.',
          'Broken campus updates are ignored, and routes, vehicle exits, props, and interaction spots line up with the world.',
          'The sky follows the real Ålesund sun, moon, and stars, and campus time runs at real speed.',
          'Night now looks like night: mist, rain, and overcast no longer wash the campus in daylight.',
          'After dark the windows and street lamps glow, with warm light pools on the ground.',
          'Meteor strays and full showers streak across the Ålesund sky, flare on impact, and leave glowing meteorites and craters on campus.',
          'Play Mode actions, jumping, and selection feel more deliberate.',
          'Logged-off players disappear from campus instead of lingering as frozen characters.',
          'Signing in retires the old guest character, so only your account character remains.',
        ],
      },
    ],
    commits: [
      { sha: 'a89f1ec', subject: 'Polish feminine NPC student appearance' },
      { sha: '8334838', subject: 'Make nights dark with lit windows and street lamps' },
      { sha: 'b753508', subject: 'Play Mode input, jump, selection, and logoff fixes' },
      { sha: 'bc15721', subject: 'Repair damaged save data instead of crashing' },
      { sha: 'ebc8ead', subject: 'Remove the leftover guest character after sign-in' },
      { sha: 'cf0f747', subject: 'Ignore broken campus updates' },
      { sha: '5a1e5cc', subject: 'Keep your character when you sign in' },
      { sha: 'b0d3955', subject: 'Clean up campus roads and interaction spots' },
      { sha: 'e9dcd95', subject: 'Fix vehicle exits and summoned car heading' },
      { sha: '2027739', subject: 'Improve campus chat and the night sky' },
      { sha: '29040cb', subject: 'Make NPCs aware of the live sky' },
      { sha: '7d2ff1a', subject: 'Show the moon and clear night in the HUD' },
      { sha: '8e7e6da', subject: 'Run campus time at real speed' },
    ],
  },
  {
    id: 'ui-and-experience',
    date: '2026-12-01',
    title: 'UI & Experience',
    request:
      'The on-screen controls, chat, and build notes are easier to use on desktop and mobile.',
    groups: [
      {
        heading: 'Highlights',
        items: [
          'The top bar is easier to read on phones: date and weather share one row, the needs strip fits, and the activity icon is a real icon instead of a blank box.',
          'The chat box fits a phone screen without sideways scrolling, and the top-right dock is a tidy rounded panel.',
          'Release-note dates read like “1 Dec 2026”.',
          'The mobile HUD, panels, dialogs, and chat composer fit phones with larger touch targets.',
          'The build badge opens player-facing release notes and shows the deployed version.',
          'Release notes are grouped by area, with build details collapsed.',
          'The HUD shows the real Ålesund date and time.',
          'Campus chat hides when idle, keeps a short history, and closes cleanly.',
        ],
      },
    ],
    commits: [
      { sha: 'e95be8c', subject: 'Tighten the phone and desktop HUD' },
      { sha: '87b369e', subject: 'Polish the mobile HUD and panels' },
      { sha: '8a7ac3e', subject: 'Make mobile dialog controls easier to tap' },
      { sha: 'fbd2171', subject: 'Add clickable build notes' },
      { sha: 'e52c6ad', subject: 'Show the build version in the bottom-left badge' },
      { sha: 'ac04629', subject: 'Show the deployed build in the badge' },
      { sha: '28e40f2', subject: 'Show the real build version in production' },
      { sha: '695bbc3', subject: 'Show the real Ålesund date and time' },
      { sha: 'f9c334c', subject: 'Finish chat exit and quiet nearby NPC chatter' },
      { sha: '5805274', subject: 'Make the release notes player-facing' },
    ],
  },
  {
    id: 'platform-and-deploy',
    date: '2026-12-01',
    title: 'Platform & Deploy',
    request:
      'The live campus is served, updated, and recovered reliably behind the scenes.',
    groups: [
      {
        heading: 'Highlights',
        items: [
          'The full campus client runs in production on our own campus servers.',
          'Accounts, saves, reconnects, and session changes recover cleanly; profile import can move existing data.',
          'Kicks, takeovers, admin deletes, and offline errors release control without leaving a character stuck.',
          'Releases publish only from the release branch, build faster, and keep the game and server updates independent.',
          'Project docs and the foundation are in place for future updates.',
          'A brief server restart no longer breaks the page: reads retry, and other failures explain what happened.',
          'Problems from a sign-in link or Google sign-in are now shown on the title screen instead of being hidden.',
          'A new release applies on the next visit without leaving a stale app open.',
        ],
      },
    ],
    commits: [
      { sha: 'e206da2', subject: 'Make the release notes player-facing' },
      { sha: '803132d', subject: 'Split the campus app into a container' },
      { sha: '889f337', subject: 'Split the app into focused hooks' },
      { sha: 'b981411', subject: 'Keep API calls out of the app-shell cache' },
      { sha: '53ed3de', subject: 'Harden sign-in callbacks and rollout resilience' },
      { sha: 'e531167', subject: 'Bring the full campus client to production' },
      { sha: '3811e2d', subject: 'Pick up new releases without a stale cache' },
      { sha: '088494d', subject: 'Move production to our own campus servers' },
      { sha: '8bffe17', subject: 'Catch up after a reconnect' },
      { sha: '16454e0', subject: 'Keep sync steady after deletes and reloads' },
      { sha: 'f95a577', subject: 'Import existing profiles into the new campus servers' },
      { sha: 'fbccce4', subject: 'Fix save, session, admin, and offline edge cases' },
      { sha: 'd1b4766', subject: 'Harden accounts, realtime data, and tests' },
      { sha: 'dea58f8', subject: 'Publish and deploy only from the release branch' },
      { sha: '512acfb', subject: 'Use faster build machines' },
      { sha: '5d22138', subject: 'Skip checks that no longer affect the game' },
      { sha: '08e405a', subject: 'Bring in the latest development work' },
      { sha: 'e5d9eb5', subject: 'Publish the builds and split the server runtime' },
      { sha: 'f01d132', subject: 'Use the game build as the release marker' },
      { sha: '792fff9', subject: 'Merge the runtime split' },
      { sha: '7466c70', subject: 'Ship the AI Studio client' },
      { sha: '3cf7fc1', subject: 'Keep the custom client in production for now' },
      { sha: '8bb03a4', subject: 'Ship the AI Studio client' },
      { sha: 'ec660c4', subject: 'Document the project layout and custom server' },
      { sha: 'bc2d3c4', subject: 'Clarify the deployment docs' },
      { sha: '1c7b70c', subject: 'Bring the campus into one project' },
      { sha: '66a8e4b', subject: 'Keep the server monitor token stable' },
      { sha: '47424a6', subject: 'Set up the project foundation' },
      { sha: '7c5992e', subject: 'Start the project' },
    ],
  },
];
