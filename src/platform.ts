import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { KNOBS, VIDEO } from "./shared/balance.js";
import { GAME_SLUG, REPORT_EVERY_MS } from "./constants.js";

// Everything the server says to Bloxity. The environment is told through BLOXITY_* variables;
// production is the documented fallback for the API host only. Reporting needs the credentials
// hosting injects, so all of it is silent on a developer's machine.
const env = {
  apiUrl: (process.env.BLOXITY_API_URL || "https://api.bloxity.io").replace(/\/$/, ""),
  gameId: process.env.BLOXITY_GAME_ID || "",
  slug: process.env.BLOXITY_GAME_SLUG || GAME_SLUG,
  token: process.env.BLOXITY_REPORT_TOKEN || "",
};
const hosted = () => !!env.token && !!env.gameId;

type Json = Record<string, any>;
async function call(method: string, path: string, body?: unknown, bearer = env.token): Promise<{ status: number; data: Json }> {
  const res = await fetch(`${env.apiUrl}${path}`, {
    method,
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...(bearer && { authorization: `Bearer ${bearer}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  return { status: res.status, data: ((await res.json().catch(() => ({}))) ?? {}) as Json };
}
// Test seam: replaces the network.
let request = call;
export function setRequestForTest(fn: typeof call | null) {
  request = fn ?? call;
}

// --- Who is this? -------------------------------------------------------------------------------
export interface Identity {
  id: string; // save key: "legion_<id>" or "guest_<uuid>"
  account: string; // Bloxity id, "" for our own guests
  name: string;
  outfitKey: string;
  guestToken?: string; // a new or known guest's proof, kept by the browser
  carry: string[]; // guest saves this player may bring along
}
export class Unavailable extends Error {}

const cleanName = (raw: unknown, max = 24) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");

// Guests get an id made HERE, signed so that a browser can only ever bring back its own.
const secret = process.env.JWT_SECRET || (process.env.NODE_ENV === "production" ? randomBytes(32).toString("hex") : "local-development");
const sign = (id: string) => createHmac("sha256", secret).update(id).digest("base64url");
export const guestTokenFor = (id: string) => `${id}.${sign(id)}`;
export function readGuestToken(token: unknown): string | null {
  if (typeof token !== "string" || token.length > 200) return null;
  const [id, sig] = token.split(".");
  if (!id?.startsWith("guest_") || !sig) return null;
  const want = Buffer.from(sign(id));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

// Trusts only Bloxity's own answer about the token. A refused token means a guest; when Bloxity
// cannot be asked, joining waits, because playing on as a guest would hide the real progress.
export async function identify(options: { token?: unknown; guestToken?: unknown; name?: unknown }): Promise<Identity> {
  const guest = readGuestToken(options.guestToken);
  if (typeof options.token === "string" && options.token && options.token.length < 5000) {
    let r;
    try {
      r = await request("POST", "/v1/auth/game-token/verify", { gameSlug: env.slug }, options.token);
    } catch (err) {
      throw new Unavailable(`token check failed: ${(err as Error).message}`);
    }
    if (r.status >= 500) throw new Unavailable(`token check answered ${r.status}`);
    const user = r.data?.valid ? r.data.user : null;
    if (user && typeof user._id === "string" && /^[\w-]{1,64}$/.test(user._id)) {
      const carried = Array.isArray(r.data.carriedFrom) ? r.data.carriedFrom.filter((x: unknown) => typeof x === "string").slice(0, 5) : [];
      return {
        id: `legion_${user._id}`, account: user._id, name: cleanName(user.displayName || user.username) || "Player",
        outfitKey: typeof user.outfitKey === "string" ? user.outfitKey.slice(0, 1000) : "",
        carry: [...carried.map((g: string) => `legion_${g}`), ...(guest ? [guest] : [])],
      };
    }
  }
  const id = guest ?? `guest_${randomUUID()}`;
  return { id, account: "", name: cleanName(options.name) || "Guest", outfitKey: "", guestToken: guestTokenFor(id), carry: [] };
}

// --- Rewarded videos: every token is checked, once, for this game --------------------------------------
export async function verifyVideo(rewardToken: unknown, placement: string, account: string): Promise<boolean> {
  if (typeof rewardToken !== "string" || !rewardToken || rewardToken.length > 2000) return false;
  try {
    const { data } = await request("POST", "/v1/ads/reward/verify", { gameSlug: env.slug, rewardToken }, "");
    return data?.valid === true && data.placement === placement && (!account || data.userId === account);
  } catch (err) {
    console.warn("[platform] reward check failed", (err as Error).message);
    return false;
  }
}

// --- Events and video items ---------------------------------------------------------------------------------
export interface VideoItem {
  id: string;
  videos: number;
  enabled?: boolean;
}
let videoItems: VideoItem[] = [];
export const videoItem = (id: unknown) => videoItems.find((i) => i.id === id && i.enabled !== false);
export function setVideoItemsForTest(items: VideoItem[]) {
  videoItems = items;
}

export let knobValues: Json = {};
let knobVersion = "";
const knobListeners = new Set<(v: Json) => void>();
export function onKnobs(fn: (v: Json) => void) {
  knobListeners.add(fn);
  return () => knobListeners.delete(fn);
}
// Values are clamped to what we declared, whatever arrives.
export function readKnobs(raw: Json): Json {
  const out: Json = {};
  for (const k of KNOBS as Json[]) {
    const v = raw?.[k.key];
    if (k.kind === "choice") {
      if (k.choices.includes(v)) out[k.key] = v;
    } else if (typeof v === "number" && Number.isFinite(v)) out[k.key] = Math.min(k.max, Math.max(k.min, v));
  }
  return out;
}

const timers: NodeJS.Timeout[] = [];
// Repeats a declaration every 30 s until it is accepted; a refused credential stops it.
function declare(path: string, body: Json, done: (d: Json) => void) {
  const go = async () => {
    try {
      const r = await request("POST", path, body);
      if (r.status === 401 || r.status === 403) return console.warn(`[platform] ${path} refused (${r.status})`);
      if (r.status < 300) {
        console.log(`[platform] ${path}`, JSON.stringify({ active: r.data.active?.length, rejected: r.data.rejected }));
        return done(r.data);
      }
      throw new Error(`answered ${r.status}`);
    } catch (err) {
      console.warn(`[platform] ${path}: ${(err as Error).message}, again in 30 s`);
      timers.push(setTimeout(go, 30_000).unref());
    }
  };
  void go();
}

// --- Leaderboards and profile stats: from what the server itself holds -----------------------------------------
export interface Standing {
  id: string;
  income: number;
  power: number;
  discovered: number;
  pets: number;
  bosses: number;
}
const BOARDS = [
  { id: "income", label: "Highest Income", order: "desc", mode: "best", format: "compact", reset: "weekly" },
  { id: "power", label: "Total Power", order: "desc", mode: "best", format: "compact", reset: "weekly" },
  { id: "discovered", label: "Creatures Discovered", order: "desc", mode: "best", format: "number", reset: "none" },
];
const STATS = [
  { key: "power", label: "Power", type: "currency", sortOrder: 1 },
  { key: "income", label: "Coins per second", type: "currency", sortOrder: 2 },
  { key: "discovered", label: "Creatures Discovered", type: "number", sortOrder: 3 },
  { key: "pets", label: "Pets", type: "number", sortOrder: 4 },
  { key: "bosses", label: "Bosses Beaten", type: "number", sortOrder: 5 },
];
const LIMIT: Record<string, number> = { number: 1e9, currency: 1e12 };
const waiting = new Map<string, Standing>();
// Only Bloxity accounts are reported; guests have no place on the boards.
export function report(s: Standing) {
  if (hosted() && s.id.startsWith("legion_")) waiting.set(s.id, s);
}
export function buildReports(list: Standing[]) {
  const ok = (v: number) => Number.isFinite(v) && v >= 0;
  const scores = list.flatMap((s) => BOARDS.filter((b) => ok((s as Json)[b.id]) && (s as Json)[b.id] > 0).map((b) => ({ board: b.id, userId: s.id, score: Math.floor((s as Json)[b.id]) })));
  const players = list.map((s) => ({ userId: s.id, values: Object.fromEntries(STATS.filter((d) => ok((s as Json)[d.key]) && (s as Json)[d.key] <= LIMIT[d.type]).map((d) => [d.key, Math.floor((s as Json)[d.key])])) }));
  return { scores, players };
}
export async function flushReports(): Promise<void> {
  if (!waiting.size || !hosted()) return;
  const { scores, players } = buildReports([...waiting.values()]);
  waiting.clear();
  const send = async (path: string, body: Json) => {
    try {
      const r = await request("POST", path, body);
      console.log(`[platform] ${path}`, r.status, JSON.stringify({ accepted: r.data.accepted, dropped: r.data.dropped }));
    } catch (err) {
      console.warn(`[platform] ${path} failed: ${(err as Error).message}`);
    }
  };
  const jobs: Promise<void>[] = [];
  for (let i = 0; i < scores.length; i += 200) jobs.push(send(`/v1/leaderboards/hosted/${env.gameId}/report`, { boards: BOARDS, scores: scores.slice(i, i + 200) }));
  for (let i = 0; i < players.length; i += 200) jobs.push(send(`/v1/games/${env.gameId}/stats`, { definitions: STATS, players: players.slice(i, i + 200) }));
  await Promise.all(jobs);
}

export function startPlatform() {
  if (!hosted()) return;
  const slug = { gameSlug: env.slug };
  declare(`/v1/game-events/hosted/${env.gameId}/declare`, { ...slug, knobs: KNOBS }, () => {
    const poll = async () => {
      let wait = 60;
      try {
        const { status, data } = await request("GET", `/v1/game-events/hosted/${env.gameId}/active?gameSlug=${encodeURIComponent(env.slug)}`);
        if (status < 300) {
          wait = Math.max(15, Number(data.pollSeconds) || 60);
          if (data.version !== knobVersion) {
            knobVersion = data.version;
            knobValues = readKnobs(data.knobs);
            for (const fn of knobListeners) fn(knobValues);
          }
        }
      } catch {
        // Keep the last values.
      }
      timers.push(setTimeout(poll, wait * 1000).unref());
    };
    void poll();
  });
  // The revive video is on. Items wait for the owner's approval (shared/balance.js VIDEO).
  const items = VIDEO.approved ? VIDEO.items.map(({ gives, ...i }: Json) => i) : [];
  declare(`/v1/video-rewards/hosted/${env.gameId}/declare`, { ...slug, revive: true, items }, (d) => {
    const take = (config: Json) => Array.isArray(config?.items) && (videoItems = config.items);
    take(d.config);
    timers.push(setInterval(async () => {
      try {
        const { status, data } = await request("GET", `/v1/video-rewards/${encodeURIComponent(env.slug)}`, undefined, "");
        if (status < 300) take(data.config);
      } catch {
        // Keep the last answer.
      }
    }, 60_000).unref());
  });
  timers.push(setInterval(() => void flushReports(), REPORT_EVERY_MS).unref());
}
