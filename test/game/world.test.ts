import assert from "node:assert";

import { ARMY, BOSSES, COMBAT, DRUM, DRUMS, OFFLINE, PLAYER, SPECIES, TUTORIAL } from "../../src/shared/balance.js";
import { PLOT, WILD, padOf, plotToWorld } from "../../src/shared/layout.js";
import * as R from "../../src/shared/rules.js";
import { GameWorld } from "../../src/shared/world.js";

// A world with its own clock. step(s) runs the rules for that long.
function setup(change: (p: any) => void = () => null): any {
  let now = 1_700_000_000_000;
  const sent: [string | null, string, any][] = [];
  const world: any = new GameWorld((id: any, type: any, d: any): void => { sent.push([id, type, structuredClone(d)]) }, { now: () => now, rand: () => 0.4 });
  const add = (id: string, fn = change): any => {
    const p = R.newProfile();
    fn(p);
    return world.join(id, id.toUpperCase(), p);
  };
  const s = add("a");
  const step = (secs: number) => {
    for (let i = 0; i < Math.round(secs * 10); i++) {
      now += 100;
      world.tick();
    }
  };
  const last = (type: string, id = "a") => sent.filter((m: any) => m[1] === type && m[0] === id).at(-1)?.[2];
  return { world, s, add, step, sent, last, at: () => now, skip: (secs: number) => (now += secs * 1000) };
}
const done = (p: any) => {
  p.tut = TUTORIAL.done;
  p.pets = [{ id: 1, s: "budling", z: 2 }, { id: 2, s: "budling", z: 0 }];
  p.active = [1, 2];
  p.nextPet = 3;
};
const stand = (s: any, x: number, z: number) => Object.assign(s, { x, z });
const drumSpot = (s: any) => {
  const d = plotToWorld(s.plot, PLOT.drum.x, PLOT.drum.z + 2);
  stand(s, d.x, d.z);
};
function beat(t: any, i = 0) {
  const w = t.s.wild.get(i);
  stand(t.s, w.x, w.zz + 1.5);
  let hits = 0;
  while (w.state === "wild" && hits < 500) {
    t.world.handle("a", "punch", { i });
    hits++;
    t.step(0.4);
  }
  return { w, hits };
}

describe("rules: tutorial", () => {
  it("runs from the first punch to the Meadow", () => {
    const t = setup();
    assert.strictEqual(t.s.zone, "meadow");
    const { hits } = beat(t);
    assert.ok(hits >= 5 && hits <= 8, `first creature took ${hits} punches`);
    assert.strictEqual(t.s.p.tut, 2);
    t.world.handle("a", "summon", { i: 0 });
    assert.strictEqual(t.s.p.tut, 3);
    assert.strictEqual(t.last("summoned").isNew, true);
    beat(t, 1);
    t.world.handle("a", "summon", { i: 1 });
    assert.strictEqual(t.s.p.tut, 4);
    t.world.handle("a", "travel", { to: "hub" });
    assert.strictEqual(t.s.p.tut, 5);
    drumSpot(t.s);
    for (let i = 0; i < TUTORIAL.drumPower / DRUMS[0].power; i++) {
      t.world.handle("a", "drum", {});
      t.step(0.2);
    }
    assert.strictEqual(t.s.p.tut, 6);
    const pad = padOf("meadow");
    stand(t.s, pad.x, pad.z);
    t.world.handle("a", "travel", { to: "meadow" });
    assert.strictEqual(t.s.p.tut, TUTORIAL.done);
    assert.strictEqual(t.s.zone, "meadow");
  });
  it("goes back a step instead of getting stuck when the creature is released or leaves", () => {
    for (const how of ["release", "wait"]) {
      const t = setup();
      beat(t);
      if (how === "release") t.world.handle("a", "release", { i: 0 });
      else t.step(COMBAT.defeatedFor + 1);
      assert.strictEqual(t.s.p.tut, 1, how);
      t.step(3);
      assert.strictEqual(t.s.wild.get(0).state, "wild", how);
    }
  });
  it("survives a reload at every step", () => {
    for (let tut = 1; tut <= 7; tut++) {
      const t = setup((p) => Object.assign(p, R.loadProfile({ tut, pets: [{ id: 1, s: "budling", z: 2 }], active: [1] })));
      assert.strictEqual(t.s.zone, tut <= 3 ? "meadow" : "hub");
      assert.strictEqual(t.s.p.tut, tut === 2 ? 1 : tut === 4 ? 5 : tut);
    }
  });
  it("cannot knock out a beginner", () => {
    const t = setup();
    for (let i = 0; i < 50; i++) t.world.hurtPlayer(t.s, 30, t.at());
    assert.strictEqual(t.s.hp, PLAYER.tutorialFloor);
    assert.strictEqual(t.s.down, false);
  });
});

describe("rules: combat", () => {
  it("refuses punches from too far, too fast, at nothing, or while knocked out", () => {
    const t = setup(done);
    const pad = padOf("meadow");
    stand(t.s, pad.x, pad.z);
    t.world.handle("a", "travel", { to: "meadow" });
    const w = t.s.wild.get(0);
    stand(t.s, w.x, w.zz + 30);
    t.world.handle("a", "punch", { i: 0 });
    assert.strictEqual(w.hp, w.max, "too far");
    for (const i of [99, "x", null, -1, "__proto__"]) t.world.handle("a", "punch", { i });
    stand(t.s, w.x, w.zz + 1);
    w.hp = w.max = 1e9;
    for (let i = 0; i < 100; i++) t.world.handle("a", "punch", { i: 0 });
    const hits = t.sent.filter((m: any) => m[1] === "punched").length;
    assert.ok(hits <= 2, `${hits} punches in one instant`);
    t.s.down = true;
    t.step(2);
    t.world.handle("a", "punch", { i: 0 });
    assert.strictEqual(t.sent.filter((m: any) => m[1] === "punched").length, hits);
  });
  it("only summons what was beaten", () => {
    const t = setup();
    t.world.handle("a", "summon", { i: 0 });
    assert.strictEqual(t.s.p.pets.length, 0);
    assert.strictEqual(t.last("no").why, "gone");
  });
  it("lets the pets help, and a creature calm down when its player leaves", () => {
    const t = setup(done);
    stand(t.s, padOf("meadow").x, padOf("meadow").z);
    t.world.handle("a", "travel", { to: "meadow" });
    const w = t.s.wild.get(0);
    w.hp = w.max = 1e6;
    stand(t.s, w.x, w.zz + 1);
    t.world.handle("a", "punch", { i: 0 });
    t.step(4);
    assert.ok(t.sent.some((m: any) => m[1] === "petHit"));
    assert.ok(t.s.hp < PLAYER.hp, "it fights back");
    stand(t.s, w.x, w.zz + 40);
    t.step(3);
    assert.strictEqual(w.hp, w.max);
  });
  it("sends a player to storage-full and army-full correctly", () => {
    const t = setup(done);
    const got = t.world.addPet(t.s, "sparkfang", 1);
    assert.strictEqual(got.active, false, "two slots are taken");
    t.s.p.pets = Array.from({ length: ARMY.storageMax }, (_, i) => ({ id: i + 1, s: "budling", z: 0 }));
    assert.strictEqual(t.world.addPet(t.s, "budling", 0), null);
  });
  it("costs nothing to be knocked out", () => {
    const t = setup((p) => {
      done(p);
      p.coins = 777;
    });
    t.world.hurtPlayer(t.s, 500, t.at());
    assert.strictEqual(t.s.down, true);
    t.world.handle("a", "respawn", {});
    assert.deepStrictEqual([t.s.down, t.s.hp, t.s.p.coins, t.s.p.pets.length], [false, PLAYER.hp, 777, 2]);
    t.world.hurtPlayer(t.s, 500, t.at());
    assert.strictEqual(t.s.down, false, "safe for a moment after");
  });
  it("keeps a revive that arrives too late for the next knockout", () => {
    const t = setup(done);
    t.world.revive("a");
    assert.strictEqual(t.s.p.savedRevive, 1);
    t.world.hurtPlayer(t.s, 500, t.at());
    assert.deepStrictEqual([t.s.down, t.s.p.savedRevive], [false, 0]);
  });
});

describe("rules: movement and travel", () => {
  it("puts back a teleport and accepts running", () => {
    const t = setup(done);
    const { x, z } = t.s;
    t.step(1);
    t.world.handle("a", "pose", { x: x + 80, y: 0, z, zone: "hub" });
    assert.strictEqual(t.s.x, x);
    assert.ok(t.last("correct"));
    let px = x;
    for (let i = 0; i < 30; i++) {
      t.step(0.1);
      px += Math.sign(-x) * PLAYER.speed * 0.1;
      t.world.handle("a", "pose", { x: px, y: 0, z, zone: "hub" });
    }
    assert.ok(Math.abs(t.s.x - px) < 0.01);
    for (const bad of [{ x: NaN, y: 0, z: 0 }, { x: "1", y: 0, z: 0 }, {}, null]) t.world.handle("a", "pose", bad);
    assert.ok(Math.abs(t.s.x - px) < 0.01);
  });
  it("only opens pads that are near, unlocked and finished", () => {
    const t = setup(done);
    t.world.handle("a", "travel", { to: "meadow" });
    assert.strictEqual(t.last("no").why, "far");
    const pad = padOf("canyon");
    stand(t.s, pad.x, pad.z);
    t.world.handle("a", "travel", { to: "canyon" });
    assert.strictEqual(t.last("no").why, "locked");
    t.world.handle("a", "travel", { to: "peaks" });
    assert.strictEqual(t.last("no").why, "soon");
    t.world.handle("a", "travel", { to: "constructor" });
    assert.strictEqual(t.s.zone, "hub");
    t.s.p.zones.push("canyon");
    t.world.handle("a", "travel", { to: "canyon" });
    assert.strictEqual(t.s.zone, "canyon");
  });
});

describe("rules: money", () => {
  it("never sells without the Coins, and never goes below zero", () => {
    const t = setup(done);
    for (const [type, msg] of [["buySlot", {}], ["upDrum", {}], ["upPlot", {}], ["upgrade", { k: "speed" }], ["shop", { k: "power2" }]] as const) t.world.handle("a", type, msg);
    assert.deepStrictEqual([t.s.p.coins, t.s.p.slots, t.s.p.drum, t.s.p.plot, t.s.p.up.speed, t.s.p.boosts], [0, ARMY.startSlots, 0, 0, 0, {}]);
    for (const k of ["__proto__", "constructor", "nope", 3, null]) {
      t.world.handle("a", "upgrade", { k });
      t.world.handle("a", "shop", { k });
    }
    assert.ok(t.s.p.coins === 0);
  });
  it("charges exact prices up to the maximum", () => {
    const t = setup((p) => {
      done(p);
      p.coins = 1e12;
    });
    let paid = 0;
    for (const cost of ARMY.slotCosts) {
      t.world.handle("a", "buySlot", {});
      paid += cost;
    }
    assert.strictEqual(t.s.p.coins, 1e12 - paid);
    t.world.handle("a", "buySlot", {});
    assert.strictEqual(t.s.p.coins, 1e12 - paid);
    assert.strictEqual(t.last("no").why, "max");
  });
  it("sells only owned pets, once, and never the last one", () => {
    const t = setup(done);
    t.world.handle("a", "sell", { id: 42 });
    assert.strictEqual(t.s.p.coins, 0);
    const price = R.petPrice(t.s.p.pets[0]);
    t.world.handle("a", "sell", { id: 1 });
    t.world.handle("a", "sell", { id: 1 });
    assert.strictEqual(t.s.p.coins, price);
    assert.deepStrictEqual(t.s.p.active, [2]);
    t.world.handle("a", "sell", { id: 2 });
    assert.strictEqual(t.s.p.pets.length, 1);
  });
  it("pays active pets only at home, and penned pets always", () => {
    const t = setup((p) => {
      done(p);
      p.pets.push({ id: 3, s: "sparkfang", z: 2 });
    });
    const pen = SPECIES.sparkfang.income;
    const both = pen + R.petIncome({ s: "budling", z: 2 }) + R.petIncome({ s: "budling", z: 0 });
    t.step(10);
    assert.strictEqual(t.s.p.coins, both * 10);
    stand(t.s, 0, 0);
    t.step(1);
    const before = t.s.p.coins;
    t.step(5);
    assert.strictEqual(t.s.p.coins - before, pen * 5);
  });
  it("caps offline earnings and ignores short breaks", () => {
    const away = (secs: number) => {
      const t = setup();
      const p = R.newProfile();
      done(p);
      p.pets.push({ id: 3, s: "sparkfang", z: 2 });
      p.lastSeen = t.at() - secs * 1000;
      t.world.join("b", "B", p);
      return t.last("welcome", "b").offline?.coins ?? 0;
    };
    assert.strictEqual(away(30), 0);
    assert.strictEqual(away(600), Math.floor(SPECIES.sparkfang.income * OFFLINE.rate * 600));
    assert.strictEqual(away(1e7), Math.floor(SPECIES.sparkfang.income * OFFLINE.rate * OFFLINE.capHours * 3600));
  });
  it("applies event multipliers to what is earned, not to what is sold", () => {
    const t = setup(done);
    t.world.setKnobs({ coinsMultiplier: 3, powerMultiplier: 2 });
    drumSpot(t.s);
    t.world.handle("a", "drum", {});
    assert.strictEqual(t.s.p.power, DRUMS[0].power * 2);
    const price = R.petPrice(t.s.p.pets[1]);
    const before = t.s.p.coins;
    t.world.handle("a", "sell", { id: 2 });
    assert.strictEqual(t.s.p.coins - before, price);
  });
  it("gives index rewards once and only when reached", () => {
    const t = setup(done);
    t.world.handle("a", "indexReward", {});
    assert.strictEqual(t.s.p.rewards, 0);
    t.s.p.index = { "budling:0": 1, "budling:1": 1, "budling:2": 1 };
    t.world.handle("a", "indexReward", {});
    t.world.handle("a", "indexReward", {});
    assert.strictEqual(t.s.p.rewards, 1);
  });
  it("counts videos and hands over the item exactly at the goal", () => {
    const t = setup(done);
    const item = { id: "chest", name: "Chest", gives: { pet: "solwyrm", size: 3 } };
    t.world.countVideo("a", item, 2);
    assert.deepStrictEqual([t.s.p.video.chest, t.s.p.pets.length], [1, 2]);
    t.world.countVideo("a", item, 2);
    assert.deepStrictEqual([t.s.p.video.chest, t.s.p.pets.length], [0, 3]);
  });
});

describe("rules: drum", () => {
  it("works only at the own drum and at an honest rate", () => {
    const t = setup(done);
    stand(t.s, 0, 0);
    t.world.handle("a", "drum", {});
    assert.strictEqual(t.s.p.power, 0);
    drumSpot(t.s);
    for (let i = 0; i < 200; i++) t.world.handle("a", "drum", {});
    assert.ok(t.s.p.power <= 3 * DRUMS[0].power);
    t.step(5);
    const from = t.s.p.power;
    for (let i = 0; i < 100; i++) {
      t.world.handle("a", "drum", {});
      t.step(0.1);
    }
    assert.ok(t.s.p.power - from <= DRUMS[0].power * (10 * DRUM.maxRate + 3));
  });
  it("rewards the beat once per beat and believes no faraway clock", () => {
    const t = setup(done);
    drumSpot(t.s);
    const beatMs = DRUM.beat * 1000;
    const next = Math.ceil(t.at() / beatMs) * beatMs;
    t.world.handle("a", "drum", { t: next });
    assert.strictEqual(t.last("beat").onBeat, true);
    t.world.handle("a", "drum", { t: next + 5 });
    assert.strictEqual(t.last("beat").onBeat, false);
    t.step(2);
    t.world.handle("a", "drum", { t: next + beatMs * 1000 });
    assert.strictEqual(t.last("beat").onBeat, false);
  });
});

describe("rules: bosses", () => {
  const fight = (t: any, s: any) => {
    s.p.zones = ["meadow"];
    s.zone = "meadow";
    stand(s, WILD.meadow.boss.x, WILD.meadow.boss.z + 5);
  };
  it("are shared, reward everyone who helped and open the next zone", () => {
    const t = setup((p) => {
      done(p);
      p.pets = p.active = [];
    });
    const b = t.add("b");
    const lazy = t.add("c");
    for (const s of [t.s, b, lazy]) fight(t, s);
    const boss = t.world.bosses.meadow;
    t.world.hurtBoss(t.s, boss, boss.max * 0.6, t.at());
    t.world.hurtBoss(b, boss, boss.max * 0.4, t.at());
    const first = BOSSES.meadow.coins + BOSSES.meadow.firstCoins;
    assert.deepStrictEqual([t.s.p.coins, b.p.coins, lazy.p.coins], [first, first, 0]);
    assert.ok(t.s.p.zones.includes("canyon") && b.p.zones.includes("canyon") && !lazy.p.zones.includes("canyon"));
    assert.strictEqual(t.last("bossWin", "b").unlocked, "canyon");
    t.step(BOSSES.meadow.respawn + 1);
    assert.strictEqual(t.world.bosses.meadow.hp, boss.max);
    t.world.hurtBoss(t.s, t.world.bosses.meadow, boss.max, t.at());
    assert.strictEqual(t.s.p.coins, first + BOSSES.meadow.coins, "the first-win bonus comes once");
  });
  it("warn before they strike, and only hit who stayed in the warning", () => {
    const t = setup(done);
    fight(t, t.s);
    const b = t.add("b", done);
    fight(t, b);
    const boss = t.world.bosses.meadow;
    t.world.hurtBoss(t.s, boss, 10, t.at());
    while (!boss.attack) t.step(0.1);
    const warned = t.at();
    const windup = boss.attack.windup;
    assert.ok(windup >= 1);
    stand(b, 0, WILD.meadow.boss.z + 20);
    const hp = b.hp;
    while (boss.attack) t.step(0.1);
    assert.ok(t.at() - warned >= windup * 1000 - 100);
    assert.ok(t.s.hp < PLAYER.hp);
    assert.strictEqual(b.hp, hp);
  });
  it("heal when everyone has left", () => {
    const t = setup(done);
    fight(t, t.s);
    t.world.hurtBoss(t.s, t.world.bosses.meadow, 100, t.at());
    stand(t.s, 0, 40);
    t.step(20);
    assert.deepStrictEqual([t.world.bosses.meadow.state, t.world.bosses.meadow.hp], ["idle", BOSSES.meadow.hp]);
  });
});

describe("rules: saved profiles", () => {
  it("repair anything that was stored", () => {
    const p: any = R.loadProfile({
      coins: -5, power: Infinity, slots: 99, drum: 50, plot: "x", up: { speed: 1e9, punch: null }, pets: [{ id: 1, s: "budling", z: 2 }, { id: 1, s: "budling", z: 2 }, { id: 2, s: "nope", z: 0 }, null, { id: 3, s: "solwyrm", z: 9 }],
      active: [1, 1, 3, 77], index: { "budling:2": 1, "x:1": 1 }, zones: ["canyon", "moon"], tut: 2, boosts: { power2: 5, hack: 1 }, wins: { meadow: 2, x: 1 },
    });
    assert.deepStrictEqual([p.coins, p.power, p.slots, p.drum, p.plot, p.up.speed, p.up.punch], [0, 0, ARMY.startSlots + ARMY.slotCosts.length, DRUMS.length - 1, 0, 10, 0]);
    assert.deepStrictEqual(p.pets.map((x: any) => x.id), [1]);
    assert.deepStrictEqual([p.active, p.index, p.zones, p.tut, p.boosts, p.wins], [[1], { "budling:2": 1 }, ["meadow", "canyon"], 1, { power2: 5 }, { meadow: 2 }]);
    for (const bad of [null, 5, "x", []] as any[]) assert.strictEqual((R.loadProfile(bad) as any).tut, 1);
  });
  it("come back unchanged", () => {
    const p: any = R.newProfile();
    done(p);
    p.coins = 123.5;
    assert.deepStrictEqual(R.loadProfile(JSON.parse(JSON.stringify(p))), p);
  });
  it("shorten numbers", () => assert.deepStrictEqual([0, 5400, 99999, 150000, 12.5e6, 3.4e6, 1.2e9, 5.6e12].map(R.fmt), ["0", "5,400", "99,999", "150K", "12.5M", "3.4M", "1.2B", "5.6T"]));
});
