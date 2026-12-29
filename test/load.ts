// A load check, not a unit test: a server on port 2570 with five rich players who run, drum, fight
// and travel all the time. Join it with a sixth client (GAME_SERVER=http://localhost:2570 vite).
// npx tsx test/load.ts [seconds]
import { listen } from "@colyseus/tools";
import { Client } from "@colyseus/sdk";

import app from "../src/app.config.js";
import { MemoryStore, setStore } from "../src/db.js";
import { guestTokenFor } from "../src/platform.js";
import { SPECIES_IDS } from "../src/shared/balance.js";
import { PLOT, padOf, plotToWorld } from "../src/shared/layout.js";

const SECONDS = Number(process.argv[2]) || 60;
const store = new MemoryStore();
setStore(store);
await listen(app, 2570);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let bytes = 0;

for (let n = 0; n < 5; n++) {
  const id = `guest_load${n}`;
  const pets = Array.from({ length: 33 }, (_, i) => ({ id: i + 1, s: SPECIES_IDS[(i + n) % SPECIES_IDS.length], z: (i * 7 + n) % 5 }));
  store.docs.set(id, { _id: id, v: 1, profile: { tut: 7, coins: 1e9, power: 5e5, slots: 8, plot: n % 5, drum: n % 6, pets, active: [1, 2, 3, 4, 5, 6, 7, 8], nextPet: 40, zones: ["meadow", "canyon"] } } as any);
  void (async () => {
    const room: any = await new Client("ws://localhost:2570").joinOrCreate("world", { guestToken: guestTokenFor(id), name: `Player ${n + 1}` });
    let plot = 0;
    let at = { zone: "hub", x: 0, z: 0 };
    room.onMessage("*", (type: string, d: any) => {
      if (type === "welcome") ({ plot, at } = d);
      if (type === "arrived" || type === "correct") at = d;
    });
    room.connection.transport.ws?.addEventListener?.("message", (e: any) => (bytes += e.data.byteLength ?? 0));
    room.send("ready");
    await sleep(500);
    let a = n;
    for (let i = 0; ; i++) {
      const drum = plotToWorld(plot, PLOT.drum.x, PLOT.drum.z + 2.4);
      const meadow = n >= 3 && i % 600 > 300;
      const goal = meadow ? { x: Math.sin((a += 0.02)) * 14, z: 20 + Math.cos(a) * 14 } : n % 2 ? drum : { x: Math.sin((a += 0.012)) * 40, z: Math.cos(a) * 40 };
      if (meadow && at.zone === "hub") {
        const p = padOf("meadow");
        if (Math.hypot(p.x - at.x, p.z - at.z) < 5) room.send("travel", { to: "meadow" });
        else Object.assign(goal, { x: p.x, z: p.z });
      } else if (!meadow && at.zone !== "hub") room.send("travel", { to: "hub" });
      const d = Math.hypot(goal.x - at.x, goal.z - at.z);
      const step = Math.min(d, 0.9);
      if (d > 0.1) {
        at.x += ((goal.x - at.x) / d) * step;
        at.z += ((goal.z - at.z) / d) * step;
      }
      room.send("pose", { x: at.x, y: 0, z: at.z, yaw: Math.atan2(goal.x - at.x, goal.z - at.z), speed: step * 10, zone: at.zone });
      if (i % 2 === 0) room.send(at.zone === "hub" ? "drum" : "punch", at.zone === "hub" ? { t: Date.now() } : { i: i % 14 });
      await sleep(100);
    }
  })();
}

const cpu0 = process.cpuUsage();
const t0 = performance.now();
await sleep(SECONDS * 1000);
const cpu = process.cpuUsage(cpu0);
const secs = (performance.now() - t0) / 1000;
console.log(JSON.stringify({ cpuPercent: +(((cpu.user + cpu.system) / 1e6 / secs) * 100).toFixed(1), rssMB: Math.round(process.memoryUsage().rss / 1048576), kbPerSecondPerClient: +(bytes / 1024 / secs / 5).toFixed(1) }));
process.exit(0);
