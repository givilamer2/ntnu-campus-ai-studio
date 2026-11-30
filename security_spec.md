# Security Specification: NTNU Ålesund Campus Simulator

## Data Invariants
1. **Zero PII Exposure**: Publicly readable collections (`campus_worlds`, `campus_stories`, `campus_notes`) never contain email addresses, phone numbers, or private user fields.
2. **Identity Integrity**: Every write requires an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`), and `hostUid` / `authorUid` must match `request.auth.uid`.
3. **Immutable Ownership & Temporal Integrity**: `createdAt` must equal `request.time` on creation and never change on update; `updatedAt` must equal `request.time` on update. `authorUid` and `worldId` are immutable after creation.
4. **Strict Key Allowlisting & Size Bounds**: Every document enforces exact `hasAll` + `hasOnly` key lists on create, `affectedKeys().hasOnly(...)` on update, and `.size()` caps on every string field.
5. **Path ID Hardening**: Single-document operations validate document IDs against `^[a-zA-Z0-9_\-]+$` with length <= 128.
6. **Public Read Integrity**: `allow list` rules explicitly check `resource.data.isPublic == true` rather than delegating filtering to clients.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating `/campus_worlds/alesund_main` without `request.auth`.
2. **Unverified Email Write**: Creating `/campus_stories/story_1` when `email_verified == false`.
3. **Identity Spoofing**: Creating `/campus_stories/story_2` with `authorUid: "someone_else"` != `request.auth.uid`.
4. **Ghost Field / Shadow Update**: Updating `/campus_worlds/alesund_main` with extra field `isAdmin: true`.
5. **Client-Forged Timestamp**: Creating `/campus_stories/story_3` with a past timestamp instead of `request.time`.
6. **Immutable Field Mutation**: Updating `/campus_worlds/alesund_main` to alter `createdAt` or `worldId`.
7. **Denial-of-Wallet Oversized String**: Writing `npcSummary` > 12,000 chars or `message` > 240 chars.
8. **Path ID Poisoning**: Creating `/campus_stories/../../bad$id!` with invalid path characters.
9. **Invalid Weather Enum**: Setting `weather: "lava_storm"` outside `['sun','breeze','overcast','golden']`.
10. **Out-of-Range Numeric State**: Setting `simMinuteOfDay: 9999` or `populationCount: -5`.
11. **Non-Owner Note Deletion**: Deleting `/campus_notes/note_1` when `resource.data.authorUid != request.auth.uid`.
12. **Private Document Scraping**: Attempting `list` on `/campus_stories` where `isPublic == false`.
