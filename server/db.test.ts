import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CampusDatabase } from './db.ts';

function tempDb(): { db: CampusDatabase; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-db-'));
  return { db: new CampusDatabase(path.join(dir, 'campus.sqlite')), dir };
}

test('health ping reflects database liveness', () => {
  const { db, dir } = tempDb();
  try {
    assert.equal(db.ping(), true);
    db.close();
    assert.equal(db.ping(), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('documents round-trip and filters work', () => {
  const { db, dir } = tempDb();
  try {
    db.setDoc('campus_players', 'p1', { isPublic: true, name: 'One', score: 3 });
    db.setDoc('campus_players', 'p2', { isPublic: false, name: 'Two', score: 9 });
    assert.equal(db.getDoc('campus_players', 'p1')?.data.name, 'One');
    const publicDocs = db.queryDocs('campus_players', {
      filters: [{ field: 'isPublic', op: '==', value: true }],
    });
    assert.deepEqual(publicDocs.map((doc) => doc.id), ['p1']);
    const sorted = db.queryDocs('campus_players', {
      orderBy: { field: 'score', direction: 'desc' },
      limit: 1,
    });
    assert.equal(sorted[0].id, 'p2');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fractional query limits are floored instead of crashing SQLite', () => {
  const { db, dir } = tempDb();
  try {
    db.setDoc('campus_notes', 'n1', { updatedMs: 1 });
    db.setDoc('campus_notes', 'n2', { updatedMs: 2 });
    const docs = db.queryDocs('campus_notes', { limit: 1.5 });
    assert.equal(docs.length, 1);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VACUUM INTO produces a readable standalone backup', () => {
  const { db, dir } = tempDb();
  try {
    db.setDoc('campus_notes', 'n1', { message: 'backup me' });
    const backupPath = path.join(dir, 'backup.sqlite');
    db.backupTo(backupPath);
    assert.ok(fs.existsSync(backupPath));
    const copy = new CampusDatabase(backupPath);
    try {
      assert.equal(copy.getDoc('campus_notes', 'n1')?.data.message, 'backup me');
    } finally {
      copy.close();
    }
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bans and kicks are persisted with expiry', () => {
  const { db, dir } = tempDb();
  try {
    db.banUser('u1', 'spam', 'admin');
    assert.equal(db.isBanned('u1'), true);
    assert.equal(db.getBan('u1')?.reason, 'spam');
    db.unbanUser('u1');
    assert.equal(db.isBanned('u1'), false);

    db.kickPlayer('p1', 'u1', 'cheating', 'admin', 1000);
    assert.equal(db.getActiveKick('p1')?.reason, 'cheating');
    db.kickPlayer('p2', 'u2', 'old', 'admin', -1);
    assert.equal(db.getActiveKick('p2'), null);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
