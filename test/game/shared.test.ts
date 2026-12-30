import assert from "node:assert";
import { existsSync, readFileSync, readdirSync } from "node:fs";

import * as B from "../../src/shared/balance.js";
import { PLOT_COUNT, PLOT_SPOTS, PADS, BUILDINGS, HUB, WILD } from "../../src/shared/layout.js";
import { ROOM_MAX_CLIENTS } from "../../src/constants.js";

describe("shared rules", () => {
  it("are the same files as the client's (npm run sync:shared)", function () {
    const client = new URL("../../../Summon-a-pet-army/src/shared/", import.meta.url);
    if (!existsSync(client)) return this.skip(); // the server repo checked out alone (CI)
    const read = (dir: URL, f: string) => readFileSync(new URL(f, dir), "utf8").replace(/\r\n/g, "\n");
    for (const f of readdirSync(client)) assert.strictEqual(read(new URL("../../src/shared/", import.meta.url), f), read(client, f), `${f} differs`);
  });
  it("give every player of a full room a camp", () => assert.strictEqual(ROOM_MAX_CLIENTS, PLOT_COUNT));
  it("keep camps, buildings and pads apart", () => {
    const things = [...PLOT_SPOTS.map((p: any) => ({ ...p, r: 14 })), ...Object.values(BUILDINGS as any).map((b: any) => ({ ...b, r: b.r * 0.72 })), { x: 0, z: 0, r: HUB.plaza }] as any[];
    things.forEach((a, i) => things.slice(0, i).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= a.r + b.r - 3, JSON.stringify([a, b]))));
    PADS.forEach((a: any, i: number) => PADS.slice(0, i).forEach((b: any) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > HUB.padRadius * 2)));
  });
  it("describe complete species, sizes and zones", () => {
    for (const [id, s] of Object.entries(B.SPECIES) as any) {
      assert.ok(B.RARITIES[s.rarity as "common"], id);
      assert.ok((WILD as any)[s.zone], id);
      assert.strictEqual(s.bands.length, 3);
    }
    for (const z of B.ZONES as any[]) {
      const eight = B.speciesOf(z.id).map((id) => (B.SPECIES as any)[id]);
      assert.strictEqual(eight.length, 8, z.id);
      assert.deepStrictEqual(eight.map((s) => s.boss), [false, false, false, false, false, true, false, false], z.id);
      assert.ok((B.BOSSES as any)[z.id].power > 0 && (WILD as any)[z.id].places.length >= 2, z.id);
    }
    for (const zone of Object.keys(WILD)) for (const band of [0, 1, 2]) assert.ok(Object.values(B.SPECIES).some((s: any) => s.zone === zone && s.bands[band] > 0));
  });
  it("sell nothing for Gems or Robux", () => {
    assert.ok(!/gems|robux|premium/i.test(JSON.stringify([B.SHOP, B.UPGRADES, B.DRUMS, B.PLOTS, B.ARMY])));
    for (const s of Object.values(B.SHOP)) assert.ok(s.cost > 0);
  });
  it("declare event knobs whose defaults are in range", () => {
    for (const k of B.KNOBS as any[]) {
      if (k.kind === "choice") assert.ok(k.choices.includes(k.default));
      else assert.ok((k.default ?? 1) >= k.min && (k.default ?? 1) <= k.max);
    }
  });
});
