/**
 * Realtime change feed.
 *
 * Replaces Firestore's onSnapshot. Every document write publishes a change to
 * connected WebSocket clients, which lets the browser keep its existing
 * "subscribe and re-render" model without polling.
 *
 * Subscriptions are scoped server-side: admin collections only reach admins,
 * inbox events only reach the sender/recipient, and friendship events only
 * reach the two participants.
 */

import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import type { AuthService, PublicUser } from './auth';

export interface ChangeEvent {
  type: 'doc:change';
  collection: string;
  id: string;
  /** null means the document was deleted. */
  data: Record<string, unknown> | null;
  atMs: number;
}

const PUBLIC_COLLECTIONS = new Set([
  'campus_builds',
  'campus_chats',
  'campus_notes',
  'campus_players',
  'campus_stories',
  'campus_worlds',
]);
const ADMIN_COLLECTIONS = new Set(['campus_roles', 'campus_bans', 'campus_kicks']);

type Subscriber = {
  socket: WebSocket;
  collections: Set<string>;
  user: PublicUser | null;
};

function canReceive(
  subscriber: Subscriber,
  collection: string,
  data: Record<string, unknown> | null,
): boolean {
  if (PUBLIC_COLLECTIONS.has(collection)) return true;
  if (ADMIN_COLLECTIONS.has(collection)) return Boolean(subscriber.user?.isAdmin);
  if (!subscriber.user) return false;
  if (collection === 'campus_inbox') {
    if (!data) return false;
    return data.recipientUid === subscriber.user.uid || data.senderUid === subscriber.user.uid;
  }
  if (collection === 'campus_friendships') {
    if (!data) return false;
    return data.userAUid === subscriber.user.uid || data.userBUid === subscriber.user.uid;
  }
  return false;
}

export class ChangeFeed {
  private subscribers = new Set<Subscriber>();

  subscribe(socket: WebSocket, collections: string[], user: PublicUser | null): void {
    // A client sends a fresh subscribe message for each query and again after
    // a reconnect. Replace its previous entry so repeated messages cannot grow
    // the subscriber set without bound or deliver the same event twice.
    this.unsubscribe(socket);
    this.subscribers.add({ socket, collections: new Set(collections), user });
  }

  unsubscribe(socket: WebSocket): void {
    for (const sub of this.subscribers) {
      if (sub.socket === socket) this.subscribers.delete(sub);
    }
  }

  /** Closes every live socket belonging to an account, e.g. after a ban. */
  disconnectUser(uid: string, reason: string): void {
    for (const sub of this.subscribers) {
      if (sub.user?.uid !== uid) continue;
      try {
        sub.socket.send(JSON.stringify({ type: 'session:banned', reason }));
        // Give the message a chance to flush before the close frame.
        setTimeout(() => {
          try {
            sub.socket.close(4403, 'banned');
          } catch {
            // already closed
          }
        }, 200);
      } catch {
        // already closed
      }
    }
  }

  publish(collection: string, id: string, data: Record<string, unknown> | null): void {
    const event: ChangeEvent = {
      type: 'doc:change',
      collection,
      id,
      data,
      atMs: Date.now(),
    };
    const payload = JSON.stringify(event);
    for (const sub of this.subscribers) {
      if (sub.socket.readyState !== 1) continue;
      if (sub.collections.size > 0 && !sub.collections.has(collection)) continue;
      if (!canReceive(sub, collection, data)) continue;
      try {
        sub.socket.send(payload);
      } catch {
        // A dead socket is cleaned up by its own close handler.
      }
    }
  }

  attach(wss: WebSocketServer, auth: AuthService): void {
    wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
      let user: PublicUser | null = null;
      try {
        const url = new URL(req.url || '/ws', 'http://localhost');
        const token = url.searchParams.get('token');
        user = token ? auth.authenticate(token) : null;
        if (token && !user && auth.getBanForToken(token)) {
          socket.close(4403, 'banned');
          return;
        }
      } catch {
        user = null;
      }

      socket.on('message', (raw) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(raw)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (msg.type === 'subscribe' && Array.isArray(msg.collections)) {
          const collections = msg.collections.filter(
            (c): c is string => typeof c === 'string' && c.length > 0 && c.length < 64,
          );
          this.subscribe(socket, collections, user);
          socket.send(JSON.stringify({ type: 'subscribed', collections }));
        }
      });
      socket.on('close', () => this.unsubscribe(socket));
    });
  }
}
