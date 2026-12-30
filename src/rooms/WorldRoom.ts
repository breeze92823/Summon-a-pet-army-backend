import { Room, ServerError, CloseCode, type Client, type AuthContext } from "colyseus";
import { VIDEO, SAVE_VERSION } from "../shared/balance.js";
import * as R from "../shared/rules.js";
import { GameWorld } from "../shared/world.js";
import { BOARD_EVERY_MS, BOARD_SIZE, LOOK_MAX_LEN, MAX_MESSAGES_PER_SECOND, PATCH_MS, READY_SECONDS, RECONNECT_SECONDS, ROOM_MAX_CLIENTS, SAVE_EVERY_MS, TICK_MS } from "../constants.js";
import { getStore, type SaveData } from "../db.js";
import { Unavailable, identify, knobValues, onKnobs, report, verifyVideo, videoItem, type Identity } from "../platform.js";
import { PlayerState, WorldState } from "./schema/WorldState.js";

interface Seat {
  who: Identity;
  client: Client;
  profile: any;
  lease: string;
  ready: boolean;
  busy: boolean; // a video token is being checked
  savedAt: number;
}

// Which session of this process holds an account, so a second one can take over at once.
const live = new Map<string, { room: WorldRoom; sessionId: string }>();
// Saves on their way per account: a new session waits for them before it reads.
const saving = new Map<string, Promise<unknown>>();

let board: { at: number; rows: { name: string; value: number }[] } = { at: 0, rows: [] };
async function topIncome() {
  if (Date.now() - board.at > BOARD_EVERY_MS - 1000) {
    board.at = Date.now();
    try {
      board.rows = await getStore().top("income", BOARD_SIZE);
    } catch {
      // Keep the last list.
    }
  }
  return board.rows;
}

const petText = (list: any[]) => list.map((p) => `${p.id}:${p.s}:${p.z}${p.g ? ":1" : ""}`).join(",");

/**
 * One hub with six camps. The room runs the same rules as the browser (shared/world.js) and is the
 * only place where Coins, Power, pets and unlocks change; clients send requests. This class adds
 * identity, saving, the public roster and Bloxity's rewards around those rules.
 */
export class WorldRoom extends Room<{ state: WorldState }> {
  state = new WorldState();
  maxClients = ROOM_MAX_CLIENTS;
  maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND;
  patchRate = PATCH_MS;

  world = new GameWorld((id: string | null, type: string, data: unknown, zone?: string) => this.deliver(id, type, data, zone));
  private seats = new Map<string, Seat>();
  private stopKnobs = () => {};
  private closing = false;

  static async onAuth(_token: string, options: any, _context: AuthContext) {
    try {
      return await identify(options ?? {});
    } catch (err) {
      if (err instanceof Unavailable) {
        console.warn("[room]", err.message);
        throw new ServerError(503, "accounts-unavailable");
      }
      throw err;
    }
  }

  messages = {
    // Everything the rules understand (punch, summon, travel, drum, buy ...).
    "*": (client: Client, type: string | number, msg: unknown) => {
      const seat = this.seats.get(client.sessionId);
      if (seat?.ready && typeof type === "string") this.world.handle(client.sessionId, type, msg);
    },
    // The client has its handlers in place (also after a reconnection): send it its world.
    ready: (client: Client) => {
      const seat = this.seats.get(client.sessionId);
      if (!seat) return;
      if (seat.who.guestToken) this.tell(client.sessionId, "guest", { token: seat.who.guestToken });
      if (seat.ready) return this.world.welcomeBack(client.sessionId);
      seat.ready = true;
      const s = this.world.join(client.sessionId, seat.who.name, seat.profile);
      if (!s) return client.leave(CloseCode.WITH_ERROR);
      this.mirror(client.sessionId);
      void topIncome().then((rows) => this.tell(client.sessionId, "board", { rows }));
    },
    // The day, the drum's rhythm and boosts run on the server's clock.
    ping: (client: Client, msg: any) => {
      if (Number.isFinite(msg?.t)) this.tell(client.sessionId, "pong", { t: msg.t, now: Date.now() });
    },
    look: (client: Client, msg: any) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof msg?.look === "string" && msg.look.length <= LOOK_MAX_LEN) p.look = msg.look;
    },
    emote: (client: Client, msg: any) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof msg?.id !== "string" || msg.id.length > 64) return;
      p.emote = msg.id;
      p.emoteAt = Date.now();
    },
    // A watched revive video. The token must be for a revive and for this very account.
    revive: async (client: Client, msg: any) => {
      const seat = this.seats.get(client.sessionId);
      if (!seat?.ready || seat.busy) return;
      seat.busy = true;
      const ok = await verifyVideo(msg?.rewardToken, "revive", seat.who.account);
      seat.busy = false;
      if (ok) this.world.revive(client.sessionId);
      else this.tell(client.sessionId, "no", { type: "revive", why: "videoNo" });
    },
    videoItem: async (client: Client, msg: any) => {
      const seat = this.seats.get(client.sessionId);
      const item = videoItem(msg?.id);
      if (!seat?.ready || seat.busy || !item) return;
      seat.busy = true;
      const ok = await verifyVideo(msg.rewardToken, `item-${item.id}`, seat.who.account);
      seat.busy = false;
      if (!ok) return this.tell(client.sessionId, "no", { type: "videoItem", why: "videoNo" });
      this.world.countVideo(client.sessionId, VIDEO.items.find((i: any) => i.id === item.id), item.videos);
      await this.save(client.sessionId, true);
    },
  };

  onCreate() {
    this.world.setKnobs(knobValues);
    this.stopKnobs = onKnobs((v) => this.world.setKnobs(v));
    this.clock.setInterval(() => {
      this.world.tick();
      for (const id of this.world.players.keys()) this.mirror(id);
    }, TICK_MS);
    this.clock.setInterval(() => {
      for (const id of this.seats.keys()) void this.save(id);
    }, 1000);
    this.clock.setInterval(() => {
      void topIncome().then((rows) => {
        for (const id of this.seats.keys()) this.tell(id, "board", { rows });
      });
    }, BOARD_EVERY_MS);
  }

  async onJoin(client: Client, _options: unknown, who: Identity) {
    // The account may still be playing somewhere here (another tab, a dying connection).
    const other = live.get(who.id);
    if (other) await other.room.replace(other.sessionId);
    await saving.get(who.id);
    const store = getStore();
    let doc, lease;
    try {
      ({ doc, lease } = await store.open(who.id));
      if (doc?.carriedTo) {
        // This guest's progress moved into an account; the browser starts a fresh guest next time.
        doc = null;
      }
      if (!R.hasProgress(doc?.profile)) {
        for (const guest of who.carry) {
          await saving.get(guest);
          const old = await store.claimGuest(guest, who.id);
          if (R.hasProgress(old?.profile)) {
            doc = old;
            break;
          }
        }
      }
    } catch (err) {
      console.error("[room] could not read a save", (err as Error).message);
      throw new ServerError(503, "saves-unavailable");
    }
    const seat: Seat = { who, client, profile: R.loadProfile(doc?.profile), lease, ready: false, busy: false, savedAt: Date.now() };
    this.seats.set(client.sessionId, seat);
    live.set(who.id, { room: this, sessionId: client.sessionId });
    const p = new PlayerState();
    p.name = who.name;
    p.uid = who.account;
    this.state.players.set(client.sessionId, p);
    this.clock.setTimeout(() => {
      if (this.seats.get(client.sessionId) === seat && !seat.ready) client.leave(CloseCode.WITH_ERROR);
    }, READY_SECONDS * 1000);
  }

  // The connection broke: the camp, the pets and the place stay for a while.
  async onDrop(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!this.seats.has(client.sessionId) || this.closing) return;
    if (p) p.online = false;
    await this.save(client.sessionId, true);
    await this.allowReconnection(client, RECONNECT_SECONDS);
  }
  onReconnect(client: Client) {
    const seat = this.seats.get(client.sessionId);
    const p = this.state.players.get(client.sessionId);
    if (seat) seat.client = client;
    if (p) p.online = true;
  }
  async onLeave(client: Client) {
    await this.dismiss(client.sessionId);
  }
  // A new version is being rolled out: store everything, then ask everyone to move.
  async onBeforeShutdown() {
    this.closing = true;
    this.lock();
    await Promise.all([...this.seats.keys()].map((id) => this.save(id, true)));
    this.broadcast("moving", {});
    this.clock.setTimeout(() => this.disconnect(), 1500);
  }
  onDispose() {
    this.stopKnobs();
  }

  private async dismiss(sessionId: string) {
    const seat = this.seats.get(sessionId);
    if (!seat) return;
    this.world.leave(sessionId);
    this.state.players.delete(sessionId);
    this.seats.delete(sessionId);
    if (live.get(seat.who.id)?.sessionId === sessionId) live.delete(seat.who.id);
    await this.write(seat);
  }
  async replace(sessionId: string) {
    const client = this.seats.get(sessionId)?.client;
    await this.dismiss(sessionId);
    try {
      client?.send("replaced", {});
      client?.leave(CloseCode.CONSENTED);
    } catch {
      // Already gone.
    }
  }

  // --- Saving ---
  private async save(sessionId: string, now = false) {
    const seat = this.seats.get(sessionId);
    const s: any = this.world.players.get(sessionId);
    if (!seat || !s || !s.unsaved || (!now && Date.now() - seat.savedAt < SAVE_EVERY_MS)) return;
    s.unsaved = false;
    seat.savedAt = Date.now();
    if (!(await this.write(seat))) s.unsaved = true;
  }
  // Writes of one account run strictly one after the other.
  private write(seat: Seat): Promise<boolean> {
    const p = seat.profile;
    if (!seat.ready) return Promise.resolve(true); // never played: nothing to store
    const data: SaveData = structuredClone({ v: SAVE_VERSION, name: seat.who.name, profile: p, income: Math.floor(R.fullIncome(p)), power: Math.floor(p.power), discovered: R.foundCount(p) });
    report({ id: seat.who.id, income: data.income, power: data.power, discovered: data.discovered, pets: p.pets.length, bosses: Object.values(p.wins as Record<string, number>).reduce((a, b) => a + b, 0) });
    const job = (saving.get(seat.who.id) ?? Promise.resolve())
      .then(() => getStore().save(seat.who.id, seat.lease, data))
      .then((ok) => {
        // Another server took this account over; its copy is the newer one now.
        if (!ok && this.seats.get(seat.client.sessionId) === seat) void this.replace(seat.client.sessionId);
        return true;
      })
      .catch((err) => {
        console.warn("[room] save failed, will try again", (err as Error).message);
        return false;
      });
    saving.set(seat.who.id, job);
    void job.finally(() => saving.get(seat.who.id) === job && saving.delete(seat.who.id));
    return job;
  }

  // --- Sending ---
  private tell(sessionId: string, type: string, data: unknown) {
    const seat = this.seats.get(sessionId);
    if (!seat || this.state.players.get(sessionId)?.online === false) return;
    try {
      seat.client.send(type, data);
    } catch {
      // Gone meanwhile.
    }
  }
  private deliver(id: string | null, type: string, data: unknown, zone?: string) {
    if (id !== null) return this.tell(id, type, data);
    for (const s of this.world.players.values() as Iterable<any>) if (s.zone === zone) this.tell(s.id, type, data);
  }
  // Copies what others may see. Unchanged values cost nothing on the wire.
  private mirror(sessionId: string) {
    const s: any = this.world.players.get(sessionId);
    const p = this.state.players.get(sessionId);
    if (!s || !p) return;
    p.zone = s.zone;
    p.x = Math.fround(s.x);
    p.y = Math.fround(s.y);
    p.z = Math.fround(s.z);
    p.yaw = Math.fround(s.yaw);
    p.speed = Math.fround(s.speed);
    p.down = s.down;
    p.punches = s.swings;
    p.beats = s.beats;
    p.plot = s.plot;
    p.plotLv = s.p.plot;
    p.drumLv = s.p.drum;
    // Rebuilt only when the owner's army changed.
    if (s.petsSeen !== s.p.pets || s.activeSeen !== s.p.active || s.petCount !== s.p.pets.length + s.p.active.length * 1000 || s.faintSeen !== s.fainted || s.plotSeen !== s.p.plot) {
      s.petsSeen = s.p.pets;
      s.activeSeen = s.p.active;
      s.petCount = s.p.pets.length + s.p.active.length * 1000;
      s.plotSeen = s.p.plot;
      s.faintSeen = s.fainted; // resting pets are out of sight for the others
      p.pets = petText(R.activePets(s.p).filter((pet: any) => !this.world.resting(s, pet)));
      p.pen = petText(R.pennedPets(s.p));
    }
  }
}
