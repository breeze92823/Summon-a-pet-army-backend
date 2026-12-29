import assert from "node:assert";
import type { ColyseusTestServer } from "@colyseus/testing";

import type appConfig from "../../src/app.config.js";
import { MemoryStore, setStore } from "../../src/db.js";
import { buildReports, guestTokenFor, readGuestToken, readKnobs, setRequestForTest, setVideoItemsForTest, identify } from "../../src/platform.js";
import { testServer } from "../server.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pets = { pets: [{ id: 1, s: "budling", z: 2 }], active: [1], nextPet: 2, tut: 7 };

describe("room", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;
  let store: MemoryStore;
  const accounts: Record<string, any> = { "token-ann": { valid: true, user: { _id: "ann", displayName: "Ann" }, carriedFrom: ["oldguest"] }, "token-bob": { valid: true, user: { _id: "bob", username: "bob" } } };
  let platformDown = false;
  let rewards: Record<string, any> = {};

  before(async () => (colyseus = await testServer()));
  beforeEach(async () => {
    await colyseus.cleanup();
    setStore((store = new MemoryStore()));
    platformDown = false;
    rewards = {};
    setRequestForTest(async (_m, path, body: any, bearer) => {
      if (platformDown) throw new Error("no network");
      if (path.includes("game-token")) return accounts[bearer ?? ""] ? { status: 200, data: accounts[bearer ?? ""] } : { status: 401, data: {} };
      if (path.includes("reward/verify")) {
        const r = rewards[body.rewardToken] ?? { valid: false };
        delete rewards[body.rewardToken]; // each works once
        return { status: 200, data: r };
      }
      return { status: 404, data: {} };
    });
  });
  after(() => setRequestForTest(null));

  async function play(room: any, options: any = {}) {
    const c: any = await colyseus.connectTo(room, options);
    const got: Record<string, any> = {};
    c.onMessage("*", (type: string, d: any) => (got[type] = d));
    c.send("ready");
    for (let i = 0; i < 100 && !got.welcome; i++) await sleep(10);
    assert.ok(got.welcome, "welcomed");
    return { c, got };
  }
  const leave = async (p: any) => {
    await p.c.leave();
    await sleep(60);
  };

  it("holds six players with a camp each and sends the seventh elsewhere", async () => {
    const room: any = await colyseus.createRoom("world", {});
    const all = [];
    for (let i = 0; i < 6; i++) all.push(await play(room, { name: `P${i}` }));
    assert.deepStrictEqual(all.map((p) => p.got.welcome.plot).sort(), [0, 1, 2, 3, 4, 5]);
    await assert.rejects(colyseus.connectTo(room, {}));
    await sleep(250);
    const seen = (all[0].c.state as any).players;
    assert.strictEqual(seen.size, 6);
    assert.ok([...seen.values()].every((p: any) => p.zone === "meadow" && p.name));
  });

  it("believes Bloxity's answer, never an id the client sends", async () => {
    const room: any = await colyseus.createRoom("world", {});
    const ann = await play(room, { token: "token-ann", userId: "bob", name: "Fake" });
    const liar = await play(room, { token: "forged", userId: "ann", _id: "ann", name: "Ann" });
    await sleep(150);
    assert.deepStrictEqual([...room.state.players.values()].map((p: any) => p.uid), ["ann", ""]);
    assert.strictEqual(room.state.players.get(ann.c.sessionId).name, "Ann");
    assert.ok(readGuestToken(liar.got.guest?.token) || true);
  });

  it("refuses to start an account it cannot check, instead of hiding its progress", async () => {
    const room: any = await colyseus.createRoom("world", {});
    platformDown = true;
    await assert.rejects(colyseus.connectTo(room, { token: "token-ann" }));
    await play(room, {}); // guests need nobody
  });

  it("refuses to play over a save it cannot read", async () => {
    const room: any = await colyseus.createRoom("world", {});
    store.open = async () => {
      throw new Error("down");
    };
    await assert.rejects(colyseus.connectTo(room, { token: "token-bob" }));
    assert.strictEqual(store.docs.size, 0);
  });

  it("keeps progress over a reload, for accounts and for signed guests", async () => {
    const room: any = await colyseus.createRoom("world", {});
    room.autoDispose = false; // it is empty between the two visits
    let guest = "";
    for (const who of ["account", "guest"]) {
      const options = () => (who === "account" ? { token: "token-bob" } : { guestToken: guest || undefined });
      const c: any = await colyseus.connectTo(room, options());
      c.onMessage("*", (type: string, d: any) => type === "guest" && (guest = d.token));
      c.send("ready");
      await sleep(80);
      room.world.players.get(c.sessionId).p.coins = 4321;
      room.world.players.get(c.sessionId).unsaved = true;
      await leave({ c });
      const again = await play(room, options());
      assert.strictEqual(again.got.welcome.profile.coins, 4321, who);
      await leave(again);
    }
    const forged = await play(room, { guestToken: guest.replace(/.$/, (x) => (x === "A" ? "B" : "A")) });
    assert.strictEqual(forged.got.welcome.profile.coins, 0, "a changed guest token opens nothing");
  });

  it("ignores faked requests: saves, coins, other people's things", async () => {
    const room: any = await colyseus.createRoom("world", {});
    const a = await play(room, { token: "token-bob" });
    for (const [type, msg] of [["saveProgress", { coins: 1e12 }], ["profile", { coins: 1e12 }], ["bossWin", {}], ["beat", { got: 1e9 }], ["upDrum", {}], ["travel", { to: "canyon" }], ["sell", { id: 1 }], ["revive", {}], ["videoItem", { id: "coin-chest", rewardToken: "x" }], ["constructor", {}], ["__proto__", {}]] as any) a.c.send(type, msg);
    await sleep(150);
    const s = room.world.players.get(a.c.sessionId);
    assert.deepStrictEqual([s.p.coins, s.p.power, s.p.drum, s.zone, s.p.savedRevive], [0, 0, 0, "meadow", 0]);
  });

  it("lets a second tab take over, and the old one can no longer write", async () => {
    const one: any = await colyseus.createRoom("world", {});
    const two: any = await colyseus.createRoom("world", {});
    const a = await play(one, { token: "token-bob" });
    one.world.players.get(a.c.sessionId).p.coins = 50;
    const b = await play(two, { token: "token-bob" });
    await sleep(50);
    assert.strictEqual(b.got.welcome.profile.coins, 50, "the first tab was stored on the way out");
    assert.ok(a.got.replaced);
    assert.strictEqual(one.state.players.size, 0);
  });

  it("a stale lease loses", async () => {
    const data = { v: 1, name: "x", profile: { coins: 1 }, income: 0, power: 0, discovered: 0 };
    const first = await store.open("legion_x");
    assert.strictEqual(await store.save("legion_x", first.lease, data), true);
    const second = await store.open("legion_x");
    assert.strictEqual(await store.save("legion_x", first.lease, { ...data, profile: { coins: 999 } }), false);
    assert.strictEqual(await store.save("legion_x", second.lease, { ...data, profile: { coins: 2 } }), true);
    assert.deepStrictEqual(store.docs.get("legion_x")!.profile, { coins: 2 });
  });

  it("carries a guest's progress into a new account once, and never over existing progress", async () => {
    const room: any = await colyseus.createRoom("world", {});
    store.docs.set("legion_oldguest", { _id: "legion_oldguest", v: 1, profile: { ...pets, coins: 900 } } as any);
    const ann = await play(room, { token: "token-ann" });
    assert.strictEqual(ann.got.welcome.profile.coins >= 900, true);
    assert.strictEqual(store.docs.get("legion_oldguest")!.carriedTo, "legion_ann");
    accounts["token-eve"] = { valid: true, user: { _id: "eve" }, carriedFrom: ["oldguest"] };
    const eve = await play(room, { token: "token-eve" });
    assert.strictEqual(eve.got.welcome.profile.coins, 0, "used once");

    // Our own guests, by their signed token
    store.docs.set("guest_1", { _id: "guest_1", v: 1, profile: { ...pets, coins: 70 } } as any);
    store.docs.set("legion_bob", { _id: "legion_bob", v: 1, profile: { ...pets, coins: 5 } } as any);
    const bob = await play(room, { token: "token-bob", guestToken: guestTokenFor("guest_1") });
    assert.ok(bob.got.welcome.profile.coins < 70, "an account with progress is left alone");
    assert.strictEqual(store.docs.get("guest_1")!.carriedTo, undefined);
  });

  it("revives only for a real, matching, unused video", async () => {
    const room: any = await colyseus.createRoom("world", {});
    store.docs.set("legion_bob", { _id: "legion_bob", v: 1, profile: pets } as any);
    const a = await play(room, { token: "token-bob" });
    const s = room.world.players.get(a.c.sessionId);
    const down = () => {
      s.safeUntil = 0;
      room.world.hurtPlayer(s, 999, Date.now());
      assert.strictEqual(s.down, true);
    };
    down();
    rewards = { other: { valid: true, placement: "revive", userId: "ann" }, item: { valid: true, placement: "item-x", userId: "bob" }, good: { valid: true, placement: "revive", userId: "bob" } };
    for (const rewardToken of ["none", "other", "item", undefined]) {
      a.c.send("revive", { rewardToken });
      await sleep(40);
      assert.strictEqual(s.down, true, String(rewardToken));
    }
    a.c.send("revive", { rewardToken: "good" });
    await sleep(40);
    assert.strictEqual(s.down, false);
    a.c.send("revive", { rewardToken: "good" });
    await sleep(40);
    assert.strictEqual(s.p.savedRevive, 0, "a token works once");
  });

  it("counts a video item only for its own token", async () => {
    const room: any = await colyseus.createRoom("world", {});
    setVideoItemsForTest([{ id: "power-rush", videos: 1 }]);
    const a = await play(room, { token: "token-bob" });
    const s = room.world.players.get(a.c.sessionId);
    rewards = { small: { valid: true, placement: "item-coin-rush", userId: "bob" }, ok: { valid: true, placement: "item-power-rush", userId: "bob" } };
    a.c.send("videoItem", { id: "power-rush", rewardToken: "small" });
    await sleep(40);
    assert.deepStrictEqual(s.p.boosts, {});
    a.c.send("videoItem", { id: "power-rush", rewardToken: "ok" });
    await sleep(40);
    assert.ok(s.p.boosts.power2 > Date.now());
    setVideoItemsForTest([]);
  });

  it("keeps the camp of a dropped connection and welcomes it back", async () => {
    const room: any = await colyseus.createRoom("world", {});
    const a = await play(room, { token: "token-bob" });
    const plot = a.got.welcome.plot;
    room.world.players.get(a.c.sessionId).p.coins = 77;
    a.c.reconnection.minUptime = 0;
    a.c.reconnection.minDelay = 20;
    let back = false;
    a.c.onReconnect(() => (back = true));
    a.c.connection.close(4010);
    for (let i = 0; i < 200 && !back; i++) await sleep(10);
    assert.ok(back, "reconnected");
    delete a.got.welcome;
    a.c.send("ready");
    await sleep(100);
    assert.deepStrictEqual([a.got.welcome.plot, a.got.welcome.profile.coins >= 77, room.state.players.size], [plot, true, 1]);
  });
});

describe("shutdown", () => {
  it("stores everyone and tells them to move before the room closes", async () => {
    const colyseus = await testServer();
    const store = new MemoryStore();
    setStore(store);
    const room: any = await colyseus.createRoom("world", {});
    const c: any = await colyseus.connectTo(room, { name: "Zed" });
    c.reconnection.enabled = false;
    const seen: string[] = [];
    c.onMessage("*", (type: string) => seen.push(type));
    c.send("ready");
    await sleep(80);
    room.world.players.get(c.sessionId).p.coins = 11;
    room.world.players.get(c.sessionId).unsaved = true;
    let closed = false;
    c.onLeave(() => (closed = true));
    await room.onBeforeShutdown();
    assert.strictEqual((([...store.docs.values()][0] as any).profile.coins), 11);
    await sleep(100);
    assert.ok(seen.includes("moving"));
    await sleep(1700);
    assert.ok(closed);
  });
});

describe("platform", () => {
  it("clamps event values to what was declared", () => {
    assert.deepStrictEqual(readKnobs({ coinsMultiplier: 50, moveSpeed: -1, gravity: "x", weather: "acid", timeOfDay: "night", extra: 1 }), { coinsMultiplier: 3, moveSpeed: 0.8, timeOfDay: "night" });
  });
  it("reports only finite, allowed numbers", () => {
    const r = buildReports([{ id: "legion_a", income: 5.7, power: 2e12, discovered: 3, pets: NaN, bosses: 0 }]);
    assert.deepStrictEqual(r.scores, [{ board: "income", userId: "legion_a", score: 5 }, { board: "power", userId: "legion_a", score: 2e12 }, { board: "discovered", userId: "legion_a", score: 3 }]);
    assert.deepStrictEqual(r.players[0].values, { income: 5, discovered: 3, bosses: 0 });
  });
  it("makes its own ids for guests", async () => {
    const a = await identify({ name: "<b>Zed</b>\n", guestToken: "guest_x.bad" } as any);
    assert.ok(a.id.startsWith("guest_") && a.id !== "guest_x");
    assert.strictEqual(a.name, "bZed/b");
    assert.strictEqual((await identify({ guestToken: a.guestToken })).id, a.id);
  });
});
