import assert from "node:assert";

import { ARMY, BOSSES, BOSS_RULES, BOUNTY, COMBAT, DAILY, DRUM, DRUMS, GIFTS, OFFLINE, PET, PLAYER, PLOTS, QUESTS, RESTED, SPECIES, TUTORIAL, ZONES, bossSpecies, speciesOf } from "../../src/shared/balance.js";
import { BOSS_CARD, PLOT, WILD, padOf, plotToWorld } from "../../src/shared/layout.js";
import * as R from "../../src/shared/rules.js";
import { GameWorld, SHAPES, inShape } from "../../src/shared/world.js";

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
  p.pets = [{ id: 1, s: "budling", z: 2, x: 0 }, { id: 2, s: "budling", z: 0, x: 0 }];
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
    for (let i = 0; i < 40 && t.s.p.tut === 5; i++) {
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
    t.world.handle("a", "travel", { to: "nowhere" });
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
      p.coins = 1e15;
      p.zones = ZONES.map((z: any) => z.id);
      for (const z of p.zones) p.quests[z] = { n: QUESTS[z as "meadow"].length, c: 0 };
    });
    t.s.p.daily.list = [];
    t.s.p.coins = 1e15;
    let paid = 0;
    for (const cost of ARMY.slotCosts) {
      t.world.handle("a", "buySlot", {});
      paid += cost;
    }
    assert.strictEqual(t.s.p.coins, 1e15 - paid);
    t.world.handle("a", "buySlot", {});
    assert.strictEqual(t.s.p.coins, 1e15 - paid);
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
      p.pets.push({ id: 3, s: "sparkfang", z: 2, x: 0 });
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
  it("sells only what the newest world allows", () => {
    const t = setup((p) => {
      done(p);
      p.coins = 1e14;
    });
    for (let i = 0; i < 30; i++) for (const [type, m] of [["upDrum", {}], ["upPlot", {}], ["buySlot", {}], ["upgrade", { k: "fist" }]] as const) t.world.handle("a", type, m);
    assert.deepStrictEqual([t.s.p.drum, t.s.p.plot, t.s.p.slots, t.s.p.up.fist], [3, 1, 4, 8]);
    assert.strictEqual(t.last("no").why, "world");
  });
  it("applies event multipliers to what is earned, not to what is sold", () => {
    const t = setup(done);
    t.world.setKnobs({ coinsMultiplier: 3, powerMultiplier: 2 });
    drumSpot(t.s);
    t.world.handle("a", "drum", {});
    assert.strictEqual(t.s.p.power, Math.round(DRUMS[0].power * (DRUM.fullAfter / DRUM.holdEvery) * 2));
    const price = R.petPrice(t.s.p.pets[1]);
    const before = t.s.p.coins;
    t.world.handle("a", "sell", { id: 2 });
    assert.strictEqual(t.s.p.coins - before, price);
  });
  it("pays a complete world once: income for good and a Mystery Soul", () => {
    const t = setup(done);
    t.world.handle("a", "claimWorld", { zone: "meadow" });
    assert.deepStrictEqual(t.s.p.worlds, []);
    for (const id of speciesOf("meadow")) t.s.p.index[id] = 1;
    const before = R.incomeBonus(t.s.p);
    t.world.handle("a", "claimWorld", { zone: "meadow" });
    t.world.handle("a", "claimWorld", { zone: "meadow" });
    assert.deepStrictEqual([t.s.p.worlds, t.s.p.souls], [["meadow"], 1]);
    assert.ok(Math.abs(R.incomeBonus(t.s.p) - before - 0.1) < 1e-9);
    t.world.handle("a", "soul", {});
    t.world.handle("a", "soul", {});
    assert.deepStrictEqual([t.s.p.souls, t.s.p.pets.length], [0, 3]);
    assert.strictEqual(SPECIES[t.last("soulOpened").pet.s].zone, "meadow", "only from worlds that are open");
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
    assert.strictEqual(t.sent.filter((m: any) => m[1] === "beat").length, 1, "one beat, then the drum needs its time");
    t.step(5);
    const from = t.s.p.power;
    for (let i = 0; i < 100; i++) {
      t.world.handle("a", "drum", {});
      t.step(0.1);
    }
    assert.ok(t.sent.filter((m: any) => m[1] === "beat").length <= 1 + Math.ceil(10 / (DRUM.cooldown - DRUM.slack)));
    // A beat pays for the time since the last one, so sending them early earns nothing extra.
    const held = (DRUMS[0].power / DRUM.holdEvery) * (10 + DRUM.fullAfter);
    assert.ok(t.s.p.power - from <= held * (1 + DRUM.beatBonus), `${t.s.p.power - from} against ${held}`);
  });
  it("rewards a beat right when the drum is ready and believes no faraway clock", () => {
    const t = setup(done);
    drumSpot(t.s);
    const beat = (at: number) => {
      t.world.handle("a", "drum", { t: at });
      return t.last("beat").onBeat;
    };
    assert.strictEqual(beat(t.at()), false, "the first one has nothing to follow");
    t.step(DRUM.cooldown + 0.1);
    assert.strictEqual(beat(t.at()), true);
    t.step(DRUM.cooldown + 1);
    assert.strictEqual(beat(t.at()), false, "late");
    t.step(DRUM.cooldown);
    assert.strictEqual(beat(t.at() + 500000), false);
  });
});

const fight = (s: any, zone = "meadow") => {
  s.p.zones = ZONES.slice(0, ZONES.findIndex((z: any) => z.id === zone) + 1).map((z: any) => z.id);
  s.zone = zone;
  stand(s, WILD[zone as "meadow"].boss.x, WILD[zone as "meadow"].boss.z + 5);
};
const solo = (p: any) => {
  done(p);
  p.pets = [{ id: 1, s: "budling", z: 2, x: 0 }];
  p.active = [];
};

describe("rules: bosses", () => {
  it("are shared, but every door needs a real share of the damage", () => {
    const t = setup(solo);
    const [b, weak, lazy] = ["b", "c", "d"].map((id) => t.add(id));
    for (const s of [t.s, b, weak, lazy]) fight(s);
    const boss = t.world.bosses.meadow;
    for (const s of [t.s, b, weak]) t.world.hurtBoss(s, boss, 1, t.at());
    assert.strictEqual(boss.max, BOSSES.meadow.hp * (1 + 2 * BOSS_RULES.perFighter), "tougher for every fighter");
    t.world.hurtBoss(weak, boss, boss.max * 0.09, t.at());
    t.world.hurtBoss(b, boss, boss.max * 0.11, t.at());
    t.world.hurtBoss(t.s, boss, boss.max, t.at());
    assert.ok(t.s.p.zones.includes("canyon") && b.p.zones.includes("canyon"));
    assert.ok(!weak.p.zones.includes("canyon") && !lazy.p.zones.includes("canyon"));
    assert.deepStrictEqual([t.last("bossWin", "b").real, t.last("bossWin", "b").unlocked, t.last("bossWin", "c").real], [true, "canyon", false]);
    assert.strictEqual(weak.p.coins, BOSSES.meadow.coins, "Coins for everyone who helped");
    assert.strictEqual(lazy.p.coins, 0);
    assert.ok(t.last("card", "b") && !t.last("card", "c"), "a card for a real share only");
    t.step(BOSSES.meadow.respawn + 1);
    assert.deepStrictEqual([t.world.bosses.meadow.hp, t.world.bosses.meadow.state], [BOSSES.meadow.hp, "idle"], "and it comes back at its own size");
    assert.ok(t.s.p.zones.includes("canyon"), "the door stays open");
  });
  it("give the first catch always, also with a full army or when the player walks off", () => {
    const t = setup(done);
    fight(t.s);
    t.world.hurtBoss(t.s, t.world.bosses.meadow, 1e18, t.at());
    t.world.handle("a", "summon", { i: BOSS_CARD });
    const id = bossSpecies("meadow");
    assert.deepStrictEqual(t.s.p.pets.at(-1).s, id);
    assert.strictEqual(t.last("summoned").active, false, "two slots are taken: Storage");
    const b = t.add("b", done);
    fight(b);
    t.step(BOSSES.meadow.respawn + 1);
    t.world.hurtBoss(b, t.world.bosses.meadow, 1e18, t.at());
    t.world.leave("b"); // the connection is gone at the kill
    assert.ok(b.p.pets.some((x: any) => x.s === id), "kept");
    assert.ok(b.p.zones.includes("canyon"));
  });
  it("can be joined in the middle and shrink again when a fighter leaves", () => {
    const t = setup(solo);
    const b = t.add("b");
    fight(t.s);
    fight(b);
    const boss = t.world.bosses.meadow;
    t.world.hurtBoss(t.s, boss, boss.max / 2, t.at());
    t.world.hurtBoss(b, boss, 1, t.at());
    assert.ok(boss.max > BOSSES.meadow.hp);
    stand(b, 0, 40);
    for (let i = 0; i < 32; i++) {
      t.step(1);
      t.s.down = false;
      t.s.hp = PLAYER.hp;
      t.world.hurtBoss(t.s, t.world.bosses.meadow, 1, t.at());
    }
    assert.strictEqual(Math.round(t.world.bosses.meadow.max), BOSSES.meadow.hp);
  });
  it("warn before they strike, and only hit who stayed in the warning", () => {
    const t = setup(done);
    fight(t.s);
    const boss = t.world.bosses.meadow;
    t.world.hurtBoss(t.s, boss, 10, t.at());
    while (!boss.landing.length) t.step(0.1);
    const warned = t.at();
    assert.ok(boss.landing[0].at - warned >= 900);
    stand(t.s, 0, WILD.meadow.boss.z + 23);
    while (boss.landing.length) t.step(0.1);
    assert.strictEqual(t.s.hp, PLAYER.hp);
    stand(t.s, boss.x, boss.z + 4);
    for (let i = 0; i < 200 && t.s.hp === PLAYER.hp; i++) {
      t.world.hurtBoss(t.s, boss, 1, t.at());
      t.step(0.1);
    }
    assert.ok(t.s.hp < PLAYER.hp);
  });
  it("have three attacks or more, one of their own, and always leave a safe place", () => {
    for (const z of ZONES as any[]) {
      const list = (BOSSES as any)[z.id].attacks;
      assert.ok(list.length >= 3 && list.filter((a: any) => a.unique).length === 1, z.id);
      const home = (WILD as any)[z.id].boss;
      for (const a of list) for (let i = 0; i < (a.gap ? a.count : 1); i++) {
        const target = { x: home.x + 3, z: home.z + 4 };
        const shapes = (SHAPES as any)[a.kind](a, { x: home.x, z: home.z, yaw: 0.6, zone: z.id }, i, [target], target, () => 0.3, 0.3);
        let safe = 0;
        for (let x = -home.r; x <= home.r; x += 1) for (let q = -home.r; q <= home.r; q += 1) if (Math.hypot(x, q) < home.r && !inShape({ shapes }, home.x + x, home.z + q)) safe++;
        assert.ok(safe > 40, `${z.id} ${a.kind} leaves ${safe} m2`);
      }
    }
    const own = ZONES.map((z: any) => (BOSSES as any)[z.id].attacks.find((a: any) => a.unique).kind);
    assert.strictEqual(new Set(own).size, 10);
  });
  it("grow stronger below half health, and recover from a fight that takes too long", () => {
    const t = setup(done);
    fight(t.s);
    const boss = t.world.bosses.meadow;
    t.world.hurtBoss(t.s, boss, boss.max * 0.51, t.at());
    assert.strictEqual(boss.strong, true);
    const hold = (secs: number) => {
      for (let i = 0; i < secs; i++) {
        t.step(1);
        t.s.down = false;
        t.s.hp = PLAYER.hp;
        t.world.hurtBoss(t.s, boss, 1, t.at());
      }
    };
    hold(BOSS_RULES.freshFor - 5);
    const hp = boss.hp;
    hold(20);
    assert.ok(boss.hp > hp && t.sent.some((m: any) => m[1] === "bossRests"));
  });
  it("feel little of a player far below the recommended Power", () => {
    const t = setup(done);
    fight(t.s);
    t.world.handle("a", "punch", { i: "boss" });
    assert.ok(t.last("punched").dmg < 0.01);
    t.s.p.power = BOSSES.meadow.power;
    t.step(1);
    t.world.handle("a", "punch", { i: "boss" });
    assert.ok(t.last("punched").dmg > 100);
  });
  it("cannot be beaten by pets alone from a safe distance, nor strike late at who comes back", () => {
    const t = setup((p) => {
      done(p);
      p.pets = [{ id: 1, s: "bloomboar", z: 4, x: 1e6 }];
      p.active = [1];
      p.power = BOSSES.meadow.power;
    });
    fight(t.s);
    t.world.handle("a", "punch", { i: "boss" });
    const boss = t.world.bosses.meadow;
    while (!boss.landing.length) t.step(0.1);
    stand(t.s, 0, 40);
    t.step(3);
    const hp = boss.hp;
    t.step(8);
    assert.strictEqual(boss.hp, hp);
    assert.deepStrictEqual([boss.landing.length, boss.steps.length], [0, 0]);
    const health = t.s.hp;
    stand(t.s, boss.x, boss.z + 4);
    t.step(0.2);
    assert.ok(t.s.hp >= health);
  });
  it("break off their attack when they turn furious", () => {
    const t = setup(done);
    fight(t.s);
    const boss = t.world.bosses.meadow;
    t.world.hurtBoss(t.s, boss, 1, t.at());
    while (!boss.landing.length) t.step(0.1);
    t.world.hurtBoss(t.s, boss, boss.max * 0.6, t.at());
    assert.strictEqual(boss.landing.length + boss.steps.length, 0);
  });
  it("never lose a card: a second win brings the first along, a full storage pays its price", () => {
    const t = setup(done);
    fight(t.s);
    t.world.hurtBoss(t.s, t.world.bosses.meadow, 1e18, t.at());
    t.world.giveCard(t.s, t.world.bosses.meadow, bossSpecies("meadow"), t.at());
    assert.strictEqual(t.s.p.pets.filter((x: any) => x.s === "grovewarden").length, 1);
    t.s.p.pets = Array.from({ length: ARMY.storageMax }, (_, i) => ({ id: i + 1, s: "budling", z: 0, x: 0 }));
    const coins = t.s.p.coins;
    t.world.takeCard(t.s);
    assert.ok(t.s.p.coins > coins && t.s.p.pets.length === ARMY.storageMax);
  });
  it("heal when everyone has left", () => {
    const t = setup(done);
    fight(t.s);
    t.world.hurtBoss(t.s, t.world.bosses.meadow, 100, t.at());
    stand(t.s, 0, 40);
    t.step(BOSS_RULES.resetAfter + 2);
    assert.deepStrictEqual([t.world.bosses.meadow.state, t.world.bosses.meadow.hp], ["idle", BOSSES.meadow.hp]);
  });
  it("cannot hurt anyone during their entrance", () => {
    const t = setup(done);
    fight(t.s);
    t.world.handle("a", "met", {});
    t.world.hurtPlayer(t.s, 50, t.at());
    assert.deepStrictEqual([t.s.hp, t.s.p.met], [PLAYER.hp, ["meadow"]]);
  });
  it("pay stars once", () => {
    const t = setup(done);
    fight(t.s);
    t.world.hurtBoss(t.s, t.world.bosses.meadow, 1e18, t.at());
    assert.strictEqual(t.s.p.stars.meadow, 7);
    assert.ok(t.last("bossWin").bonus > 0);
    t.step(BOSSES.meadow.respawn + 1);
    fight(t.s);
    t.world.hurtBoss(t.s, t.world.bosses.meadow, 1e18, t.at());
    assert.strictEqual(t.last("bossWin").bonus, 0);
  });
});

describe("rules: doors", () => {
  it("are personal and checked here", () => {
    const t = setup(done);
    const b = t.add("b", done);
    for (const s of [t.s, b]) {
      fight(s);
      stand(s, WILD.meadow.door.x, WILD.meadow.door.z);
    }
    t.s.p.zones.push("canyon");
    for (const id of ["a", "b"]) t.world.handle(id, "travel", { to: "canyon", by: "door" });
    assert.deepStrictEqual([t.s.zone, b.zone], ["canyon", "meadow"]);
    assert.strictEqual(t.last("no", "b").why, "locked");
    stand(t.s, WILD.canyon.back.x, WILD.canyon.back.z);
    t.world.handle("a", "travel", { to: "meadow", by: "back" });
    assert.deepStrictEqual([t.s.zone, t.s.z], ["meadow", WILD.meadow.fromDoor.z]);
  });
  it("refuse faked trips: too far, another door, a world further on", () => {
    const t = setup(done);
    fight(t.s);
    t.s.p.zones.push("canyon", "peaks");
    stand(t.s, 0, 40);
    for (const m of [{ to: "canyon", by: "door" }, { to: "peaks", by: "door" }, { to: "peaks" }, { to: "canyon", by: "back" }, { to: "canyon", by: "magic" }]) t.world.handle("a", "travel", m);
    stand(t.s, WILD.meadow.door.x, WILD.meadow.door.z);
    t.world.handle("a", "travel", { to: "peaks", by: "door" });
    assert.strictEqual(t.s.zone, "meadow");
  });
  it("keep the same wild creatures when a player goes away and comes back", () => {
    const t = setup(done);
    fight(t.s);
    t.world.place(t.s, "hub");
    t.world.place(t.s, "meadow");
    const seen = [...t.s.wild.values()].map((w: any) => w.n + w.s);
    t.world.place(t.s, "hub");
    t.world.place(t.s, "meadow");
    assert.deepStrictEqual([...t.s.wild.values()].map((w: any) => w.n + w.s), seen);
  });
});

describe("rules: away", () => {
  const back = (secs: number, change: (p: any) => void = () => null) => {
    const t = setup();
    const p = R.newProfile() as any;
    done(p);
    p.pets.push({ id: 3, s: "sparkfang", z: 2, x: 0 });
    p.lastSeen = t.at() - secs * 1000;
    change(p);
    const s = t.world.join("b", "B", p);
    return { t, p, s, got: t.last("welcome", "b").offline };
  };
  it("pays full, then less, then nothing more: 1, 10, 24 and 100 hours", () => {
    const h = (n: number) => back(n * 3600).got;
    assert.strictEqual(back(30).got, null);
    const one = h(1).coins;
    const ten = h(10).coins;
    const day = h(24).coins;
    assert.ok(Math.abs(ten / one - 10) < 0.1);
    assert.ok(Math.abs(day / one - (10 + 14 * OFFLINE.slowRate)) < 0.1);
    assert.strictEqual(h(100).coins, day);
    assert.ok(h(1).power > 0, "pets train too");
  });
  it("never wins a boss, catches a creature or opens a door", () => {
    const { p } = back(100 * 3600);
    assert.deepStrictEqual([p.pets.length, p.zones, p.wins], [3, ["meadow"], {}]);
  });
  it("gives nothing for a clock set back or for joining again and again", () => {
    assert.strictEqual(back(-5 * 3600).got, null);
    const { t, p } = back(3600);
    const coins = p.coins;
    for (let i = 0; i < 20; i++) {
      t.world.leave("b");
      t.world.join("b", "B", p);
    }
    assert.strictEqual(p.coins, coins);
    assert.ok(p.rested <= 3600 * RESTED.perAway + 1);
  });
  it("charges the rested bonus, which runs out", () => {
    const { t, p } = back(10 * 3600);
    assert.ok(p.rested > 600 && p.rested <= RESTED.max);
    const r = R.income(p, true, t.at());
    p.rested = 0;
    assert.ok(Math.abs(r / R.income(p, true, t.at()) - 1 - RESTED.bonus) < 0.01);
  });
});

describe("rules: quests, gifts and treasure", () => {
  it("run a chain of 8 to 12 per world and pay each quest once", () => {
    for (const z of ZONES as any[]) {
      const list = (QUESTS as any)[z.id];
      assert.ok(list.length >= 8 && list.length <= 12, z.id);
      for (const q of list) assert.ok(R.questText(q, z.id).length > 5 && !R.questText(q, z.id).includes("undefined"), JSON.stringify(q));
    }
    const t = setup(done);
    fight(t.s);
    t.world.summoned(t.s, { s: "sparkfang", z: 1 });
    assert.strictEqual(t.s.p.quests.meadow?.n ?? 0, 0);
    for (let i = 0; i < 2; i++) t.world.summoned(t.s, { s: "budling", z: 1 });
    assert.strictEqual(t.s.p.quests.meadow.n, 1);
    const coins = t.s.p.coins;
    assert.ok(coins > 0);
    t.world.summoned(t.s, { s: "budling", z: 1 });
    assert.strictEqual(t.s.p.coins, coins);
  });
  it("finish at once what was already done", () => {
    const t = setup((p) => {
      done(p);
      p.places = ["canyon:0"];
      p.zones = ["meadow", "canyon"];
    });
    assert.strictEqual(t.s.p.quests.canyon.n, 1);
  });
  it("find landmarks and open chests only when really there", () => {
    const t = setup(done);
    fight(t.s);
    t.world.handle("a", "openChest", {});
    assert.strictEqual(t.last("no").why, "gone");
    t.s.chestAt = t.at();
    t.step(1.1);
    const c = t.last("chest");
    stand(t.s, c.x + 30, c.z);
    t.world.handle("a", "openChest", {});
    assert.ok(!t.last("chestOpened"));
    stand(t.s, c.x, c.z);
    t.world.handle("a", "openChest", {});
    t.world.handle("a", "openChest", {});
    assert.strictEqual(t.sent.filter((m: any) => m[1] === "chestOpened").length, 1);
    const p = WILD.meadow.places[0];
    stand(t.s, p.x, p.z);
    t.step(3);
    assert.deepStrictEqual(t.s.p.places, ["meadow:0"]);
    assert.strictEqual(t.sent.filter((m: any) => m[1] === "place").length, 1);
  });
  it("turn daily quests over once a day, with one reroll", () => {
    const t = setup(done);
    const first = t.s.p.daily;
    assert.strictEqual(first.list.length, DAILY.count);
    assert.strictEqual(new Set(first.list.map((d: any) => d.q)).size, DAILY.count);
    const was = first.list[0].q;
    for (let i = 0; i < 3; i++) t.world.handle("a", "reroll", { i: 0 });
    assert.notStrictEqual(t.s.p.daily.list[0].q, was);
    assert.strictEqual(t.s.p.daily.rerolls, 0);
    for (const i of [-1, 9, "x", null]) t.world.handle("a", "reroll", { i });
    t.step(20);
    assert.strictEqual(t.s.p.daily.day, first.day);
    t.skip(86400);
    t.step(11);
    assert.strictEqual(t.s.p.daily.day, first.day + 1);
    assert.strictEqual(t.s.p.daily.rerolls, DAILY.rerolls);
  });
  it("give one gift a day; a missed day pauses the track", () => {
    const t = setup(done);
    for (let i = 0; i < 3; i++) t.world.handle("a", "gift", {});
    assert.strictEqual(t.s.p.gift.n, 1);
    t.skip(5 * 86400);
    t.world.handle("a", "gift", {});
    assert.strictEqual(t.s.p.gift.n, 2);
    assert.ok(t.last("gifted").power > 0 && GIFTS.length === 7);
  });
  it("pay the hunting bounty again and again", () => {
    const t = setup(done);
    fight(t.s);
    for (let i = 0; i < BOUNTY.count * 2; i++) t.world.note(t.s, "beat");
    assert.strictEqual(t.sent.filter((m: any) => m[1] === "questDone" && m[2].bounty).length, 2);
  });
});

describe("rules: pets and luck", () => {
  it("let pets learn by working and fighting", () => {
    const t = setup(done);
    const pet = t.s.p.pets[0];
    const was = R.petPower(pet);
    t.step(120);
    assert.ok(R.petLevel(pet) > 1 && R.petPower(pet) > was);
    assert.ok(t.last("level").n > 1);
  });
  it("bring a rare creature after long bad luck", () => {
    const t = setup(done);
    fight(t.s);
    t.s.p.pity.meadow = { 4: 0, 6: 0, 7: 1e6 };
    const w = t.world.spawn(t.s, 13);
    assert.strictEqual(w.s, speciesOf("meadow")[7]);
    assert.strictEqual(t.s.p.pity.meadow[7], 0);
  });
});

describe("rules: health of the own pets", () => {
  // Two pets of the given kinds in the Meadow, next to a creature that cannot be beaten.
  const war = (a: any, b: any = { s: "budling", z: 2 }) => {
    const t = setup((p: any) => {
      done(p);
      p.pets = [{ id: 1, x: 0, ...a }, ...(b ? [{ id: 2, x: 0, ...b }] : [])];
      p.active = p.pets.map((x: any) => x.id);
    });
    stand(t.s, padOf("meadow").x, padOf("meadow").z);
    t.world.handle("a", "travel", { to: "meadow" });
    const w = t.s.wild.get(0);
    w.hp = w.max = 1e9;
    stand(t.s, w.x, w.zz + 1);
    const hit = (i = 0, dmg = 1e6) => t.world.hurtPet(t.s, t.s.p.pets[i], dmg, t.at(), 0);
    // The game reports its place all the time; without that the rescue timer stands still.
    const play = (secs: number) => {
      for (let i = 0; i < secs * 10; i++) {
        t.world.handle("a", "pose", {});
        t.step(0.1);
      }
    };
    return { ...t, w, hit, play };
  };
  const rare = (wanted: string) => speciesOf("meadow").find((id: string) => SPECIES[id].rarity === wanted);
  const far = (t: any) => stand(t.s, t.s.x, t.s.z + 9);

  it("stops the pets soon after their player's last punch", () => {
    const t = war({ s: "budling", z: 2 });
    t.world.handle("a", "punch", { i: 0 });
    t.step(PET.stay + 0.2);
    const n = t.sent.filter((m: any) => m[1] === "petHit").length;
    assert.ok(n > 0);
    t.step(10);
    assert.strictEqual(t.sent.filter((m: any) => m[1] === "petHit").length, n);
  });
  it("loses a common pet that nobody saves, but not what the Index knows", () => {
    const t = war({ s: "budling", z: 2 });
    t.s.p.index.budling = 1;
    t.hit();
    assert.strictEqual(t.last("petHp").fall, PET.rescue);
    far(t);
    t.play(PET.rescue - 1);
    assert.strictEqual(t.s.p.pets.length, 2, "still time");
    t.play(1.5);
    assert.deepStrictEqual([t.s.p.pets.map((x: any) => x.id), t.s.p.active, t.s.p.index.budling], [[2], [2], 1]);
    assert.strictEqual(t.last("petLost").id, 1);
  });
  it("saves a fallen pet whose player stands beside it, without a break", () => {
    const t = war({ s: "budling", z: 2 });
    t.hit();
    const { x, z } = t.last("petHp");
    stand(t.s, x, z);
    t.play(PET.save - 0.5);
    stand(t.s, x + 9, z);
    t.play(0.3);
    stand(t.s, x, z);
    t.play(PET.save - 0.5);
    assert.strictEqual(t.last("petSaved"), undefined);
    t.play(0.8);
    assert.strictEqual(t.last("petSaved").id, 1);
    t.hit();
    assert.strictEqual(t.world.resting(t.s, t.s.p.pets[0]), false, "safe for a moment");
    t.play(PET.rescue + 5);
    assert.strictEqual(t.s.p.pets.length, 2);
  });
  it("only lets rare, golden, boss and last pets faint", () => {
    const kinds: any[] = [{ s: rare("legendary"), z: 0 }, { s: "budling", z: 0, g: 1 }, { s: bossSpecies("meadow"), z: 0 }];
    for (const kind of [...kinds, null]) {
      const t = kind ? war(kind) : war({ s: "budling", z: 0 }, null);
      t.hit();
      assert.ok(t.last("petHp").rest > 0 && t.last("petHp").fall === 0, JSON.stringify(kind));
      t.play(PET.rest + 2);
      assert.strictEqual(t.s.p.pets.length, kind ? 2 : 1);
      assert.strictEqual(t.world.resting(t.s, t.s.p.pets[0]), false, "rested");
    }
    const both = war({ s: "budling", z: 0 });
    both.hit(0);
    both.hit(1);
    far(both);
    both.play(PET.rescue + 1);
    assert.strictEqual(both.s.p.pets.length, 1, "never the whole army");
  });
  it("loses nothing while its player is cut off or knocked out", () => {
    const cut = war({ s: "budling", z: 2 });
    cut.hit();
    far(cut);
    cut.step(60);
    assert.deepStrictEqual([cut.s.p.pets.length, cut.last("petLost")], [2, undefined]);
    const ko = war({ s: "budling", z: 2 });
    ko.hit();
    ko.world.hurtPlayer(ko.s, 1000, ko.at());
    ko.play(PET.rescue + 5);
    assert.strictEqual(ko.s.p.pets.length, 2);
  });
  it("lets nobody dodge a loss by travelling, selling or putting the pet away", () => {
    const t = war({ s: "budling", z: 2 });
    t.hit();
    for (const [type, m] of [["travel", { to: "hub" }], ["sell", { id: 1 }], ["unequip", { id: 1 }], ["equipBest", {}]] as const) {
      t.world.handle("a", type, m);
      assert.deepStrictEqual(t.last("no"), { type, why: "fallen" });
    }
  });
  it("wakes a resting pet for Coins, and rests faster at home", () => {
    const t = war({ s: rare("legendary"), z: 2 });
    t.hit();
    t.s.p.coins = 0;
    t.world.handle("a", "wake", { id: 1 });
    assert.strictEqual(t.last("no").why, "coins");
    const cost = R.wakePrice(t.s.p, PET.rest);
    t.s.p.coins = cost;
    t.world.handle("a", "wake", { id: 1 });
    assert.deepStrictEqual([t.s.p.coins, t.s.hurt.size], [0, 0]);
    t.world.handle("a", "wake", { id: 1 });
    t.hit();
    t.world.place(t.s, "hub");
    t.play(PET.rest / PET.homeRest + 2);
    assert.strictEqual(t.s.hurt.size, 0);
  });
  it("never lets a pet fall before the tutorial is over", () => {
    const t = war({ s: "budling", z: 2 });
    t.s.p.tut = 3;
    t.hit();
    assert.strictEqual(t.world.resting(t.s, t.s.p.pets[0]), false);
  });
});

describe("rules: saved profiles", () => {
  it("repair anything that was stored", () => {
    const p: any = R.loadProfile({
      coins: -5, power: Infinity, slots: 99, drum: 50, plot: "x", up: { speed: 1e9, punch: null }, pets: [{ id: 1, s: "budling", z: 2 }, { id: 1, s: "budling", z: 2 }, { id: 2, s: "nope", z: 0 }, null, { id: 3, s: "solwyrm", z: 9 }],
      v: 2, active: [1, 1, 3, 77], index: { budling: 1, x: 1 }, zones: ["canyon", "moon"], tut: 2, boosts: { power2: 5, hack: 1 }, wins: { meadow: 2, x: 1 },
    });
    assert.deepStrictEqual([p.coins, p.power, p.slots, p.drum, p.plot, p.up.speed, p.up.punch], [0, 0, ARMY.startSlots + ARMY.slotCosts.length, DRUMS.length - 1, 0, 10, 0]);
    assert.deepStrictEqual(p.pets.map((x: any) => x.id), [1]);
    assert.deepStrictEqual([p.active, p.index, p.zones, p.tut, p.boosts, p.wins], [[1], { budling: 1 }, ["meadow", "canyon"], 1, { power2: 5 }, { meadow: 2 }]);
    for (const bad of [null, 5, "x", []] as any[]) assert.strictEqual((R.loadProfile(bad) as any).tut, 1);
  });
  it("move from the two-world game without losing anything", () => {
    const old = {
      v: 1, coins: 5e6, power: 9e5, slots: 4, drum: 3, plot: 2, up: { speed: 3, punch: 2, crit: 1, income: 5 }, rewards: 1,
      pets: [{ id: 1, s: "shroomp", z: 3 }, { id: 2, s: "bloomboar", z: 2 }, { id: 9, s: "emberkit", z: 4 }], active: [1, 9], nextPet: 10,
      index: { "shroomp:3": 2, "shroomp:1": 1, "bloomboar:2": 2, "emberkit:4": 1, "budling:0": 2, "budling:2": 2 }, zones: ["meadow", "canyon"], wins: { meadow: 3, canyon: 1 }, tut: 7,
    };
    const p: any = R.loadProfile(old);
    assert.deepStrictEqual(p.pets.map((x: any) => [x.id, x.s, x.z]), [[1, "mantis", 3], [2, "bloomboar", 2], [9, "emberkit", 4]]);
    assert.deepStrictEqual([p.active, p.power, p.slots, p.up.income], [[1, 9], 9e5, 4, 5]);
    assert.strictEqual(p.coins, 5e6 + 12000, "a reached Index reward that was not taken is paid once");
    assert.ok(DRUMS[p.drum].power >= 2000 && PLOTS[p.plot].pen >= 12);
    assert.deepStrictEqual([p.index.mantis, p.index.bloomboar, p.sizes.mantis, p.sizes.budling], [1, 2, (1 << 3) | (1 << 1), 5]);
    assert.deepStrictEqual(p.zones, ["meadow", "canyon", "peaks"], "a boss beaten before opens the world built since");
    assert.deepStrictEqual(R.loadProfile(JSON.parse(JSON.stringify(p))), p, "and only once");
  });
  it("stay exact for the largest numbers of the game", () => {
    for (const d of DRUMS as any[]) assert.ok(Number.isSafeInteger(d.cost) && Number.isSafeInteger(d.teaches), d.name);
    assert.ok(R.fmt(4.7e15).length <= 6);
  });
  it("come back unchanged", () => {
    const p: any = R.newProfile();
    done(p);
    p.coins = 123.5;
    p.index = { budling: 1 };
    p.sizes = { budling: 5 };
    assert.deepStrictEqual(R.loadProfile(JSON.parse(JSON.stringify(p))), p);
  });
  it("shorten numbers", () => assert.deepStrictEqual([0, 5400, 99999, 150000, 12.5e6, 3.4e6, 1.2e9, 5.6e12].map(R.fmt), ["0", "5,400", "99,999", "150K", "12.5M", "3.4M", "1.2B", "5.6T"]));
});
