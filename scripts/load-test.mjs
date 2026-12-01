#!/usr/bin/env node
/**
 * Realtime load test for the campus player relay.
 *
 * Usage:
 *   node scripts/load-test.mjs --url ws://127.0.0.1:3000/ws --players 100 --seconds 15
 *
 * Each synthetic player sends an upsert followed by movement packets. The
 * result reports relay throughput, snapshot size, corrections, and the health
 * endpoint's live-player count. It is a measurement tool, not a CI test.
 */

import WebSocket from 'ws';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const url = arg('url', 'ws://127.0.0.1:3100/ws');
const players = Math.max(1, Number(arg('players', '50')) || 50);
const seconds = Math.max(1, Number(arg('seconds', '10')) || 10);
const hz = Math.max(1, Math.min(30, Number(arg('hz', '10')) || 10));
const radius = Number(arg('radius', '120')) || 120;
const spread = process.argv.includes('--spread');

const stats = {
  opened: 0,
  failed: 0,
  messages: 0,
  snapshots: 0,
  playersSeen: 0,
  corrections: 0,
  warnings: 0,
  bytes: 0,
  firstOpenMs: null,
  lastOpenMs: null,
};

const sockets = [];
const startedAt = Date.now();

function connectOne(index) {
  const id = `load_${Date.now().toString(36)}_${index}`;
  const angle = (index / players) * Math.PI * 2;
  // --spread places synthetic players across the whole campus, which is a more
  // realistic AOI workload than everyone standing in one spot.
  const distance = spread ? 12 + (index % 13) * 9 : (index % 7) * (radius / 7);
  const x = Math.cos(angle) * distance;
  const z = Math.sin(angle) * distance;
  const ws = new WebSocket(url);
  sockets.push(ws);
  let round = 0;

  ws.on('open', () => {
    stats.opened += 1;
    stats.firstOpenMs ??= Date.now() - startedAt;
    stats.lastOpenMs = Date.now() - startedAt;
    ws.send(
      JSON.stringify({
        type: 'player:upsert',
        player: {
          playerId: id,
          name: `Load ${index}`,
          ownerUid: 'guest',
          isHumanControlled: true,
          x,
          z,
          facing: angle,
          activity: 'walking',
        },
      }),
    );
    const tickMs = Math.max(16, Math.round(1000 / hz));
    const timer = setInterval(() => {
      round += 1;
      const wobble = Math.sin(round / 10) * 2;
      ws.send(
        JSON.stringify({
          type: 'player:move',
          playerId: id,
          x: x + wobble,
          z: z + wobble,
          facing: angle,
          activity: 'walking',
          isHumanControlled: true,
        }),
      );
    }, tickMs);
    ws._loadTimer = timer;
  });

  ws.on('message', (raw) => {
    stats.messages += 1;
    stats.bytes += raw.length;
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (msg.type === 'player:snapshot') {
      stats.snapshots += 1;
      stats.playersSeen += Array.isArray(msg.players) ? msg.players.length : 0;
    } else if (msg.type === 'player:correction') {
      stats.corrections += 1;
    } else if (msg.type === 'player:warning') {
      stats.warnings += 1;
    }
  });

  ws.on('error', () => {
    stats.failed += 1;
  });

  ws.on('close', () => {
    if (ws._loadTimer) clearInterval(ws._loadTimer);
  });
}

for (let index = 0; index < players; index += 1) {
  connectOne(index);
}

await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
for (const ws of sockets) {
  if (ws._loadTimer) clearInterval(ws._loadTimer);
  try {
    ws.close();
  } catch {
    // already closed
  }
}
await new Promise((resolve) => setTimeout(resolve, 500));

const elapsed = (Date.now() - startedAt) / 1000;
const healthUrl = url.replace(/^ws/, 'http').replace(/\/ws.*$/, '/api/health');
let health = null;
try {
  health = await (await fetch(healthUrl)).json();
} catch {
  // server may already be gone
}

console.log(
  JSON.stringify(
    {
      target: url,
      players,
      seconds: elapsed,
      hz,
      opened: stats.opened,
      failed: stats.failed,
      openLatencyMs: {
        first: stats.firstOpenMs,
        last: stats.lastOpenMs,
      },
      messages: stats.messages,
      messagesPerSecond: Math.round(stats.messages / elapsed),
      snapshots: stats.snapshots,
      averageSnapshotPlayers:
        stats.snapshots > 0 ? Math.round((stats.playersSeen / stats.snapshots) * 10) / 10 : 0,
      corrections: stats.corrections,
      warnings: stats.warnings,
      receivedKiB: Math.round(stats.bytes / 1024),
      health,
    },
    null,
    2,
  ),
);
