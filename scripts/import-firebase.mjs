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
 *     --db data/campus.sqlite [--dry-run]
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
const dryRun = process.argv.includes('--dry-run');
if (!input) {
  console.error('Usage: node scripts/import-firebase.mjs --input <export.json> --db <campus.sqlite> [--dry-run]');
  process.exit(1);
}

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

const raw = JSON.parse(fs.readFileSync(input, 'utf8'));
const docs = normalizeInput(raw).filter(
  (doc) => doc && typeof doc.collection === 'string' && typeof doc.id === 'string' && doc.data && typeof doc.data === 'object',
);
console.log(`Read ${docs.length} documents from ${input}`);

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(dbPath);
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

const counts = new Map();
const statement = db.prepare(
  `INSERT INTO documents (collection, id, data, updated_ms) VALUES (?, ?, ?, ?)
   ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_ms = excluded.updated_ms`,
);
for (const doc of docs) {
  if (!allowedCollections.has(doc.collection)) continue;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(doc.id)) continue;
  const data = { ...doc.data };
  if (!data.ownerUid && doc.collection === 'campus_players') data.ownerUid = 'guest';
  if (!dryRun) {
    statement.run(doc.collection, doc.id, JSON.stringify(data), Date.now());
  }
  counts.set(doc.collection, (counts.get(doc.collection) ?? 0) + 1);
}
db.close();

console.log(dryRun ? 'Dry run: no rows written.' : 'Import complete.');
for (const [collection, count] of [...counts.entries()].sort()) {
  console.log(`  ${collection}: ${count}`);
}
if (counts.size === 0) {
  console.log('No supported campus documents were found.');
}
