// Pure rules on a player's saved profile: what things cost, earn and do. No clock, no network.
import { ARMY, BOSSES, BOSS_RULES, BOUNTY, CAPS, COMBAT, DAILY, DAY, DRUM, DRUMS, GIFTS, GIFT_MIN, GOLDEN, LEVELS, OFFLINE, PET, PLAYER, PLOTS, QUESTS, QUEST_REWARD, RARE_SLOT, RARITY_ORDER, RENAMED, RESTED, SAVE_VERSION, SHOP, SIZES, SOUL_WEIGHTS, SPECIES, STARS, TUTORIAL, UPGRADES, WORLD_REWARD, ZONES, bossSpecies, speciesOf, zoneById } from './balance.js'
import { WILD } from './layout.js'

export function newProfile() {
  return {
    v: SAVE_VERSION,
    coins: 0,
    power: 0,
    pets: [], // { id, s: species id, z: size index, x: experience, g: 1 = golden }
    active: [], // ids of the pets that follow, in slot order
    nextPet: 1,
    slots: ARMY.startSlots,
    drum: 0,
    plot: 0,
    up: Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, 0])),
    index: {}, // species -> 1 new, 2 looked at
    sizes: {}, // species -> bits of the sizes found, bit 5 = a golden one
    worlds: [], // zones whose completion reward was taken
    souls: 0,
    zones: ['meadow'], // open worlds: their pads and the doors to them
    portals: ['meadow'], // pads whose unlock effect was shown
    met: [], // bosses whose entrance was shown
    wins: {}, // boss zone -> times beaten
    stars: {}, // boss zone -> bits of STARS.list
    quests: {}, // zone -> { n: quests done, c: progress of the current one }
    places: [], // "zone:index" landmarks found
    pity: {}, // zone -> { place in the world: creatures beaten since }
    daily: { day: 0, list: [], rerolls: 0 }, // list: { q: index in DAILY.list, c: progress, done }
    bounty: 0, // creatures beaten for the current bounty
    gift: { day: 0, n: 0 }, // last day taken, gifts taken so far
    spirit: DRUM.spirit,
    rested: 0, // s of rested bonus left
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
const list = (v) => (Array.isArray(v) ? v : [])
const isZone = (id) => ZONES.some((z) => z.id === id)

// Version 1 -> 2: ten worlds. Nobody loses anything: Coins, Power, pets, slots, open worlds and
// upgrade levels stay; a drum or camp becomes the first new one that is at least as good; an Index
// entry per size becomes one per creature with its sizes; rewards already paid are not paid again.
const V1 = { drums: [50, 160, 550, 2000, 8000, 35000], pens: [4, 8, 12, 18, 25], rewards: [[3, 2500], [6, 12000], [10, 50000], [16, 250000], [24, 1500000], [34, 12000000], [45, 80000000]] }
function migrate(raw) {
  if (raw.v >= 2) return raw
  const p = { ...raw, v: 2 }
  const drum = V1.drums[int(raw.drum, 0, 5, 0)]
  p.drum = DRUMS.findIndex((d) => d.power >= drum)
  const pen = V1.pens[int(raw.plot, 0, 4, 0)]
  p.plot = PLOTS.findIndex((d) => d.pen >= pen)
  p.index = {}
  p.sizes = {}
  for (const [k, seen] of Object.entries(raw.index ?? {})) {
    const [s, z] = k.split(':')
    const id = RENAMED[s] ?? s
    if (!SPECIES[id] || !SIZES[z]) continue
    p.index[id] = p.index[id] === 1 || seen === 1 ? 1 : 2
    p.sizes[id] = (p.sizes[id] ?? 0) | (1 << z)
  }
  p.met = p.portals = list(raw.zones)
  // Index rewards that were reached but not taken yet are paid now, the others were paid before.
  const found = Object.keys(raw.index ?? {}).length
  V1.rewards.forEach(([need, coins], i) => found >= need && i >= int(raw.rewards, 0, 7, 0) && (p.coins = num(p.coins, 0, 1e33, 0) + coins))
  return p
}

// Turns whatever was stored into a valid profile of the current version.
export function loadProfile(raw) {
  const p = newProfile()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return p
  raw = migrate(raw)
  p.coins = num(raw.coins, 0, 1e33, 0)
  p.power = num(raw.power, 0, 1e33, 0)
  p.slots = int(raw.slots, ARMY.startSlots, ARMY.startSlots + ARMY.slotCosts.length, ARMY.startSlots)
  p.drum = int(raw.drum, 0, DRUMS.length - 1, 0)
  p.plot = int(raw.plot, 0, PLOTS.length - 1, 0)
  for (const k of Object.keys(p.up)) p.up[k] = int(raw.up?.[k], 0, UPGRADES[k].max, 0)
  const seen = new Set()
  for (const pet of list(raw.pets)) {
    const s = pet && (RENAMED[pet.s] ?? pet.s)
    if (p.pets.length >= ARMY.storageMax || !pet || !Object.hasOwn(SPECIES, s) || !SIZES[pet.z] || !Number.isInteger(pet.id) || seen.has(pet.id)) continue
    seen.add(pet.id)
    p.pets.push({ id: pet.id, s, z: pet.z, x: int(pet.x, 0, 1e9, 0), ...(pet.g ? { g: 1 } : {}) })
    // Whoever owns a creature has found it.
    p.index[s] = 1
    p.sizes[s] = (p.sizes[s] ?? 0) | (1 << pet.z) | (pet.g ? 32 : 0)
  }
  p.active = [...new Set(list(raw.active))].filter((id) => seen.has(id)).slice(0, p.slots)
  p.nextPet = Math.max(int(raw.nextPet, 1, 1e9, 1), 1 + Math.max(0, ...seen))
  for (const [s, v] of Object.entries(raw.index ?? {})) if (Object.hasOwn(SPECIES, s)) p.index[s] = v === 2 ? 2 : 1
  for (const [s, v] of Object.entries(raw.sizes ?? {})) if (p.index[s]) p.sizes[s] = (p.sizes[s] ?? 0) | int(v, 0, 63, 0)
  p.worlds = [...new Set(list(raw.worlds))].filter((id) => isZone(id) && worldFound(p, id) === 8)
  p.souls = int(raw.souls, 0, 1e6, 0)
  for (const id of Object.keys(raw.wins ?? {})) if (isZone(id)) p.wins[id] = int(raw.wins[id], 0, 1e9, 0)
  // A beaten boss always means an open door, also to a world that was built later.
  const open = new Set(['meadow', ...list(raw.zones).filter(isZone)])
  for (const z of ZONES) if (z.needs && p.wins[z.needs] > 0) open.add(z.id)
  p.zones = ZONES.filter((z) => open.has(z.id)).map((z) => z.id)
  p.portals = [...new Set(['meadow', ...list(raw.portals)])].filter((id) => p.zones.includes(id))
  p.met = [...new Set(list(raw.met))].filter(isZone)
  for (const id of Object.keys(raw.stars ?? {})) if (isZone(id)) p.stars[id] = int(raw.stars[id], 0, 7, 0)
  for (const id of Object.keys(raw.quests ?? {})) if (isZone(id)) p.quests[id] = { n: int(raw.quests[id]?.n, 0, QUESTS[id].length, 0), c: num(raw.quests[id]?.c, 0, 1e9, 0) }
  p.places = [...new Set(list(raw.places))].filter((k) => typeof k === 'string' && Object.hasOwn(WILD, k.split(':')[0]) && WILD[k.split(':')[0]].places[k.split(':')[1]])
  for (const id of Object.keys(raw.pity ?? {})) if (isZone(id)) p.pity[id] = Object.fromEntries([4, 6, 7].map((k) => [k, int(raw.pity[id]?.[k], 0, 1e6, 0)]))
  p.daily = { day: int(raw.daily?.day, 0, 1e6, 0), rerolls: int(raw.daily?.rerolls, 0, 9, 0), list: list(raw.daily?.list).slice(0, DAILY.count).filter((d) => DAILY.list[d?.q]).map((d) => ({ q: d.q, c: num(d.c, 0, 1e9, 0), done: !!d.done })) }
  p.bounty = int(raw.bounty, 0, BOUNTY.count - 1, 0)
  p.gift = { day: int(raw.gift?.day, 0, 1e6, 0), n: int(raw.gift?.n, 0, 1e6, 0) }
  p.spirit = num(raw.spirit, 0, DRUM.spirit, DRUM.spirit)
  p.rested = num(raw.rested, 0, RESTED.max, 0)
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
// Experience needed for level n + 1, and the level some experience makes.
const NEED = Array.from({ length: LEVELS.max }, (_, i) => Math.round((LEVELS.first * (LEVELS.grow ** i - 1)) / (LEVELS.grow - 1)))
export function petLevel(pet) {
  const x = pet.x ?? 0
  let n = 1
  while (n < LEVELS.max && x >= NEED[n]) n++
  return n
}
export const levelShare = (pet) => {
  const n = petLevel(pet)
  return n >= LEVELS.max ? 1 : (pet.x - NEED[n - 1]) / (NEED[n] - NEED[n - 1])
}
const grown = (pet) => SIZES[pet.z].stat * (pet.g ? GOLDEN.stat : 1) * (1 + LEVELS.step * (petLevel(pet) - 1))
export const petPower = (pet) => Math.round(SPECIES[pet.s].power * grown(pet))
export const petHealth = (pet) => {
  const sp = SPECIES[pet.s]
  return Math.round(PET.hp * SIZES[pet.z].hp * (pet.g ? GOLDEN.hp : 1) * (1 + PET.rarity * RARITY_ORDER.indexOf(sp.rarity)) * (1 + PET.level * (petLevel(pet) - 1)) * (1 + PET.world * (zoneById(sp.zone).n - 1)))
}
// Can this pet be lost in a fight? Golden pets and bosses never, nor anything rarer than PET.mortal.
export const mortal = (pet) => !pet.g && !SPECIES[pet.s].boss && RARITY_ORDER.indexOf(SPECIES[pet.s].rarity) <= RARITY_ORDER.indexOf(PET.mortal)
export const wakePrice = (p, rest) => Math.ceil((Math.max(PET.wakeMin, fullIncome(p) * PET.wake) * rest) / PET.rest)
export const petIncome = (pet) => Math.round(SPECIES[pet.s].income * grown(pet))
export const viewScale = (pet) => SIZES[pet.z].scale
export const petPrice = (pet) => petIncome(pet) * ARMY.sellSeconds
export const petTitle = (pet) => `${pet.g ? `${GOLDEN.name} ` : ''}${SIZES[pet.z].name}`
// "Golden Large Budling", "Huge Grovewarden"
export const fullName = (pet) => `${petTitle(pet)} ${SPECIES[pet.s].name.replace(/^The /, '')}`
export const petRarity = (pet) => SPECIES[pet.s].rarity
export const petById = (p, id) => p.pets.find((x) => x.id === id)
export const activePets = (p) => p.active.map((id) => petById(p, id)).filter(Boolean)
export const storedPets = (p) => p.pets.filter((x) => !p.active.includes(x.id)).sort((a, b) => petPower(b) - petPower(a) || a.id - b.id)
export const armyPower = (p) => activePets(p).reduce((sum, x) => sum + petPower(x), 0)
// Stored pets that live in the pen: the best earners, up to the pen's size.
export const pennedPets = (p) => storedPets(p).sort((a, b) => petIncome(b) - petIncome(a) || a.id - b.id).slice(0, PLOTS[p.plot].pen)
// The newest open world decides how far the drum, camp, slots and upgrades go (CAPS).
export const worldN = (p) => zoneById(p.zones[p.zones.length - 1]).n
export const capped = (p, k) => {
  const n = worldN(p)
  if (k === 'drum') return p.drum >= CAPS.drum(n)
  if (k === 'plot') return p.plot >= CAPS.plot(n)
  if (k === 'slot') return p.slots >= CAPS.slot(n)
  return p.up[k] >= CAPS.upgrade(n, UPGRADES[k].max)
}
export const slotCost = (p) => ARMY.slotCosts[p.slots - ARMY.startSlots] ?? null

// --- Boosts, upgrades ----------------------------------------------------------------
export const boosted = (p, id, now) => (p.boosts[id] ?? 0) > now
export const upgradeCost = (p, id) => (p.up[id] >= UPGRADES[id].max ? null : Math.round((UPGRADES[id].cost * UPGRADES[id].grow ** p.up[id]) / 100) * 100)
export const moveSpeed = (p) => PLAYER.speed * (1 + UPGRADES.speed.step * p.up.speed)
export const punchEvery = (p) => COMBAT.punchEvery / (1 + UPGRADES.punch.step * p.up.punch)
export const critChance = (p) => COMBAT.crit + UPGRADES.crit.step * p.up.crit

// --- Income (Coins per second, before event knobs) --------------------------------------
export const penRaw = (p) => pennedPets(p).reduce((sum, x) => sum + petIncome(x), 0)
export const activeRaw = (p) => activePets(p).reduce((sum, x) => sum + petIncome(x), 0)
export const incomeFrom = (p, raw, now) => raw * incomeBonus(p) * (boosted(p, 'coins2', now) ? SHOP.coins2.mult : 1) * (now && p.rested > 0 ? 1 + RESTED.bonus : 1)
export const income = (p, home, now) => incomeFrom(p, penRaw(p) + (home ? activeRaw(p) : 0), now)
export const incomeBonus = (p) => 1 + UPGRADES.income.step * p.up.income + WORLD_REWARD.income * p.worlds.length
// The rate shown on the Top Income board: everything at home, without timed boosts.
export const fullIncome = (p) => income({ ...p, boosts: {} }, true, 0)
export const shopPrice = (p, id) => {
  const raw = Math.max(SHOP[id].cost, fullIncome(p) * SHOP[id].seconds)
  const step = 10 ** Math.max(2, Math.floor(Math.log10(raw)) - 2)
  return Math.ceil(raw / step) * step
}

// --- Damage -----------------------------------------------------------------------
export const punchDamage = (p, now) => COMBAT.base * (1 + p.power / COMBAT.powerUnit) ** COMBAT.powerCurve * (1 + UPGRADES.fist.step * p.up.fist) * (boosted(p, 'strong', now) ? SHOP.strong.mult : 1)
// Share of the damage that gets through to a boss: all of it from the recommended Power on.
export const grip = (p, zone) => Math.min(1, p.power / zoneById(zone).power) ** BOSS_RULES.grip
export const petDamage = (p, pet) => Math.max(1, petPower(pet) * COMBAT.petDamage * (1 + UPGRADES.pets.step * p.up.pets))
// Expected damage per second when every punch lands: the client's hints and the boss advice use it.
export function damageRate(p, now = 0) {
  const c = COMBAT.combo.reduce((a, b) => a + b) / COMBAT.combo.length
  let pets = 0
  activePets(p).forEach((x, k) => (pets += petDamage(p, x) / (COMBAT.petEvery + k * 0.07)))
  return { punch: (punchDamage(p, now) * c * (1 + critChance(p) * (COMBAT.critMult - 1))) / punchEvery(p), pets }
}
export const wildHp = (species, size, golden) => Math.round(SPECIES[species].hp * SIZES[size].hp * (golden ? GOLDEN.hp : 1))
export function wildPower(p, w) {
  const sp = SPECIES[w.s]
  const old = Math.max(0, topZone(p).n - zoneById(sp.zone).n)
  const secs = COMBAT.train * (1 + COMBAT.trainSlot * sp.slot) * Math.sqrt(SIZES[w.z].stat) * (w.g ? GOLDEN.stat : 1) * COMBAT.trainOld ** old
  return Math.max(5, Math.round(((DRUMS[p.drum].power * secs) / DRUM.holdEvery) * learnShare(p)))
}
export const wildRadius = (size) => 1.08 * SIZES[size].scale
// The same dice for client and server, so a critical hit shows at once: n is the punch counter.
export function critRoll(seed, n) {
  let t = (seed + n * 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), 1 | t)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
// How much of a lesson still sticks: 1 for a fresh drum, half at what it can teach, less beyond.
export const learnShare = (p) => 1 / (1 + (p.power / DRUMS[p.drum].teaches) ** 6)
export const drumPower = (p, now) => DRUMS[p.drum].power * (boosted(p, 'power2', now) ? SHOP.power2.mult : 1) * (now && p.rested > 0 ? 1 + RESTED.bonus : 1)

// --- Spawning -----------------------------------------------------------------------
function pick(entries, roll) {
  let total = 0
  for (const [, w] of entries) total += w
  let r = roll * total
  for (const [id, w] of entries) if ((r -= w) < 0) return id
  return entries.find((e) => e[1] > 0)[0]
}
export const pickIndex = (weights, roll) => pick(weights.map((w, i) => [i, w]), roll)
export function rollWild(zone, band, rand, rareMult = 1, pity = null) {
  const all = speciesOf(zone)
  const size = () => pick(SIZES.map((s, i) => [i, s.weight]), rand())
  const golden = () => (rand() < GOLDEN.chance * Math.min(2, rareMult) ? 1 : 0)
  if (pity && band === 2) return { s: all[pity], z: size(), g: golden() }
  const species = pick(all.map((id, i) => [id, SPECIES[id].bands[band] * (i >= RARE_SLOT ? rareMult : 1)]), rand())
  return { s: species, z: size(), g: golden() }
}

// --- Clock: the same day and night for everyone, from the time alone -----------------------
export function dayPhase(now) {
  const t = (now / 1000) % (DAY.day + DAY.night)
  const night = t >= DAY.day
  return { night, left: night ? DAY.day + DAY.night - t : DAY.day - t }
}
export const dayOf = (now) => Math.floor(now / 86400000) // daily things turn over at midnight UTC

// --- Index -----------------------------------------------------------------------
export const foundCount = (p) => Object.keys(p.index).length
export const newCount = (p) => Object.values(p.index).filter((v) => v === 1).length
export const worldFound = (p, zone) => speciesOf(zone).filter((id) => p.index[id]).length
export const canClaimWorld = (p, zone) => !p.worlds.includes(zone) && worldFound(p, zone) === 8
// A Mystery Soul: a creature from one of the open worlds, never the boss of one not beaten.
export function rollSoul(p, rand) {
  const zone = p.zones[Math.min(p.zones.length - 1, Math.floor(rand() * p.zones.length))]
  const all = speciesOf(zone)
  return { s: pick(all.map((id, i) => [id, SOUL_WEIGHTS[i]]), rand()), z: pick(SIZES.map((s, i) => [i, i ? s.weight : 0]), rand()), g: rand() < GOLDEN.chance * 4 ? 1 : 0 }
}

// --- Quests ------------------------------------------------------------------------
const plural = (n, one) => (n === 1 ? one : `${one}s`)
const SPAN = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`)
export function questText([type, n, c], zone) {
  const who = c !== undefined && zone ? SPECIES[speciesOf(zone)[c]]?.name : ''
  switch (type) {
    case 'catch': return who ? `Summon ${n} ${who}` : `Summon ${n} creatures`
    case 'size': return `Summon ${n} ${SIZES[c].name} or bigger`
    case 'beat': return `Beat ${n} creatures`
    case 'drum': return `Drum for ${SPAN(n)}`
    case 'place': return `Find ${WILD[zone].places[c].name}`
    case 'chest': return n === 1 ? 'Open a treasure chest' : `Open ${n} treasure chests`
    case 'buy': return `Buy ${n} ${plural(n, 'upgrade')}`
    case 'crit': return `Land ${n} critical hits`
    case 'level': return `Raise a pet to level ${n}`
    case 'boss': return zone ? `Beat ${SPECIES[bossSpecies(zone)].name}` : 'Beat a boss'
  }
  return ''
}
export const QUEST_ICONS = { catch: 'paw', size: 'paw', beat: 'fist', drum: 'drum', place: 'star', chest: 'chest', buy: 'bag', crit: 'crit', level: 'star', boss: 'skull' }
export const questOf = (p, zone) => QUESTS[zone]?.[p.quests[zone]?.n ?? 0] ?? null
const coinsFor = (p, seconds, min) => Math.round(Math.max(min, fullIncome(p) * seconds))
export const questReward = (p, n) => ({ coins: coinsFor(p, QUEST_REWARD.coins + n * QUEST_REWARD.more, QUEST_REWARD.minCoins), power: Math.round((DRUMS[p.drum].power * QUEST_REWARD.drum) / DRUM.holdEvery), souls: QUEST_REWARD.soulAt.includes(n) ? 1 : 0 })
export const dailyReward = (p) => ({ coins: coinsFor(p, DAILY.coins, DAILY.minCoins), power: Math.round((DRUMS[p.drum].power * DAILY.drum) / DRUM.holdEvery) })
export const bountyReward = (p) => ({ coins: coinsFor(p, BOUNTY.coins, BOUNTY.minCoins), power: Math.round((DRUMS[p.drum].power * BOUNTY.drum) / DRUM.holdEvery) })
export const giftOf = (p) => {
  const g = GIFTS[p.gift.n % GIFTS.length]
  return { ...g, coins: g.coins ? coinsFor(p, g.coins, GIFT_MIN) : 0, power: g.drum ? Math.round((DRUMS[p.drum].power * g.drum) / DRUM.holdEvery) : 0 }
}
export const starReward = (p) => coinsFor(p, STARS.seconds, 20000)

// --- Away ------------------------------------------------------------------------------
// What `away` seconds bring: paid seconds at the camp's own rate, Power, and rested time.
export function awayGain(p, away) {
  const paid = Math.min(away, OFFLINE.fullHours * 3600) + Math.max(0, Math.min(away, OFFLINE.capHours * 3600) - OFFLINE.fullHours * 3600) * OFFLINE.slowRate
  const plot = PLOTS[p.plot]
  const base = income({ ...p, boosts: {}, rested: 0 }, true, 0)
  return { coins: Math.floor(base * plot.off * paid), power: pets(p) ? Math.floor(DRUMS[p.drum].power * plot.train * paid) : 0, xp: Math.floor(paid * LEVELS.offline), paid }
}
const pets = (p) => p.pets.length
export const restedFor = (p, away) => Math.min(RESTED.max, p.rested + away * RESTED.perAway)

// --- What next? ---------------------------------------------------------------------------
// The things money can buy, with their price; null prices are bought out.
export function offers(p) {
  const out = []
  const slot = slotCost(p)
  if (slot !== null && !capped(p, 'slot')) out.push({ k: 'slot', name: 'a new army slot', icon: 'paw', cost: slot })
  if (DRUMS[p.drum + 1] && !capped(p, 'drum')) out.push({ k: 'drum', name: `the ${DRUMS[p.drum + 1].name}`, icon: 'drum', cost: DRUMS[p.drum + 1].cost })
  if (PLOTS[p.plot + 1] && !capped(p, 'plot')) out.push({ k: 'plot', name: `the ${PLOTS[p.plot + 1].name}`, icon: 'fence', cost: PLOTS[p.plot + 1].cost })
  for (const k of Object.keys(UPGRADES)) {
    const cost = upgradeCost(p, k)
    if (cost !== null && !capped(p, k)) out.push({ k, up: true, name: UPGRADES[k].name, icon: UPGRADES[k].icon, cost })
  }
  return out.sort((a, b) => a.cost - b.cost)
}
export const topZone = (p) => zoneById(p.zones[p.zones.length - 1])
// How ready the player is for a boss: 1 = as strong as recommended.
export function readiness(p, zone) {
  const d = damageRate(p)
  const fair = BOSSES[zone].hp / 175 / grip(p, zone)
  return { all: (d.punch + d.pets) / fair, punch: d.punch / fair, pets: d.pets / fair }
}
// What would help most against a boss that is too strong. Always names one thing to do.
export function advice(p, zone) {
  const r = readiness(p, zone)
  if (r.pets < r.punch * 0.55) {
    if (slotCost(p) !== null && !capped(p, 'slot') && p.coins >= slotCost(p)) return 'Buy a new army slot: more pets, more damage'
    const best = [...p.pets].sort((a, b) => petPower(b) - petPower(a)).slice(0, p.slots)
    if (best.some((x) => !p.active.includes(x.id))) return 'Stronger pets wait in Storage: use EQUIP BEST'
    return 'Your pets are too weak: catch bigger and rarer ones, or buy Pet Training'
  }
  if (DRUMS[p.drum + 1] && !capped(p, 'drum') && p.coins >= DRUMS[p.drum + 1].cost) return `You can afford the ${DRUMS[p.drum + 1].name}: more Power per beat`
  if (p.power < zoneById(zone).power) return `Get more Power: ${fmt(zoneById(zone).power)} is recommended. Drum and beat creatures`
  return 'Buy Strong Fists and Pet Training at the Upgrades shrine'
}
// The one best next goal: { icon, text, have, need, where }. where: 'boss' | 'camp' | 'place' | 'door' | ...
export function nextGoal(p, zone) {
  const top = topZone(p)
  const at = zone === 'hub' || !WILD[zone] ? top.id : zone
  const big = offers(p).filter((o) => !o.up && o.cost <= p.coins)
  if (big.length) return { icon: big.at(-1).icon, text: `Buy ${big.at(-1).name}!`, have: 1, need: 1, where: big.at(-1).k, ready: true }
  const q = questOf(p, at)
  if (q && !(q[0] === 'boss' && readiness(p, at).all < 0.85)) {
    const text = questText(q, at)
    return { icon: QUEST_ICONS[q[0]], text, have: Math.min(q[1], p.quests[at]?.c ?? 0), need: q[1], where: q[0], arg: q[2], zone: at, quest: true }
  }
  const boss = BOSSES[top.id]
  if (!p.wins[top.id]) {
    const r = readiness(p, top.id).all
    if (r >= 0.95) return { icon: 'skull', text: `Beat ${boss.name}!`, have: 1, need: 1, where: 'boss', zone: top.id, ready: true }
    return { icon: 'swords', text: `Get strong enough for ${boss.name}`, have: Math.min(99, Math.floor(r * 100)), need: 100, where: 'boss', zone: top.id, percent: true }
  }
  const left = 80 - foundCount(p)
  if (left > 0) return { icon: 'book', text: 'Complete the Index', have: 80 - left, need: 80, where: 'index' }
  return { icon: 'star', text: 'Find every size and all boss stars', have: 1, need: 1, where: 'index' }
}

// --- Bloxity events: every earned reward goes through this one function ----------------------
export function reward(p, field, base, knobs) {
  // Whole numbers: they stay exact in the save up to 9 quadrillion, far above what the game reaches.
  const add = Math.round(Math.max(base, base * (knobs?.[`${field}Multiplier`] ?? 1)))
  p[field] += add
  return add
}

// --- Numbers ---------------------------------------------------------------------
const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No']
export function fmt(n) {
  n = Math.floor(n)
  if (n < 100000) return n.toLocaleString('en-US')
  let u = Math.min(UNITS.length - 1, Math.floor(Math.log10(n) / 3 + 1e-9))
  if (n < 1000 ** u) u--
  const v = n / 1000 ** u
  const s = v >= 100 ? Math.floor(v).toString() : (Math.floor(v * 10) / 10).toString()
  return s + UNITS[u]
}
