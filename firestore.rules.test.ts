import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');

test('firestore.rules enforces default-deny and Eight Pillars primitives', () => {
  assert.match(rules, /rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /function isValidActorUid\(uid\)/);
  assert.match(rules, /function isValidCampusWorld\(data\)/);
  assert.match(rules, /function isValidCampusBuild\(data\)/);
  assert.match(rules, /function isValidCampusStory\(data\)/);
  assert.match(rules, /function isValidCampusNote\(data\)/);
  assert.match(rules, /function isValidCampusPlayer\(data\)/);
  assert.match(rules, /function isValidCampusChat\(data\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
});

test('firestore.rules supports login-free sync with strict bounds and no blanket rules', () => {
  assert.doesNotMatch(rules, /allow list:\s*if\s*true;/);
  assert.doesNotMatch(rules, /allow list:\s*if\s*isSignedIn\(\);/);
  assert.doesNotMatch(rules, /allow write:\s*if\s*true;/);
  assert.match(rules, /allow list: if resource\.data\.isPublic == true;/);
  assert.match(rules, /match \/campus_builds\/\{buildId\}/);
  assert.match(rules, /match \/campus_players\/\{playerId\}/);
  assert.match(rules, /match \/campus_chats\/\{chatId\}/);
  assert.match(rules, /incoming\(\)\.ownerUid == existing\(\)\.ownerUid/);
  assert.match(rules, /data\.npcSummary\.size\(\) <= 24000/);
  assert.match(rules, /'aurora'/);
  assert.match(rules, /'leaderId'/);
  assert.match(rules, /'timeScale'/);
  assert.match(rules, /'food_truck'/);
  assert.match(rules, /'fountain'/);
  assert.match(rules, /'bbq_grill'/);
  assert.match(rules, /data\.message\.size\(\) <= 240/);
  assert.match(rules, /data\.chatMessage\.size\(\) <= 160/);
  assert.match(rules, /function isValidPlayerOptional\(data\)/);
  assert.match(rules, /'activeSessionId'/);
  assert.match(rules, /'outfitId'/);
  assert.match(rules, /data\.audioData\.size\(\) <= 65000/);
  assert.match(rules, /match \/campus_friendships\/\{friendshipId\}/);
  assert.match(rules, /match \/campus_inbox\/\{messageId\}/);
  assert.match(rules, /existing\(\)\.requesterUid != request\.auth\.uid/);
  assert.match(rules, /existing\(\)\.recipientUid == request\.auth\.uid/);
  assert.match(rules, /function isAdmin\(\)/);
  assert.match(rules, /givilamer2@gmail\.com/);
  assert.match(rules, /'mbti'/);
  assert.match(rules, /'eating_dumpling'/);
  assert.match(rules, /match \/campus_usernames\/\{username\}/);
  assert.match(rules, /allow list: if false;/);
  assert.match(rules, /function isRootAdmin\(\)/);
  assert.match(rules, /function isBanned\(\)/);
  assert.match(rules, /function isValidPlayerSocialOptional\(data\)/);
  assert.match(rules, /'knowledge'/);
  assert.match(rules, /'nature'/);
  assert.match(rules, /match \/campus_roles\/\{uid\}/);
  assert.match(rules, /match \/campus_bans\/\{uid\}/);
  assert.match(rules, /match \/campus_kicks\/\{playerId\}/);
});



