// EVERY gameplay number and every display name. This file is shared by the browser and the game
// server: the server keeps a copy in its own src/shared (npm run sync:shared copies it, a server
// test fails when the two differ). Pure data, no imports, no DOM.

export const SAVE_VERSION = 2

// --- Rarities and sizes ---------------------------------------------------------
export const RARITIES = {
  common: { name: 'Common', color: '#8d93a1', light: '#e9ebee', dark: '#3b3f4a' },
  uncommon: { name: 'Uncommon', color: '#3fa34d', light: '#d6f5d3', dark: '#173d1a' },
  rare: { name: 'Rare', color: '#2f80ed', light: '#cfe3ff', dark: '#0e2a52' },
  epic: { name: 'Epic', color: '#9b4dea', light: '#ead6ff', dark: '#2f174f' },
  legendary: { name: 'Legendary', color: '#f0a020', light: '#fff0c4', dark: '#4a3405' },
  mythic: { name: 'Mythic', color: '#e8309a', light: '#ffd3ec', dark: '#4a0f33' },
  secret: { name: 'Secret', color: '#2a2a33', light: '#c9c9d6', dark: '#0b0b10' },
  eternal: { name: 'Eternal', color: '#12a5a5', light: '#c6f7f2', dark: '#053f42' },
  divine: { name: 'Divine', color: '#ff7ad9', light: '#fff4fb', dark: '#4b2a60' }, // drawn as a moving rainbow
  boss: { name: 'BOSS', color: '#d22f2f', light: '#ffd4cc', dark: '#460b0d' }, // a card label, not a rarity roll
}
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'boss', 'secret', 'eternal', 'divine']
export const BANNER_FROM = 'secret' // from here up a spawn is announced ("SECRET SPAWN!")

// Pets store the index into this list. `stat` scales power and income, `hp` the wild creature's health.
export const SIZES = [
  { name: 'Tiny', color: '#7be3ff', scale: 0.48, stat: 0.45, hp: 0.6, weight: 30 },
  { name: 'Small', color: '#8ff0a0', scale: 0.67, stat: 0.7, hp: 0.8, weight: 30 },
  { name: 'Medium', color: '#ffffff', scale: 0.86, stat: 1, hp: 1, weight: 26 },
  { name: 'Large', color: '#ffc46b', scale: 1.2, stat: 1.6, hp: 1.5, weight: 11 },
  { name: 'Huge', color: '#ff7a7a', scale: 1.6, stat: 2.6, hp: 2.2, weight: 3 },
]
// Golden creatures: any wild one may be golden.
export const GOLDEN = { chance: 1 / 110, stat: 1.5, hp: 1.3, name: 'Golden' }

// --- Worlds -----------------------------------------------------------------------
// `scale`: what one unit means in this world. hp = health of its first Medium creature, power and
// income = that pet's power and Coins per second. `army` = recommended army power for the boss
// (its recommended Power follows from the drums, below). Change these and run `npm run simulate`.
export const ZONES = [
  { id: 'meadow', n: 1, name: 'Meadow', color: '#6fdc5a', icon: 'daisy', army: 2700, scale: { hp: 62, power: 145, income: 100 } },
  { id: 'canyon', n: 2, name: 'Canyon', color: '#f0954a', icon: 'cactus', army: 51000, needs: 'meadow', scale: { hp: 17000, power: 2000, income: 1000 } },
  { id: 'peaks', n: 3, name: 'Peaks', color: '#6db4f2', icon: 'peak', army: 280000, needs: 'canyon', scale: { hp: 390000, power: 8000, income: 5500 } },
  { id: 'hollow', n: 4, name: 'Hollow', color: '#a862ee', icon: 'mushroom', army: 1300000, needs: 'peaks', scale: { hp: 2300000, power: 32000, income: 30000 } },
  { id: 'ocean', n: 5, name: 'Ocean', color: '#36a4ea', icon: 'wave', army: 6600000, needs: 'hollow', scale: { hp: 12000000, power: 128000, income: 165000 } },
  { id: 'volcano', n: 6, name: 'Volcano', color: '#e2604a', icon: 'volcano', army: 27000000, needs: 'ocean', scale: { hp: 61000000, power: 512000, income: 900000 } },
  { id: 'jungle', n: 7, name: 'Jungle', color: '#3f9f57', icon: 'dino', army: 130000000, needs: 'volcano', scale: { hp: 280000000, power: 2000000, income: 5000000 } },
  { id: 'isles', n: 8, name: 'Isles', color: '#e6c23a', icon: 'isle', army: 570000000, needs: 'jungle', scale: { hp: 1300000000, power: 8000000, income: 27000000 } },
  { id: 'sanctum', n: 9, name: 'Sanctum', color: '#8a72f0', icon: 'moon', army: 2600000000, needs: 'isles', scale: { hp: 5400000000, power: 33000000, income: 150000000 } },
  { id: 'godfall', n: 10, name: 'Godfall', color: '#e0b03a', icon: 'crown', army: 11000000000, needs: 'sanctum', scale: { hp: 19000000000, power: 131000000, income: 820000000 } },
]
export const zoneById = (id) => ZONES.find((z) => z.id === id)
export const LOCKED_ZONES = 4 // "ZONE ???" rows at the end of the Index, a teaser
export const MAPS = '???'

// --- Species. Rename anything here; ids are permanent (they are in saves) ----------
// Every world has 8, in Index order; the 6th is its boss. A creature's numbers are its place in
// the world (SLOTS) times the world's scale. `atk` = how it fights, `gait` = how it moves.
// `bands`: spawn weight near / middle / far. `dmg`: health a hit costs the player (of PLAYER.hp).
export const SLOTS = [
  { hp: 1, power: 1, income: 1, dmg: 3, every: 2.2, bands: [70, 25, 10] },
  { hp: 1.5, power: 1.3, income: 1.25, dmg: 3, every: 1.9, bands: [30, 38, 20] },
  { hp: 2.2, power: 1.8, income: 1.7, dmg: 4, every: 2.4, bands: [0, 24, 30] },
  { hp: 2.9, power: 2.2, income: 2.2, dmg: 4, every: 2.4, bands: [0, 14, 32] },
  { hp: 4.2, power: 3, income: 3.2, dmg: 5, every: 2.3, bands: [0, 1.8, 7] },
  { hp: 0, power: 4, income: 4.5, dmg: 0, every: 2, bands: [0, 0, 0] }, // the boss
  { hp: 5.5, power: 4, income: 4.8, dmg: 6, every: 2.3, bands: [0, 0.3, 1.1] },
  { hp: 7, power: 5.5, income: 6.5, dmg: 6, every: 2.2, bands: [0, 0.08, 0.3] },
]
export const RARE_SLOT = 4 // from this place up, night, luck and events raise the odds
// Bad-luck protection: after this many creatures beaten in a world without meeting the kind, the
// next far spawn is one.
export const PITY = { 4: 40, 6: 190, 7: 520 }

// The first world climbs from bare fists to a boss, so its creatures climb faster than elsewhere.
const MEADOW_HP = [62, 210, 800, 2000, 5200, 0, 9000, 15000]
const R3 = ['uncommon', 'uncommon', 'rare', 'rare', 'epic', 'boss', 'legendary', 'mythic']
const R4 = ['rare', 'rare', 'epic', 'epic', 'legendary', 'boss', 'mythic', 'secret']
const R8 = ['legendary', 'legendary', 'mythic', 'mythic', 'secret', 'boss', 'eternal', 'divine']
const ROSTER = {
  meadow: [['common', 'common', 'uncommon', 'uncommon', 'rare', 'boss', 'epic', 'legendary'], {
    budling: { name: 'Budling', atk: 'bump', gait: 'hop' },
    sparkfang: { name: 'Sparkfang', atk: 'zap', gait: 'dash' },
    bloomboar: { name: 'Boulder Boar', atk: 'charge', gait: 'heavy' },
    mantis: { name: 'Bladeleaf Mantis', atk: 'slash', gait: 'stalk' },
    solwyrm: { name: 'Solwyrm', atk: 'shoot', gait: 'shy' },
    grovewarden: { name: 'The Grovewarden' },
    bramblehide: { name: 'Bramblehide', atk: 'stomp', gait: 'heavy' },
    petalynx: { name: 'Petalynx', atk: 'spin', gait: 'dash' },
  }],
  canyon: [R3, {
    prickle: { name: 'Prickle', atk: 'spin', gait: 'hop' },
    sandscoot: { name: 'Sandscoot', atk: 'bite', gait: 'dash' },
    geodillo: { name: 'Geodillo', atk: 'charge', gait: 'heavy' },
    dunestrider: { name: 'Dunestrider', atk: 'spit', gait: 'stalk' },
    emberkit: { name: 'Emberkit', atk: 'shoot', gait: 'shy' },
    dunetyrant: { name: 'The Dune Tyrant' },
    sunmane: { name: 'Sunmane', atk: 'slash', gait: 'stalk' },
    scarabex: { name: 'Scarabex', atk: 'dive', gait: 'fly' },
  }],
  peaks: [R3, {
    snowpip: { name: 'Snowpip', atk: 'bump', gait: 'hop' },
    frosthare: { name: 'Frosthare', atk: 'bite', gait: 'dash' },
    glacram: { name: 'Glacram', atk: 'charge', gait: 'heavy' },
    sleetowl: { name: 'Sleetowl', atk: 'dive', gait: 'fly' },
    tuskberg: { name: 'Tuskberg', atk: 'stomp', gait: 'heavy' },
    rimefang: { name: 'Old Rimefang' },
    aurorelk: { name: 'Aurorelk', atk: 'shoot', gait: 'shy' },
    cryowyrm: { name: 'Cryowyrm', atk: 'spit', gait: 'slither' },
  }],
  hollow: [R4, {
    glowcap: { name: 'Glowcap', atk: 'bump', gait: 'hop' },
    mossnail: { name: 'Mossnail', atk: 'spit', gait: 'crawl' },
    duskbat: { name: 'Duskbat', atk: 'dive', gait: 'fly' },
    croakle: { name: 'Croakle', atk: 'stomp', gait: 'dash' },
    silkshade: { name: 'Silkshade', atk: 'slash', gait: 'stalk' },
    sporemother: { name: 'The Sporemother' },
    wispmoth: { name: 'Wispmoth', atk: 'shoot', gait: 'shy' },
    holloweye: { name: 'The Hollow Eye', atk: 'zap', gait: 'float' },
  }],
  ocean: [R4, {
    clawdius: { name: 'Clawdius', atk: 'slash', gait: 'stalk' },
    jellume: { name: 'Jellume', atk: 'zap', gait: 'float' },
    reefback: { name: 'Reefback', atk: 'stomp', gait: 'crawl' },
    lurelight: { name: 'Lurelight', atk: 'bite', gait: 'swim' },
    mantaregent: { name: 'Manta Regent', atk: 'dive', gait: 'fly' },
    leviathan: { name: 'The Drowned Leviathan' },
    stormfin: { name: 'Stormfin', atk: 'charge', gait: 'dash' },
    abyssling: { name: 'Abyssling', atk: 'spin', gait: 'float' },
  }],
  volcano: [['epic', 'epic', 'legendary', 'legendary', 'mythic', 'boss', 'secret', 'eternal'], {
    ashling: { name: 'Ashling', atk: 'shoot', gait: 'hop' },
    magmite: { name: 'Magmite', atk: 'spit', gait: 'crawl' },
    obsidrake: { name: 'Obsidrake', atk: 'bite', gait: 'stalk' },
    basaltusk: { name: 'Basaltusk', atk: 'charge', gait: 'heavy' },
    pyrrhawk: { name: 'Pyrrhawk', atk: 'dive', gait: 'fly' },
    calderaking: { name: 'The Caldera King' },
    smouldercoil: { name: 'Smouldercoil', atk: 'spin', gait: 'slither' },
    emberheart: { name: 'Emberheart', atk: 'zap', gait: 'float' },
  }],
  jungle: [['epic', 'legendary', 'legendary', 'mythic', 'mythic', 'boss', 'secret', 'eternal'], {
    raptail: { name: 'Raptail', atk: 'bite', gait: 'dash' },
    tribloom: { name: 'Tribloom', atk: 'charge', gait: 'heavy' },
    vinewing: { name: 'Vinewing', atk: 'dive', gait: 'fly' },
    stegothorn: { name: 'Stegothorn', atk: 'spin', gait: 'crawl' },
    idolape: { name: 'Idol Ape', atk: 'stomp', gait: 'hop' },
    oldkingrex: { name: 'Old King Rex' },
    jadecoil: { name: 'Jadecoil', atk: 'spit', gait: 'slither' },
    chronosaur: { name: 'Chronosaur', atk: 'shoot', gait: 'stalk' },
  }],
  isles: [R8, {
    cumulamb: { name: 'Cumulamb', atk: 'bump', gait: 'hop' },
    kitefin: { name: 'Kitefin', atk: 'spin', gait: 'swim' },
    galehorse: { name: 'Galehorse', atk: 'charge', gait: 'dash' },
    skycalf: { name: 'Skycalf', atk: 'spit', gait: 'float' },
    thunderpuff: { name: 'Thunderpuff', atk: 'zap', gait: 'fly' },
    stormroc: { name: 'Tempest, the Storm Roc' },
    prismwing: { name: 'Prismwing', atk: 'shoot', gait: 'shy' },
    cloudlong: { name: 'Celestial Long', atk: 'dive', gait: 'slither' },
  }],
  sanctum: [R8, {
    duskjackal: { name: 'Twin Duskjackal', atk: 'bite', gait: 'dash' },
    runehorn: { name: 'Runehorn', atk: 'charge', gait: 'stalk' },
    templion: { name: 'Templion', atk: 'stomp', gait: 'heavy' },
    moonhare: { name: 'Moonhare', atk: 'bump', gait: 'hop' },
    umbrakin: { name: 'Umbrakin', atk: 'slash', gait: 'crawl' },
    seraphex: { name: 'Seraphex, Keeper of the Moon' },
    silversage: { name: 'Silverback Sage', atk: 'shoot', gait: 'heavy' },
    lunacorn: { name: 'Lunacorn', atk: 'zap', gait: 'shy' },
  }],
  godfall: [R8, {
    gildhound: { name: 'Gildhound', atk: 'bite', gait: 'dash' },
    cherubyte: { name: 'Cherubyte', atk: 'shoot', gait: 'fly' },
    relicrab: { name: 'Relicrab', atk: 'slash', gait: 'stalk' },
    aureagle: { name: 'Aureagle', atk: 'dive', gait: 'shy' },
    blindoracle: { name: 'The Blind Oracle', atk: 'zap', gait: 'float' },
    aurelion: { name: 'Aurelion, the Fallen Titan' },
    hydraregis: { name: 'Hydra Regis', atk: 'spit', gait: 'heavy' },
    firstlight: { name: 'The First Light', atk: 'spin', gait: 'slither' },
  }],
}
/** @type {Record<string, any>} */
export const SPECIES = {}
for (const zone of ZONES) {
  const [rarities, list] = ROSTER[zone.id]
  Object.entries(list).forEach(([id, d], slot) => {
    const k = SLOTS[slot]
    const u = zone.scale
    const r = (v) => Math.round(v)
    SPECIES[id] = { ...d, zone: zone.id, slot, rarity: rarities[slot], boss: slot === 5, hp: zone.n === 1 ? MEADOW_HP[slot] : r(u.hp * k.hp), power: r(u.power * k.power), income: r(u.income * k.income), dmg: k.dmg, every: k.every, bands: k.bands, shy: d.gait === 'shy' }
  })
}
export const SPECIES_IDS = Object.keys(SPECIES)
export const speciesOf = (zone) => SPECIES_IDS.filter((id) => SPECIES[id].zone === zone)
export const bossSpecies = (zone) => speciesOf(zone)[5]
// Ids that older saves may hold -> the creature that took their place.
export const RENAMED = { shroomp: 'mantis' }
// A boss as a pet: its model is this much smaller than the one in the arena.
export const BOSS_PET_SCALE = 0.22

// --- Bosses (shared by everyone in the zone) -----------------------------------------
// attacks: windup = s the red warning is shown before it lands. dmg is of PLAYER.hp. `late`: only
// in the stronger phase below half health. The kinds are built in world.js (SHAPES).
const B_ = (hp, coins, speed, rest, attacks) => ({ hp, coins, firstCoins: coins * 2, respawn: 45, speed, rest, attacks })
/** @type {Record<string, any>} */
export const BOSSES = {
  meadow: B_(500000, 1000000, 2.4, 1.9, [
    { kind: 'slam', windup: 1.4, r: 9, dmg: 19 },
    { kind: 'rocks', windup: 1.5, r: 3.6, dmg: 16, count: 3 },
    { kind: 'line', windup: 1.3, len: 27, w: 5.5, dmg: 17 },
    { kind: 'bloom', windup: 1.7, r: 4.2, dmg: 19, count: 6, unique: true },
  ]),
  canyon: B_(6200000, 19000000, 3.4, 1.7, [
    { kind: 'slam', windup: 1.3, r: 9, dmg: 20 },
    { kind: 'line', windup: 1.2, len: 32, w: 6, dmg: 19 },
    { kind: 'stings', windup: 1.05, r: 3.4, dmg: 16, count: 6, gap: 0.38, unique: true },
    { kind: 'rocks', windup: 1.4, r: 4, dmg: 17, count: 5, late: true },
  ]),
  peaks: B_(38000000, 170000000, 2.8, 1.7, [
    { kind: 'slam', windup: 1.3, r: 9.5, dmg: 21 },
    { kind: 'rocks', windup: 1.4, r: 4, dmg: 17, count: 4 },
    { kind: 'avalanche', windup: 1.5, w: 6.5, dmg: 20, count: 5, gap: 0.45, unique: true },
    { kind: 'cone', windup: 1.35, r: 22, arc: 0.6, dmg: 19, late: true },
  ]),
  hollow: B_(210000000, 1400000000, 1.8, 1.6, [
    { kind: 'cone', windup: 1.4, r: 21, arc: 0.55, dmg: 19 },
    { kind: 'spores', windup: 1.7, r: 3, dmg: 17, count: 14, unique: true },
    { kind: 'slam', windup: 1.3, r: 9, dmg: 21 },
    { kind: 'stings', windup: 1.1, r: 3.2, dmg: 16, count: 5, gap: 0.42, late: true },
  ]),
  ocean: B_(1100000000, 11000000000, 2.6, 1.6, [
    { kind: 'line', windup: 1.2, len: 34, w: 7, dmg: 20 },
    { kind: 'rocks', windup: 1.4, r: 4, dmg: 17, count: 5 },
    { kind: 'tide', windup: 1.4, r: 21, w: 5, dmg: 20, count: 4, gap: 0.7, unique: true },
    { kind: 'cone', windup: 1.3, r: 22, arc: 0.6, dmg: 20, late: true },
  ]),
  volcano: B_(4900000000, 73000000000, 2.2, 1.5, [
    { kind: 'slam', windup: 1.25, r: 10, dmg: 23 },
    { kind: 'rocks', windup: 1.35, r: 4.2, dmg: 19, count: 6 },
    { kind: 'eruption', windup: 1.4, len: 22, w: 4.6, dmg: 20, spokes: 5, count: 3, gap: 0.75, unique: true },
    { kind: 'stings', windup: 1, r: 3.6, dmg: 17, count: 6, gap: 0.36, late: true },
  ]),
  jungle: B_(23000000000, 540000000000, 4.2, 1.4, [
    { kind: 'cone', windup: 1.25, r: 17, arc: 0.75, dmg: 23 },
    { kind: 'rampage', windup: 1.15, len: 36, w: 7, dmg: 22, count: 3, gap: 0.8, unique: true },
    { kind: 'slam', windup: 1.2, r: 10, dmg: 22 },
    { kind: 'rocks', windup: 1.35, r: 4.2, dmg: 19, count: 6, late: true },
  ]),
  isles: B_(110000000000, 4000000000000, 3.6, 1.4, [
    { kind: 'line', windup: 1.15, len: 36, w: 7, dmg: 22 },
    { kind: 'cone', windup: 1.25, r: 22, arc: 0.6, dmg: 20 },
    { kind: 'thunder', windup: 1.45, r: 4.6, dmg: 22, count: 2, gap: 1.1, unique: true },
    { kind: 'tide', windup: 1.3, r: 21, w: 5, dmg: 20, count: 4, gap: 0.65, late: true },
  ]),
  sanctum: B_(500000000000, 28000000000000, 3.2, 1.3, [
    { kind: 'slam', windup: 1.2, r: 10, dmg: 24 },
    { kind: 'stings', windup: 1, r: 3.6, dmg: 19, count: 7, gap: 0.36 },
    { kind: 'eclipse', windup: 1.6, r: 23, dmg: 24, count: 2, gap: 1.3, unique: true },
    { kind: 'eruption', windup: 1.35, len: 22, w: 4.4, dmg: 20, spokes: 6, count: 2, gap: 0.8, late: true },
  ]),
  godfall: B_(2000000000000, 160000000000000, 3, 1.25, [
    { kind: 'line', windup: 1.1, len: 36, w: 7.5, dmg: 23 },
    { kind: 'rocks', windup: 1.3, r: 4.4, dmg: 20, count: 7 },
    { kind: 'judgement', windup: 2.3, r: 5.2, dmg: 36, count: 2, unique: true },
    { kind: 'eruption', windup: 1.3, len: 22, w: 4.8, dmg: 22, spokes: 6, count: 3, gap: 0.7 },
    { kind: 'avalanche', windup: 1.3, w: 6.5, dmg: 22, count: 5, gap: 0.4, late: true },
  ]),
}
for (const zone of ZONES) Object.assign(BOSSES[zone.id], { zone: zone.id, name: SPECIES[bossSpecies(zone.id)].name })
export const BOSS_RULES = {
  minShare: 0.1, // of the damage, by a player and their pets, to open their own door and get a card
  helpShare: 0.01, // enough for the Coins
  resetAfter: 22, // s nobody hits it: long enough to come back after a knockout
  phaseAt: 0.5, // below this share of health it is stronger:
  phase: { windup: 0.85, rest: 0.7 },
  perFighter: 0.75, // extra health for every fighter after the first
  grip: 5, // below the recommended Power hits do (power / recommended) ^ grip of their damage
  freshFor: 210, // s of a fight before it starts to recover
  recover: 1 / 200, // of its health per s, then
  catchAgain: 0.12, // chance of a SUMMON card after the first catch
  cardFor: 75, // s the beaten boss waits to be summoned
}
// Optional goals per boss; each pays once, `seconds` of the player's income, and never opens anything.
export const STARS = {
  list: [
    { id: 'steady', name: 'Steady', what: 'Win without being knocked out' },
    { id: 'swift', name: 'Swift', what: 'Win in under 2 minutes' },
    { id: 'nimble', name: 'Nimble', what: 'Get hit at most 3 times' },
  ],
  swift: 120,
  nimble: 3,
  seconds: 120,
}

// --- Player and combat --------------------------------------------------------------
export const PLAYER = {
  hp: 100,
  regen: 12, // per s
  regenDelay: 3, // s without being hit
  winHeal: 15, // health back for every creature beaten
  reviveSafe: 4, // s nothing can hurt you after a respawn or revive
  speed: 10, // m/s before upgrades
  tutorialFloor: 25, // health never drops below this in tutorial steps 1-3
}
export const COMBAT = {
  base: 10, // punch damage at 0 Power
  powerUnit: 1000, // damage = base * (1 + power / powerUnit) ^ powerCurve
  powerCurve: 0.68,
  punchEvery: 0.36, // s between punches before upgrades
  combo: [1, 1, 1.6], // damage of the three hits
  comboWindow: 1.1, // s
  crit: 0.05,
  critMult: 2,
  range: 3.4, // m from the creature's edge
  petDamage: 0.32, // of the pet's power per hit
  petEvery: 1.1, // s
  leash: 9, // m a creature may leave its home
  defeatedFor: 30, // s it stays summonable
  respawn: [9, 16], // s
  releaseCoins: 12, // seconds of the creature's own income
  // Power for beating a wild creature: worth this many s of the own drum, more for rarer and bigger
  // ones, `old` times as much for every world the player is already past.
  train: 5, trainSlot: 0.35, trainOld: 0.4,
}

// --- Army --------------------------------------------------------------------------
export const ARMY = {
  startSlots: 2,
  slotCosts: [10000, 400000, 20000000, 2000000000, 200000000000, 15000000000000], // 3rd slot, 4th slot, ...
  storageMax: 200,
  sellSeconds: 30, // a pet sells for this many seconds of its income
}

// --- Pet levels -------------------------------------------------------------------
// Pets learn by working (1 a second in the pen or at home) and by fighting beside you.
// Own pets in a fight. They fight only while their player punches. At 0 health a pet up to `mortal` falls:
// its player has `rescue` s to stand beside it for `save` s, or it is lost for good. Rarer ones, golden ones,
// bosses and the last pet of an army only faint: they rest (or are woken with Coins) and come back.
export const PET = {
  hp: 60, // a Medium Common of the first world at level 1; SIZES.hp makes it more or less
  rarity: 0.12, level: 0.03, world: 0.05, // more health per step of each
  stay: 1.5, // s they fight on after their player's last punch
  share: 0.5, // chance that a wild creature strikes a pet instead of the player
  wild: 9, // times a wild creature's damage
  bossHit: 0.22, // chance to be caught by a boss attack; they jump aside from the rest
  boss: 0.42, // times the attack's damage
  grow: 0.09, // both hit this much harder per world
  regenDelay: 5, regen: 0.025, homeRegen: 0.2, // s without a hit and out of the fight, then share of the health per s
  winHeal: 0.02, // share of the health back for every creature beaten
  mortal: 'epic', // the rarest pet that can be lost
  rescue: 10, save: 2, reach: 3, // s to save it, s beside it, m that count as beside it
  savedHp: 0.35, savedSafe: 6, // share of the health after a rescue, s nothing can hurt it then
  lost: 4, // s without a word from the player's game that stop the rescue timer (a broken connection)
  rest: 240, // s a fainted pet needs
  wake: 45, wakeMin: 300, // Coins to wake it at once: s of the player's income for a full rest
  homeRest: 4, // times faster while its player is at home
  tutorialFloor: 0.25, // no pet faints before the tutorial is over
}
export const LEVELS = { max: 25, first: 40, grow: 1.28, step: 0.03, fight: 14, offline: 0.5 }

// How far things can be improved in each world (n = the newest open one). Every world opens more, so
// there is a clear shopping list per world and nobody spends everything on one thing.
export const CAPS = { drum: (n) => 2 * n + 1, upgrade: (n, max) => (max > 10 ? 4 * n + 4 : n + 2), plot: (n) => n, slot: (n) => 3 + Math.floor((n + 1) / 2) }

// --- Drum -------------------------------------------------------------------------
const DRUM_NAMES = ['Wooden', 'Leather', 'Bronze', 'Iron', 'Frost', 'Crystal', 'Spore', 'Moonlit', 'Coral', 'Pearl', 'Obsidian', 'Magma', 'Fossil', 'Jade', 'Cloud', 'Storm', 'Rune', 'Lunar', 'Golden', 'Titan', 'Dawn', 'Eternal']
const nice = (v) => {
  const step = 10 ** Math.max(1, Math.floor(Math.log10(v)) - 1)
  return Math.round(v / step) * step
}
// Prices by drum; `node tools/calibrate.mjs --write` sets them so that the last drum of a world comes after about
// four fifths of the time planned there.
const DRUM_COSTS = [0, 150000, 210000, 590000, 48000000, 160000000, 480000000, 1800000000, 5300000000, 19000000000, 71000000000, 240000000000, 580000000000, 1800000000000, 5600000000000, 17000000000000, 41000000000000, 170000000000000, 460000000000000, 1400000000000000, 4300000000000000, 6300000000000000]
export const DRUMS = DRUM_NAMES.map((name, i) => {
  const power = i ? nice(50 * 2.55 ** i) : 50
  return { name: `${name} Drum`, cost: DRUM_COSTS[i], power, teaches: Math.round(power * 1600 * (Math.max(i, 1) / 3) ** 1.25) }
})
// A boss wants what only the last drum of its world can teach.
for (const z of ZONES) BOSSES[z.id].power = z.power = Number((DRUMS[CAPS.drum(z.n) - 1].teaches * 2.2).toPrecision(2))
// `teaches`: the Power a drum can teach. Near and above it every beat (and every fight) adds less, so
// the next drum is always worth having and no amount of clicking replaces it.
export const DRUM = {
  holdEvery: 0.3, // s of drumming that a drum's `power` stands for
  cooldown: 1, // s between two beats; faster clicks do nothing
  slack: 0.25, // s a beat may reach the server early (uneven connections); it then pays that much less
  holdLate: 0.3, // s after the drum is ready that holding the button beats it
  fullAfter: 1.4, // s: a beat pays for the time since the last one, up to this
  beatWindow: 0.22, // s after the drum is ready that count as a perfect beat
  beatBonus: 0.08, // +8 %
  // Spirit: a warm drum gives everything. It cools while you play and warms up again by fighting.
  spirit: 150, // s of drumming when full
  tired: 0.35, // share of the Power on a cold drum
  warm: 3, // s of spirit per creature beaten
  rest: 0.5, // s of spirit per s of doing anything else
}

// --- Plot --------------------------------------------------------------------------
// `pen`: stored pets that live in the pen and earn all the time. `off`: share of income and
// `train`: beats of the own drum per s, both while the player is away.
export const PLOTS = [
  { name: 'Wooden Camp', cost: 0, pen: 4 },
  { name: 'Stone Camp', cost: 60000, pen: 8 },
  { name: 'Iron Camp', cost: 900000, pen: 10 },
  { name: 'Frost Camp', cost: 12000000, pen: 12 },
  { name: 'Mushroom Camp', cost: 150000000, pen: 14 },
  { name: 'Coral Camp', cost: 1800000000, pen: 16 },
  { name: 'Magma Camp', cost: 21000000000, pen: 18 },
  { name: 'Ruin Camp', cost: 250000000000, pen: 20 },
  { name: 'Sky Camp', cost: 3000000000000, pen: 22 },
  { name: 'Royal Camp', cost: 36000000000000, pen: 25 },
]
// Tuned with `npm run simulate`, so that four hours a day reach the last world on the fourth day.
const AWAY = [0.02, 0.12, 0.2, 0.28, 0.48, 0.64, 0.74, 0.76, 0.98, 1]
PLOTS.forEach((p, i) => Object.assign(p, { off: AWAY[i], train: 0.06 + i * 0.02 }))
// Away: full rate, then a reduced one, then nothing. Nothing is ever lost by being away.
export const OFFLINE = { fullHours: 10, slowRate: 0.65, capHours: 24, min: 90 }
// Rested: time away charges a bonus for the first part of the next visit.
export const RESTED = { perAway: 0.09, max: 3600, bonus: 0.5 } // s of bonus per s away, most, +50 %

// --- Upgrades shrine -----------------------------------------------------------------
export const UPGRADES = {
  fist: { name: 'Strong Fists', what: '+4% punch damage', max: 45, cost: 2000, grow: 1.85, step: 0.04, icon: 'fist' },
  pets: { name: 'Pet Training', what: '+4% pet damage', max: 45, cost: 2500, grow: 1.85, step: 0.04, icon: 'paw' },
  income: { name: 'Pet Income', what: '+8% Coins', max: 45, cost: 3000, grow: 1.85, step: 0.08, icon: 'coin' },
  punch: { name: 'Punch Speed', what: '+4% punches', max: 10, cost: 9000, grow: 7.5, step: 0.04, icon: 'glove' },
  crit: { name: 'Critical Chance', what: '+3% criticals', max: 10, cost: 12000, grow: 8, step: 0.03, icon: 'crit' },
  speed: { name: 'Walk Speed', what: '+5% speed', max: 10, cost: 6000, grow: 5, step: 0.05, icon: 'boot' },
}

// --- Shop: Coins only, never Gems or Robux --------------------------------------------
// A boost costs at least `cost`, and at least `seconds` of the player's current income.
export const SHOP = {
  power2: { name: 'Drum Fever', what: '+30% Power from the drum', minutes: 10, cost: 12000, seconds: 170, mult: 1.3, icon: 'swords' },
  coins2: { name: 'Coin Shower', what: '+30% Coins from pets', minutes: 10, cost: 25000, seconds: 145, mult: 1.3, icon: 'coin' },
  luck: { name: 'Lucky Clover', what: 'Rare creatures appear more', minutes: 10, cost: 30000, seconds: 200, icon: 'clover' },
  strong: { name: 'Mighty Fists', what: '+20% punch damage', minutes: 10, cost: 18000, seconds: 100, mult: 1.2, icon: 'fist' },
}
export const SHOP_MAX_MINUTES = 60 // boosts of one kind stack up to this

// --- Index ------------------------------------------------------------------------
// Finding all 8 of a world: more income for good, and a Mystery Soul (a random creature from the
// worlds the player has opened). Souls are only ever earned.
export const WORLD_REWARD = { income: 0.1, souls: 1 }
export const SOUL_WEIGHTS = [24, 22, 18, 16, 11, 0, 3, 1] // by place in the world

// --- Quests ------------------------------------------------------------------------
// One chain per world, in order. [what, how many, which]. `c` = place in the world (SPECIES),
// a size, a landmark (layout.js WILD.places) or nothing. Texts are made by questText (rules.js).
export const QUESTS = {
  meadow: [['catch', 2, 0], ['buy', 1], ['place', 1, 0], ['catch', 2, 1], ['drum', 60], ['beat', 6], ['catch', 1, 2], ['chest', 1], ['catch', 1, 3], ['level', 5], ['place', 1, 1], ['boss', 1]],
  canyon: [['place', 1, 0], ['catch', 3, 0], ['beat', 12], ['catch', 3, 1], ['chest', 1], ['buy', 3], ['catch', 2, 2], ['size', 2, 3], ['drum', 150], ['place', 1, 1], ['catch', 2, 3], ['boss', 1]],
  peaks: [['catch', 4, 0], ['place', 1, 0], ['beat', 20], ['catch', 3, 2], ['buy', 4], ['chest', 2], ['crit', 60], ['catch', 3, 3], ['place', 1, 1], ['level', 10], ['size', 3, 3], ['boss', 1]],
  hollow: [['place', 1, 0], ['catch', 6, 1], ['chest', 3], ['drum', 300], ['beat', 45], ['catch', 5, 3], ['place', 1, 1], ['buy', 5], ['size', 6, 3], ['catch', 3, 4], ['place', 1, 2], ['boss', 1]],
  ocean: [['catch', 9, 0], ['beat', 70], ['place', 1, 0], ['catch', 8, 2], ['crit', 200], ['chest', 4], ['buy', 6], ['place', 1, 1], ['level', 14], ['catch', 8, 3], ['place', 1, 2], ['boss', 1]],
  volcano: [['place', 1, 0], ['beat', 100], ['catch', 12, 1], ['drum', 700], ['chest', 5], ['catch', 10, 2], ['size', 14, 3], ['place', 1, 1], ['buy', 7], ['catch', 5, 4], ['place', 1, 2], ['boss', 1]],
  jungle: [['catch', 16, 0], ['place', 1, 0], ['beat', 150], ['crit', 600], ['catch', 14, 3], ['chest', 8], ['place', 1, 1], ['level', 18], ['buy', 7], ['size', 4, 4], ['place', 1, 2], ['boss', 1]],
  isles: [['place', 1, 0], ['catch', 25, 1], ['beat', 250], ['chest', 12], ['drum', 1600], ['place', 1, 1], ['catch', 20, 2], ['buy', 8], ['size', 30, 3], ['catch', 12, 4], ['place', 1, 2], ['boss', 1]],
  sanctum: [['catch', 30, 0], ['place', 1, 0], ['beat', 350], ['crit', 1600], ['catch', 25, 3], ['chest', 16], ['place', 1, 1], ['buy', 8], ['size', 11, 4], ['level', 22], ['place', 1, 2], ['boss', 1]],
  godfall: [['place', 1, 0], ['beat', 400], ['catch', 30, 2], ['chest', 16], ['place', 1, 1], ['drum', 2450], ['catch', 30, 3], ['size', 14, 4], ['buy', 8], ['catch', 20, 4], ['place', 1, 2], ['boss', 1]],
}
// Quest n of a chain pays seconds of the player's income and of drumming; the 6th and the last
// also give a Mystery Soul.
export const QUEST_REWARD = { coins: 60, more: 10, drum: 20, soulAt: [5, 11], minCoins: 1500 }
export const DAILY = {
  list: [['beat', 15], ['catch', 8], ['drum', 75], ['chest', 1], ['buy', 2], ['crit', 25], ['boss', 1], ['size', 1, 3]],
  count: 3, coins: 240, drum: 40, minCoins: 3000, rerolls: 1,
}
// The hunting bounty: always there, in the newest world, over and over.
export const BOUNTY = { count: 30, coins: 35, drum: 10, minCoins: 1000 }
// Seven days; missing one only pauses the track.
export const GIFTS = [{ coins: 120 }, { drum: 60 }, { coins: 240 }, { boost: 'luck', minutes: 15 }, { drum: 150 }, { coins: 480 }, { souls: 1 }]
export const GIFT_MIN = 2000 // Coins a coin gift is at least worth

// --- Treasure: a chest that appears near the player's way for a while --------------------------
export const TREASURE = { every: [260, 480], stay: 100, coins: 45, drum: 12, minCoins: 600, reach: 3.2 }

// --- Day and night ------------------------------------------------------------------
export const DAY = { day: 240, night: 90, rareNight: 3, rareLuck: 2.5 } // s, and multipliers on rare odds

// --- Tutorial ------------------------------------------------------------------------
export const TUTORIAL = {
  steps: {
    1: { text: 'Punch the creature!', icon: 'fist', color: '#f08a24' },
    2: { text: 'Summon it!', icon: 'sparkle', color: '#45b649' },
    3: { text: 'Catch another one!', icon: 'paw', color: '#2f9bd8' },
    4: { text: 'Go home!', icon: 'tent', color: '#2f6fd0' },
    5: { text: 'Beat the drum!', icon: 'drum', color: '#e04a3a' },
    6: { text: 'Go back to the Meadow!', icon: 'flower', color: '#45b649' },
  },
  done: 7,
  drumPower: 1000, // Power to gain in step 5
  goals: 7, // from this step the goal tracker, quests and treasure begin
}

// --- Bloxity events (section "Events and knobs"): every earned reward goes through reward() in rules.js
export const KNOBS = [
  { key: 'coinsMultiplier', kind: 'multiplier', group: 'reward', role: 'coins', label: 'Coins', describe: 'Multiplies every Coin pets, bosses and rewards give.', min: 1, max: 3, step: 0.5, tags: ['generous', 'any', 'weekend'], visible: true },
  { key: 'powerMultiplier', kind: 'multiplier', group: 'reward', label: 'Drum Power', describe: 'Multiplies the Power each drum beat gives.', min: 1, max: 3, step: 0.5, tags: ['generous', 'any', 'weekend'], visible: true },
  { key: 'rareMultiplier', kind: 'multiplier', group: 'spawn', role: 'bonusSpawn', label: 'Rare Creatures', describe: 'Makes rare creatures appear more often.', min: 1, max: 5, step: 1, tags: ['generous', 'any'], visible: true },
  { key: 'moveSpeed', kind: 'number', group: 'rules', role: 'moveSpeed', label: 'Run Speed', describe: 'How fast players run.', min: 0.8, max: 1.5, step: 0.1, default: 1, tags: ['chaotic', 'any'], visible: true },
  { key: 'jumpPower', kind: 'number', group: 'rules', role: 'jumpPower', label: 'Jump', describe: 'How high players jump.', min: 0.8, max: 1.5, step: 0.1, default: 1, tags: ['chaotic', 'any'], visible: true },
  { key: 'gravity', kind: 'number', group: 'rules', role: 'gravity', label: 'Gravity', describe: 'How strongly players fall; lower feels floaty.', min: 0.5, max: 1, step: 0.1, default: 1, tags: ['chaotic'], visible: true },
  { key: 'timeOfDay', kind: 'choice', group: 'look', role: 'timeOfDay', label: 'Time of day', describe: 'Keeps the sky at night, or lets the normal day and night cycle run.', choices: ['day', 'night'], default: 'day', tags: ['spooky', 'cozy', 'halloween'] },
  { key: 'weather', kind: 'choice', group: 'look', role: 'weather', label: 'Weather', describe: 'Particles drifting around the player.', choices: ['none', 'snow', 'leaves', 'confetti', 'petals', 'embers'], default: 'none', tags: ['winter', 'autumn', 'festive'] },
]

// Video items need the owner's approval first (see BLOXITY_CODE_METADATA.md), so nothing is
// declared while `approved` is false. The revive video is on.
export const VIDEO = {
  approved: false,
  items: [
    { id: 'power-rush', name: 'Power Rush', description: '+30% drum Power for 10 minutes', videos: 1, kind: 'timed', best: false, gives: { boost: 'power2', minutes: 10 } },
    { id: 'coin-rush', name: 'Coin Rush', description: '+30% pet Coins for 10 minutes', videos: 1, kind: 'timed', best: false, gives: { boost: 'coins2', minutes: 10 } },
    { id: 'coin-chest', name: 'Coin Chest', description: '15 minutes of your income at once', videos: 2, kind: 'repeatable', best: false, gives: { incomeMinutes: 15 } },
    { id: 'sun-friend', name: 'Large Solwyrm', description: 'A Large Solwyrm joins your army', videos: 6, kind: 'permanent', best: true, gives: { pet: 'solwyrm', size: 3 } },
  ],
}
