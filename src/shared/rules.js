// Pure rules on a player's saved profile: what things cost, earn and do. No clock, no network.
import { ARMY, COMBAT, DAY, DRUMS, INDEX_REWARDS, PLAYER, PLOTS, RARITY_ORDER, SAVE_VERSION, SHOP, SIZES, SPECIES, SPECIES_IDS, TUTORIAL, UPGRADES, ZONES } from './balance.js'

export function newProfile() {
  return {
    v: SAVE_VERSION,
    coins: 0,
    power: 0,
    pets: [], // { id, s: species id, z: size index }
    active: [], // ids of the pets that follow, in slot order
    nextPet: 1,
    slots: ARMY.startSlots,
    drum: 0,
    plot: 0,
    up: { speed: 0, punch: 0, crit: 0, income: 0 },
    index: {}, // "species:size" -> 1 new, 2 looked at
    rewards: 0, // INDEX_REWARDS claimed
    zones: ['meadow'],
    wins: {}, // boss zone -> times beaten
    tut: 1,
    tutPower: 0,
    boosts: {}, // shop id -> epoch ms it ends
    video: {}, // video item id -> videos watched
    savedRevive: 0,
    lastSeen: 0,
    playtime: 0,
  }
}

const num = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def)
const int = (v, min, max, def) => Math.floor(num(v, min, max, def))

// Turns whatever was stored into a valid profile of the current version. Later versions add their
// migration steps here, keyed on raw.v.
export function loadProfile(raw) {
  const p = newProfile()
  if (!raw || typeof raw !== 'object') return p
  p.coins = num(raw.coins, 0, 1e33, 0)
  p.power = num(raw.power, 0, 1e33, 0)
  p.slots = int(raw.slots, ARMY.startSlots, ARMY.startSlots + ARMY.slotCosts.length, ARMY.startSlots)
  p.drum = int(raw.drum, 0, DRUMS.length - 1, 0)
  p.plot = int(raw.plot, 0, PLOTS.length - 1, 0)
  for (const k of Object.keys(p.up)) p.up[k] = int(raw.up?.[k], 0, UPGRADES[k].max, 0)
  const seen = new Set()
  for (const pet of Array.isArray(raw.pets) ? raw.pets : []) {
    if (p.pets.length >= ARMY.storageMax || !pet || !SPECIES[pet.s] || !SIZES[pet.z] || !Number.isInteger(pet.id) || seen.has(pet.id)) continue
    seen.add(pet.id)
    p.pets.push({ id: pet.id, s: pet.s, z: pet.z })
  }
  p.active = [...new Set(Array.isArray(raw.active) ? raw.active : [])].filter((id) => seen.has(id)).slice(0, p.slots)
  p.nextPet = Math.max(int(raw.nextPet, 1, 1e9, 1), 1 + Math.max(0, ...seen))
  for (const [k, v] of Object.entries(raw.index ?? {})) {
    const [s, z] = k.split(':')
    if (SPECIES[s] && SIZES[z]) p.index[k] = v === 2 ? 2 : 1
  }
  p.rewards = int(raw.rewards, 0, INDEX_REWARDS.length, 0)
  p.zones = [...new Set(['meadow', ...(Array.isArray(raw.zones) ? raw.zones : [])])].filter((id) => ZONES.some((z) => z.id === id))
  for (const id of Object.keys(raw.wins ?? {})) if (ZONES.some((z) => z.id === id)) p.wins[id] = int(raw.wins[id], 0, 1e9, 0)
  p.tut = int(raw.tut, 1, TUTORIAL.done, 1)
  if (p.tut === 2) p.tut = 1 // the defeated creature did not survive the reload
  p.tutPower = num(raw.tutPower, 0, 1e9, 0)
  for (const k of Object.keys(SHOP)) if (raw.boosts?.[k]) p.boosts[k] = num(raw.boosts[k], 0, 1e14, 0)
  for (const [k, v] of Object.entries(raw.video ?? {})) if (/^[a-z0-9-]{1,32}$/.test(k)) p.video[k] = int(v, 0, 1000, 0)
  p.savedRevive = int(raw.savedRevive, 0, 5, 0)
  p.lastSeen = num(raw.lastSeen, 0, 1e14, 0)
  p.playtime = num(raw.playtime, 0, 1e10, 0)
  return p
}

// Anything worth keeping (used before copying a guest's save into an account).
export const hasProgress = (p) => !!p && (p.pets?.length > 0 || p.power > 0 || p.coins > 0)

// --- Pets -----------------------------------------------------------------------
export const petPower = (pet) => Math.round(SPECIES[pet.s].power * SIZES[pet.z].stat)
export const petIncome = (pet) => Math.round(SPECIES[pet.s].income * SIZES[pet.z].stat)
export const petPrice = (pet) => petIncome(pet) * ARMY.sellSeconds
export const petRarity = (pet) => SPECIES[pet.s].rarity
export const petById = (p, id) => p.pets.find((x) => x.id === id)
export const activePets = (p) => p.active.map((id) => petById(p, id)).filter(Boolean)
export const storedPets = (p) => p.pets.filter((x) => !p.active.includes(x.id)).sort((a, b) => petPower(b) - petPower(a) || a.id - b.id)
export const armyPower = (p) => activePets(p).reduce((sum, x) => sum + petPower(x), 0)
// Stored pets that live in the pen: the best earners, up to the pen's size.
export const pennedPets = (p) => storedPets(p).sort((a, b) => petIncome(b) - petIncome(a) || a.id - b.id).slice(0, PLOTS[p.plot].pen)
export const slotCost = (p) => ARMY.slotCosts[p.slots - ARMY.startSlots] ?? null

// --- Boosts, upgrades ----------------------------------------------------------------
export const boosted = (p, id, now) => (p.boosts[id] ?? 0) > now
export const upgradeCost = (p, id) => (p.up[id] >= UPGRADES[id].max ? null : Math.round((UPGRADES[id].cost * UPGRADES[id].grow ** p.up[id]) / 100) * 100)
export const moveSpeed = (p) => PLAYER.speed * (1 + UPGRADES.speed.step * p.up.speed)
export const punchEvery = (p) => COMBAT.punchEvery / (1 + UPGRADES.punch.step * p.up.punch)
export const critChance = (p) => COMBAT.crit + UPGRADES.crit.step * p.up.crit

// --- Income (Coins per second, before event knobs) --------------------------------------
export function income(p, home, now) {
  let sum = 0
  for (const x of pennedPets(p)) sum += petIncome(x)
  if (home) for (const x of activePets(p)) sum += petIncome(x)
  return sum * (1 + UPGRADES.income.step * p.up.income) * (boosted(p, 'coins2', now) ? 2 : 1)
}
// The rate shown on the Top Income board: everything at home, without timed boosts.
export const fullIncome = (p) => income({ ...p, boosts: {} }, true, 0)
export const shopPrice = (p, id) => {
  const raw = Math.max(SHOP[id].cost, fullIncome(p) * SHOP[id].seconds)
  const step = 10 ** Math.max(2, Math.floor(Math.log10(raw)) - 2)
  return Math.ceil(raw / step) * step
}

// --- Damage -----------------------------------------------------------------------
export const punchDamage = (p, now) => COMBAT.base * (1 + p.power / COMBAT.powerUnit) ** COMBAT.powerCurve * (boosted(p, 'strong', now) ? 1.5 : 1)
export const petDamage = (pet) => Math.max(1, petPower(pet) * COMBAT.petDamage)
export const wildHp = (species, size) => Math.round(SPECIES[species].hp * SIZES[size].hp)
export const wildRadius = (size) => 1.08 * SIZES[size].scale
// The same dice for client and server, so a critical hit shows at once: n is the punch counter.
export function critRoll(seed, n) {
  let t = (seed + n * 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), 1 | t)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const drumPower = (p, now) => DRUMS[p.drum].power * (boosted(p, 'power2', now) ? 2 : 1)

// --- Spawning -----------------------------------------------------------------------
function pick(entries, roll) {
  let total = 0
  for (const [, w] of entries) total += w
  let r = roll * total
  for (const [id, w] of entries) if ((r -= w) < 0) return id
  return entries[0][0]
}
export function rollWild(zone, band, rand, rareMult = 1) {
  const species = pick(
    SPECIES_IDS.filter((id) => SPECIES[id].zone === zone).map((id) => [id, SPECIES[id].bands[band] * (RARITY_ORDER.indexOf(SPECIES[id].rarity) >= 2 ? rareMult : 1)]),
    rand(),
  )
  return { s: species, z: pick(SIZES.map((s, i) => [i, s.weight]), rand()) }
}

// --- Clock: the same day and night for everyone, from the time alone -----------------------
export function dayPhase(now) {
  const t = (now / 1000) % (DAY.day + DAY.night)
  const night = t >= DAY.day
  return { night, left: night ? DAY.day + DAY.night - t : DAY.day - t }
}

// --- Index -----------------------------------------------------------------------
export const foundCount = (p) => Object.keys(p.index).length
export const newCount = (p) => Object.values(p.index).filter((v) => v === 1).length

// --- Bloxity events: every earned reward goes through this one function ----------------------
export function reward(p, field, base, knobs) {
  const add = Math.max(base, base * (knobs?.[`${field}Multiplier`] ?? 1))
  p[field] += add
  return add
}

// --- Numbers ---------------------------------------------------------------------
const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No']
export function fmt(n) {
  n = Math.floor(n)
  if (n < 100000) return n.toLocaleString('en-US')
  const u = Math.min(UNITS.length - 1, Math.floor(Math.log10(n) / 3 + 1e-9))
  const v = n / 1000 ** u
  const s = v >= 100 ? Math.floor(v).toString() : (Math.floor(v * 10) / 10).toString()
  return s + UNITS[u]
}
