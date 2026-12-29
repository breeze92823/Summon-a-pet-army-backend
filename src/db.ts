import { randomUUID } from "node:crypto";
import { MongoClient, type Collection } from "mongodb";

// Player saves. Bloxity hosting injects MONGODB_URI per game + channel. Without it (local
// development) saves live in this process's memory: they survive a page reload, not a restart.
//
// Every save belongs to ONE live session: loading stamps the document with a new lease, and a save
// only goes through while that lease is still there. Two tabs, two rooms or two pods can therefore
// never overwrite each other's progress; the older one is told it lost the lease.

export interface PlayerDoc {
  _id: string; // "legion_<Bloxity user id>" or "guest_<uuid>"
  v: number; // profile version (shared/balance.js SAVE_VERSION)
  name?: string;
  profile?: Record<string, unknown>; // shared/rules.js loadProfile() reads it
  income?: number; // for the boards
  power?: number;
  discovered?: number;
  lease?: string;
  carriedTo?: string; // a guest save that was copied into this account, never usable again
  createdAt?: Date;
  updatedAt?: Date;
}
export type Stat = "income" | "power" | "discovered";
export interface SaveData {
  v: number;
  name: string;
  profile: Record<string, unknown>;
  income: number;
  power: number;
  discovered: number;
}

export interface Store {
  // Takes the lease and returns the stored document (null = a new player). Throws when it cannot read.
  open(id: string): Promise<{ doc: PlayerDoc | null; lease: string }>;
  // False when another session has taken the lease since. Throws when it cannot write.
  save(id: string, lease: string, data: SaveData): Promise<boolean>;
  // Claims a guest save for an account, once. Returns it, or null when it is gone, empty or used.
  claimGuest(guestId: string, accountId: string): Promise<PlayerDoc | null>;
  top(stat: Stat, limit: number): Promise<{ name: string; value: number }[]>;
}

class MongoStore implements Store {
  constructor(private players: Collection<PlayerDoc>) {}
  async open(id: string) {
    const lease = randomUUID();
    const doc = await this.players.findOneAndUpdate({ _id: id }, { $set: { lease } }, { returnDocument: "before" });
    return { doc, lease };
  }
  async save(id: string, lease: string, data: SaveData) {
    const now = new Date();
    const r = await this.players.updateOne({ _id: id, lease }, { $set: { ...data, updatedAt: now } });
    if (r.matchedCount) return true;
    // A new player has no document yet. The insert fails when someone else created it meanwhile.
    try {
      const made = await this.players.updateOne({ _id: id, lease: { $exists: false } }, { $setOnInsert: { ...data, lease, createdAt: now, updatedAt: now } }, { upsert: true });
      return made.upsertedCount === 1;
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return false;
      throw err;
    }
  }
  async claimGuest(guestId: string, accountId: string) {
    return this.players.findOneAndUpdate({ _id: guestId, carriedTo: { $exists: false }, profile: { $exists: true } }, { $set: { carriedTo: accountId } }, { returnDocument: "before" });
  }
  async top(stat: Stat, limit: number) {
    const docs = await this.players.find({ [stat]: { $gt: 0 }, carriedTo: { $exists: false } }, { projection: { name: 1, [stat]: 1 } }).sort({ [stat]: -1 }).limit(limit).toArray();
    return docs.map((d) => ({ name: d.name || "Player", value: Number(d[stat]) || 0 }));
  }
}

export class MemoryStore implements Store {
  docs = new Map<string, PlayerDoc>();
  // New players' leases, until their first save creates the document.
  private pending = new Map<string, string>();
  async open(id: string) {
    const lease = randomUUID();
    const doc = this.docs.get(id);
    const before = doc ? structuredClone(doc) : null;
    if (doc) doc.lease = lease;
    else this.pending.set(id, lease);
    return { doc: before, lease };
  }
  async save(id: string, lease: string, data: SaveData) {
    const doc = this.docs.get(id);
    if ((doc ? doc.lease : this.pending.get(id)) !== lease) return false;
    this.pending.delete(id);
    this.docs.set(id, { ...(doc ?? { _id: id, createdAt: new Date() }), ...structuredClone(data), lease, updatedAt: new Date() });
    return true;
  }
  async claimGuest(guestId: string, accountId: string) {
    const doc = this.docs.get(guestId);
    if (!doc || doc.carriedTo || !doc.profile) return null;
    const before = structuredClone(doc);
    doc.carriedTo = accountId;
    return before;
  }
  async top(stat: Stat, limit: number) {
    return [...this.docs.values()].filter((d) => (d[stat] ?? 0) > 0 && !d.carriedTo).sort((a, b) => b[stat]! - a[stat]!).slice(0, limit).map((d) => ({ name: d.name || "Player", value: d[stat]! }));
  }
}

// With a database configured but not reachable, every read fails and players are asked to wait: a
// fresh profile must never be played (and later stored) over progress we could not read.
class BrokenStore implements Store {
  private no(): never {
    throw new Error("database unreachable");
  }
  open = async () => this.no();
  save = async () => this.no();
  claimGuest = async () => this.no();
  top = async (): Promise<{ name: string; value: number }[]> => [];
}

let store: Store = new MemoryStore();
export const getStore = () => store;
export function setStore(next: Store) {
  store = next;
}

export async function connectDb(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn("[db] MONGODB_URI not set: progress lives in memory until this process stops");
    return;
  }
  store = new BrokenStore();
  const attempt = async () => {
    try {
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
      await client.connect();
      // No dbName: the injected URI already points at this game + channel's database.
      const players = client.db().collection<PlayerDoc>("players");
      store = new MongoStore(players);
      console.log("[db] connected");
      for (const stat of ["income", "power", "discovered"]) players.createIndex({ [stat]: -1 }).catch((err) => console.warn("[db] index failed", err));
    } catch (err) {
      console.error("[db] connect failed, trying again in 5 s:", (err as Error).message);
      setTimeout(attempt, 5000).unref();
    }
  };
  await attempt();
}
