import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("./build/index.js", import.meta.url), "utf8");
const sandbox = {};
vm.runInNewContext(source, sandbox);

const registered = { match: null, rpcs: {} };
sandbox.InitModule(
  {},
  {},
  {},
  {
    registerMatch(name, handler) {
      registered.match = { name, handler };
    },
    registerRpc(name, handler) {
      registered.rpcs[name] = handler;
    },
  },
);

const match = registered.match.handler;

function createPresence(userId) {
  return {
    userId,
    sessionId: `session-${userId}`,
    username: userId,
    node: "test",
  };
}

function createHarness() {
  const sent = [];
  const dispatcher = {
    broadcastMessage(opCode, data, presences, _sender, reliable) {
      sent.push({
        opCode,
        data: typeof data === "string" ? JSON.parse(data) : null,
        recipients: (presences || []).map((presence) => presence.userId),
        reliable,
      });
    },
  };
  const nk = {
    binaryToString(data) {
      return Buffer.from(data).toString("utf8");
    },
    storageRead() {
      return [];
    },
    storageWrite() {
      return [];
    },
    matchGet() {
      return null;
    },
    matchCreate() {
      return "new-match";
    },
  };
  return { sent, dispatcher, nk };
}

function stateMessage(presence, x, z) {
  return {
    opCode: 1,
    sender: presence,
    data: Buffer.from(JSON.stringify({ x, z }), "utf8"),
  };
}

test("registers an authenticated shared-world join RPC", () => {
  const rpc = registered.rpcs.campus_join_world;
  assert.equal(typeof rpc, "function");
  assert.deepEqual(
    JSON.parse(rpc(
      { userId: "player-1" },
      {},
      {
        storageRead: () => [{
          value: { matchId: "world-1" },
          version: "version-1",
        }],
        matchGet: (matchId) => ({
          matchId,
          size: 12,
          label: "campus-main",
        }),
      },
      "",
    )),
    { matchId: "world-1" },
  );

  const writes = [];
  assert.deepEqual(
    JSON.parse(rpc(
      { userId: "player-2" },
      {},
      {
        storageRead: () => [],
        storageWrite: (objects) => {
          writes.push(objects[0]);
          return [];
        },
        matchCreate: () => "created-world",
      },
      "",
    )),
    { matchId: "created-world" },
  );
  assert.equal(writes[0].userId, "00000000-0000-0000-0000-000000000000");
  assert.equal(writes[0].version, "*");

  assert.throws(
    () => rpc({}, {}, {}, ""),
    (error) => error.code === 16,
  );
});

test("routes state only to nearby players and rejects implausible movement", () => {
  const { sent, dispatcher, nk } = createHarness();
  const join = match.matchInit({}, {}, nk, {});
  const playerA = createPresence("player-a");
  const playerB = createPresence("player-b");
  const playerC = createPresence("player-c");
  let state = match.matchJoin({}, {}, nk, dispatcher, 0, join.state, [
    playerA,
    playerB,
    playerC,
  ]).state;

  state = match.matchLoop({}, {}, nk, dispatcher, 1, state, [
    stateMessage(playerA, 0, 0),
    stateMessage(playerB, 10, 0),
    stateMessage(playerC, 120, 0),
  ]).state;

  assert.ok(
    sent.some(
      (message) =>
        message.opCode === 1 &&
        message.data.player.playerId === "player-b" &&
        message.recipients.includes("player-a"),
    ),
  );
  assert.ok(
    sent.every(
      (message) =>
        message.data?.player?.playerId !== "player-c" ||
        (!message.recipients.includes("player-a") &&
          !message.recipients.includes("player-b")),
    ),
  );

  sent.length = 0;
  state = match.matchLoop({}, {}, nk, dispatcher, 2, state, [
    stateMessage(playerC, 0, 0),
  ]).state;

  assert.equal(state.players["player-c"].x, 120);
  assert.ok(sent.some((message) => message.opCode === 4));
  assert.ok(
    sent.every(
      (message) =>
        !message.recipients.includes("player-a") &&
        !message.recipients.includes("player-b"),
    ),
  );

  sent.length = 0;
  state = match.matchLoop({}, {}, nk, dispatcher, 23, state, [
    stateMessage(playerC, 50, 0),
  ]).state;
  assert.equal(state.players["player-c"].x, 50);
  assert.ok(
    sent.some(
      (message) =>
        message.opCode === 1 &&
        message.data.player.playerId === "player-c" &&
        message.recipients.includes("player-b"),
    ),
  );

  sent.length = 0;
  state = match.matchLoop({}, {}, nk, dispatcher, 40, state, [
    stateMessage(playerC, 85, 0),
  ]).state;
  assert.equal(state.players["player-c"].x, 85);
  assert.ok(
    sent.some(
      (message) =>
        message.opCode === 3 &&
        message.data.playerId === "player-c" &&
        message.recipients.includes("player-b"),
    ),
  );
});
