import { schema, t, type SchemaType } from "@colyseus/schema";

// What everyone in the room sees of a player. Only the server writes it, from its own rules
// (shared/world.js); private things (Coins, storage, tutorial) go to their owner as messages.
export const PlayerState = schema(
  {
    name: t.string().default(""),
    uid: t.string().default(""), // Bloxity account id, for chat bubbles; "" = our own guest
    zone: t.string().default(""),
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
    yaw: t.float32().default(0),
    speed: t.float32().default(0),
    down: t.boolean().default(false),
    online: t.boolean().default(true), // false while a dropped connection may still come back
    punches: t.uint32().default(0), // counters: every step is one swing or one beat
    beats: t.uint32().default(0),
    pets: t.string().default(""), // following: "id:species:size,..."
    plot: t.int8().default(-1),
    plotLv: t.uint8().default(0),
    drumLv: t.uint8().default(0),
    pen: t.string().default(""), // living in the pen: "id:species:size,..."
    look: t.string().default(""), // Bloxity look JSON, "" = default
    emote: t.string().default(""), // emote id, with the time it began
    emoteAt: t.float64().default(0),
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const WorldState = schema({ players: t.map(PlayerState) }, "WorldState");
export type WorldState = SchemaType<typeof WorldState>;
