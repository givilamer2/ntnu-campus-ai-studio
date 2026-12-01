import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import { AuthService } from './auth.ts';
import { CampusDatabase } from './db.ts';
import { isMovementAllowed, PlayerRelay } from './player-relay.ts';

test('movement validation accepts walking speed and rejects teleports', () => {
  const previous = { x: 0, z: 0, updatedMs: 1_000 };
  assert.equal(isMovementAllowed(previous, { x: 3, z: 0 }, 1_050), true);
  assert.equal(isMovementAllowed(previous, { x: 80, z: 0 }, 1_050), false);
  assert.equal(isMovementAllowed(undefined, { x: 80, z: 80 }, 1_050), true);
});

test('movement tolerance grows with elapsed time', () => {
  const previous = { x: 0, z: 0, updatedMs: 1_000 };
  assert.equal(isMovementAllowed(previous, { x: 20, z: 0 }, 2_000), true);
  assert.equal(isMovementAllowed(previous, { x: 30, z: 0 }, 2_000), false);
});

class FakeSocket extends EventEmitter {
  readyState = 1;
  sent: string[] = [];

  send(payload: string): void {
    this.sent.push(payload);
  }

  close(): void {
    this.readyState = 3;
    this.emit('close');
  }
}

test('the relay refuses moves and upserts for another account player', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-relay-'));
  const db = new CampusDatabase(path.join(dir, 'campus.sqlite'));
  const auth = new AuthService(db, []);
  const relay = new PlayerRelay({} as WebSocketServer, db, auth);
  const connect = (token: string): FakeSocket => {
    const socket = new FakeSocket();
    const req = { url: `/ws?token=${encodeURIComponent(token)}` } as IncomingMessage;
    (
      relay as unknown as {
        handleConnection: (ws: WebSocket, req: IncomingMessage) => void;
      }
    ).handleConnection(socket as unknown as WebSocket, req);
    return socket;
  };
  const send = (socket: FakeSocket, message: Record<string, unknown>) => {
    socket.emit('message', Buffer.from(JSON.stringify(message)));
  };

  try {
    const alice = auth.signUp({
      email: 'alice@example.com',
      password: 'password123',
      username: 'alice',
    });
    const bob = auth.signUp({
      email: 'bob@example.com',
      password: 'password123',
      username: 'bob',
    });
    db.setDoc('campus_players', 'pl_shared', {
      playerId: 'pl_shared',
      isPublic: true,
      ownerUid: alice.user.uid,
      isHumanControlled: true,
      activity: 'walking',
    });
    const aliceSocket = connect(alice.token);
    send(aliceSocket, {
      type: 'player:upsert',
      player: {
        playerId: 'pl_shared',
        ownerUid: alice.user.uid,
        isHumanControlled: true,
        x: 0,
        z: 0,
        activity: 'walking',
      },
    });
    assert.equal(relay.getPlayer('pl_shared')?.ownerUid, alice.user.uid);

    const bobSocket = connect(bob.token);
    send(bobSocket, { type: 'player:move', playerId: 'pl_shared', x: 20, z: 0 });
    assert.equal(relay.getPlayer('pl_shared')?.x, 0);
    assert.ok(bobSocket.sent.some((packet) => packet.includes('owner-mismatch')));

    send(bobSocket, {
      type: 'player:upsert',
      player: {
        playerId: 'pl_shared',
        ownerUid: bob.user.uid,
        isHumanControlled: true,
        x: 25,
        z: 0,
        activity: 'walking',
      },
    });
    assert.equal(relay.getPlayer('pl_shared')?.ownerUid, alice.user.uid);
    assert.equal(relay.getPlayer('pl_shared')?.x, 0);

    const guestSocket = connect('');
    send(guestSocket, { type: 'player:move', playerId: 'pl_shared', x: 30, z: 0 });
    assert.equal(relay.getPlayer('pl_shared')?.x, 0);
    assert.ok(guestSocket.sent.some((packet) => packet.includes('owner-mismatch')));

    send(aliceSocket, { type: 'player:leave', playerId: 'pl_shared' });
    assert.equal(relay.getPlayer('pl_shared'), undefined);
    assert.equal(db.getDoc('campus_players', 'pl_shared')?.data.isHumanControlled, false);
    assert.ok(guestSocket.sent.some((packet) => packet.includes('"type":"player:leave"')));
  } finally {
    relay.stop();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
