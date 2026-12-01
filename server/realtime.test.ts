import test from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import type { PublicUser } from './auth.ts';
import { ChangeFeed } from './realtime.ts';

class FakeSocket {
  readyState = 1;
  sent: string[] = [];

  send(payload: string): void {
    this.sent.push(payload);
  }
}

function fakeSocket(): FakeSocket & WebSocket {
  return new FakeSocket() as FakeSocket & WebSocket;
}

function user(uid: string, isAdmin = false): PublicUser {
  return {
    uid,
    email: `${uid}@example.com`,
    username: uid,
    displayName: uid,
    provider: 'password',
    emailVerified: true,
    isAdmin,
  };
}

test('repeated subscribe messages replace the socket subscription instead of duplicating events', () => {
  const feed = new ChangeFeed();
  const socket = fakeSocket();

  feed.subscribe(socket, ['campus_chats'], null);
  feed.subscribe(socket, ['campus_chats'], null);
  feed.publish('campus_chats', 'chat-1', { message: 'hei' });

  assert.equal(socket.sent.length, 1);
  assert.equal(JSON.parse(socket.sent[0]).id, 'chat-1');
});

test('doc:change scoping keeps inbox and friendship events with participants', () => {
  const feed = new ChangeFeed();
  const alice = fakeSocket();
  const bob = fakeSocket();
  const outsider = fakeSocket();

  feed.subscribe(alice, [], user('alice'));
  feed.subscribe(bob, [], user('bob'));
  feed.subscribe(outsider, [], user('outsider'));

  feed.publish('campus_inbox', 'msg-1', {
    senderUid: 'alice',
    recipientUid: 'bob',
    body: 'secret',
  });
  assert.equal(alice.sent.length, 1);
  assert.equal(bob.sent.length, 1);
  assert.equal(outsider.sent.length, 0);

  feed.publish('campus_friendships', 'friend-1', {
    userAUid: 'alice',
    userBUid: 'bob',
    status: 'pending',
  });
  assert.equal(alice.sent.length, 2);
  assert.equal(bob.sent.length, 2);
  assert.equal(outsider.sent.length, 0);

  // Deletions publish the old participant fields plus a tombstone flag.
  feed.publish('campus_inbox', 'msg-1', {
    senderUid: 'alice',
    recipientUid: 'bob',
    __deleted: true,
  });
  assert.equal(alice.sent.length, 3);
  assert.equal(bob.sent.length, 3);
  assert.equal(outsider.sent.length, 0);
});

test('admin collections reach only admins', () => {
  const feed = new ChangeFeed();
  const admin = fakeSocket();
  const player = fakeSocket();

  feed.subscribe(admin, ['campus_roles', 'campus_bans'], user('admin', true));
  feed.subscribe(player, ['campus_roles', 'campus_bans'], user('player'));

  feed.publish('campus_roles', 'role-1', { uid: 'player', role: 'admin' });
  feed.publish('campus_bans', 'ban-1', { uid: 'player', reason: 'spam' });

  assert.equal(admin.sent.length, 2);
  assert.equal(player.sent.length, 0);
});
