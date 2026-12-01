#!/usr/bin/env node
/**
 * Import Firestore documents into the local campus SQLite database.
 *
 * Password hashes cannot be exported from Firebase Auth, so accounts still
 * need to register again. This script migrates the public game documents
 * (players, builds, stories, notes, friendships, inbox, roles, bans) so a
 * player who re-registers can keep their character profile.
 *
 * Supports two input shapes:
 *   1. [{ "collection": "campus_players", "id": "p1", "data": {...} }]
 *   2. A Firestore REST export: { "documents": [{ "name": "...", "fields": {...} }] }
 *
 * Usage:
 *   node scripts/import-firebase.mjs --input firestore-export.json \
 *     --db data/campus.sqlite [--owner-map uid-map.json] [--dry-run]
 *
 * The owner map is optional JSON: { "oldFirebaseUid": "newCampusUid" }. Apply it
 * after players re-register so imported characters, friendships, and inbox
 * messages point at the new account UIDs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const input = arg('input', '');
const dbPath = arg('db', path.join(process.env.DATA_DIR || 'data', 'campus.sqlite'));
const ownerMapPath = arg('owner-map', '');
const dryRun = process.argv.includes('--dry-run');
if (!input) {
  console.error(
    'Usage: node scripts/import-firebase.mjs --input <export.json> --db <campus.sqlite> [--owner-map <uid-map.json>] [--dry-run]',
  );
  process.exit(1);
}

const allowedCollections = new Set([
  'campus_builds',
  'campus_chats',
  'campus_friendships',
  'campus_inbox',
  'campus_notes',
  'campus_players',
  'campus_stories',
  'campus_worlds',
  'campus_roles',
  'campus_bans',
  'campus_kicks',
]);

const UID_FIELDS = [
  'ownerUid',
  'senderUid',
  'recipientUid',
  'userAUid',
  'userBUid',
  'requestedBy',
  'requesterUid',
  'authorUid',
  'builderUid',
  'hostUid',
  'uid',
  'bannedBy',
  'kickedBy',
];

function decodeValue(value) {
  if (!value || typeof value !== 'object') return value;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return Date.parse(value.timestampValue);
  if ('arrayValue' in value) {
    const values = value.arrayValue?.values ?? [];
    return values.map(decodeValue);
  }
  if ('mapValue' in value) {
    const fields = value.mapValue?.fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([key, child]) => [key, decodeValue(child)]));
  }
  return undefined;
}

function timestampMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (!value || typeof value !== 'object') return null;
  const seconds = Number(value.seconds ?? value._seconds);
  if (!Number.isFinite(seconds)) return null;
  const nanos = Number(value.nanoseconds ?? value._nanoseconds ?? 0);
  return seconds * 1000 + (Number.isFinite(nanos) ? Math.floor(nanos / 1_000_000) : 0);
}

function decodeFirestoreDocument(doc) {
  const name = typeof doc.name === 'string' ? doc.name : '';
  const match = /\/documents\/([^/]+)\/([^/]+)$/.exec(name);
  if (!match) return null;
  const fields = doc.fields && typeof doc.fields === 'object' ? doc.fields : {};
  return {
    collection: match[1],
    id: match[2],
    data: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)])),
  };
}

function normalizeInput(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.documents)) {
    return parsed.documents.map(decodeFirestoreDocument).filter(Boolean);
  }
  if (Array.isArray(parsed?.docs)) return parsed.docs;
  throw new Error('Unrecognized export shape. Expected an array or { documents: [...] }.');
}

function loadOwnerMap(filePath) {
  if (!filePath) return {};
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Owner map must be a JSON object: { "oldUid": "newUid" }.');
  }
  const mapping = {};
  for (const [from, to] of Object.entries(parsed)) {
    if (typeof from !== 'string' || typeof to !== 'string' || !from || !to) {
      throw new Error('Owner map keys and values must be non-empty strings.');
    }
    mapping[from] = to;
  }
  return mapping;
}

function applyOwnerMap(data, ownerMap) {
  if (Object.keys(ownerMap).length === 0) return;
  for (const field of UID_FIELDS) {
    const value = data[field];
    if (typeof value === 'string' && ownerMap[value]) data[field] = ownerMap[value];
  }
}

function normalizeDocument(doc, ownerMap) {
  const data = { ...doc.data };
  const createdMs = timestampMs(data.createdMs) ?? timestampMs(data.createdAt);
  const updatedMs = timestampMs(data.updatedMs) ?? timestampMs(data.updatedAt);
  if (data.createdMs === undefined && createdMs !== null) data.createdMs = createdMs;
  if (data.updatedMs === undefined && updatedMs !== null) data.updatedMs = updatedMs;

  switch (doc.collection) {
    case 'campus_players':
      if (typeof data.playerId !== 'string' || !data.playerId) data.playerId = doc.id;
      if (typeof data.ownerUid !== 'string' || !data.ownerUid) data.ownerUid = 'guest';
      break;
    case 'campus_friendships':
      if (typeof data.requestedBy !== 'string' || !data.requestedBy) {
        data.requestedBy =
          typeof data.requesterUid === 'string'
            ? data.requesterUid
            : typeof data.userAUid === 'string'
              ? data.userAUid
              : '';
      }
      if (typeof data.status !== 'string' || !data.status) data.status = 'pending';
      break;
    case 'campus_inbox':
      if (data.body === undefined && typeof data.message === 'string') data.body = data.message;
      if (data.createdMs === undefined) data.createdMs = createdMs ?? Date.now();
      break;
    case 'campus_chats':
      if (typeof data.senderUid !== 'string' || !data.senderUid) {
        if (typeof data.authorUid === 'string') data.senderUid = data.authorUid;
      }
      if (data.createdMs === undefined) data.createdMs = createdMs ?? Date.now();
      break;
    case 'campus_builds':
    case 'campus_notes':
    case 'campus_stories':
      if (data.createdMs === undefined) data.createdMs = createdMs ?? Date.now();
      break;
  }

  if (typeof data.ownerUid !== 'string' || !data.ownerUid) {
    const owner = data.authorUid || data.builderUid || data.senderUid || data.hostUid;
    if (typeof owner === 'string' && owner) data.ownerUid = owner;
  }
  applyOwnerMap(data, ownerMap);
  return data;
}

const raw = JSON.parse(fs.readFileSync(input, 'utf8'));
const ownerMap = loadOwnerMap(ownerMapPath);
const docs = normalizeInput(raw).filter(
  (doc) =>
    doc &&
    typeof doc.collection === 'string' &&
    typeof doc.id === 'string' &&
    doc.data &&
    typeof doc.data === 'object',
);
console.log(`Read ${docs.length} documents from ${input}`);
if (Object.keys(ownerMap).length > 0) {
  console.log(`Loaded ${Object.keys(ownerMap).length} owner UID mappings from ${ownerMapPath}`);
}

let db = null;
let statement = null;
if (!dryRun) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
CREATE TABLE IF NOT EXISTS documents (
  collection TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_ms INTEGER NOT NULL,
  PRIMARY KEY (collection, id)
);
`);
  statement = db.prepare(
    `INSERT INTO documents (collection, id, data, updated_ms) VALUES (?, ?, ?, ?)
     ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_ms = excluded.updated_ms`,
  );
}

const counts = new Map();
for (const doc of docs) {
  if (!allowedCollections.has(doc.collection)) continue;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(doc.id)) continue;
  const data = normalizeDocument(doc, ownerMap);
  if (statement) {
    statement.run(doc.collection, doc.id, JSON.stringify(data), Date.now());
  }
  counts.set(doc.collection, (counts.get(doc.collection) ?? 0) + 1);
}
if (db) db.close();

console.log(dryRun ? 'Dry run: no rows written.' : 'Import complete.');
for (const [collection, count] of [...counts.entries()].sort()) {
  console.log(`  ${collection}: ${count}`);
}
if (counts.size === 0) {
  console.log('No supported campus documents were found.');
}
