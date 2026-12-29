// EVERY gameplay number and every display name. This file is shared by the browser and the game
// server: the server keeps a copy in its own src/shared (npm run sync:shared copies it, a server
// test fails when the two differ). Pure data, no imports, no DOM.

export const SAVE_VERSION = 1

// --- Rarities and sizes ---------------------------------------------------------
export const RARITIES = {
  common: { name: 'Common', color: '#8d93a1', light: '#e9ebee' },
  uncommon: { name: 'Uncommon', color: '#3fa34d', light: '#d6f5d3' },
  rare: { name: 'Rare', color: '#2f80ed', light: '#cfe3ff' },
  epic: { name: 'Epic', color: '#9b4dea', light: '#ead6ff' },
  legendary: { name: 'Legendary', color: '#f0a020', light: '#fff0c4' },
}
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary']

// Pets store the index into this list. `stat` scales power and income, `hp` the wild creature's health.
export const SIZES = [
  { name: 'Tiny', color: '#7be3ff', scale: 0.48, stat: 0.35, hp: 0.5, weight: 30 },
  { name: 'Small', color: '#8ff0a0', scale: 0.67, stat: 0.6, hp: 0.75, weight: 30 },
  { name: 'Medium', color: '#ffffff', scale: 0.86, stat: 1, hp: 1, weight: 26 },
  { name: 'Large', color: '#ffc46b', scale: 1.2, stat: 1.8, hp: 1.7, weight: 11 },
  { name: 'Huge', color: '#ff7a7a', scale: 1.6, stat: 3.5, hp: 3, weight: 3 },
]

// --- Species. Rename anything here; ids are permanent (they are in saves) ----------
// hp / power / income are for a Medium one. `bands`: spawn weight near / middle / far in its zone.
// `dmg`: health a wild one takes from the player per hit (of PLAYER.hp).
export const SPECIES = {
  budling: { name: 'Budling', zone: 'meadow', rarity: 'common', hp: 62, power: 145, income: 70, dmg: 4, every: 2.2, bands: [70, 25, 8] },
  sparkfang: { name: 'Sparkfang', zone: 'meadow', rarity: 'common', hp: 150, power: 240, income: 95, dmg: 6, every: 1.8, bands: [30, 38, 20] },
  shroomp: { name: 'Shroomp', zone: 'meadow', rarity: 'uncommon', hp: 420, power: 420, income: 140, dmg: 7, every: 2.4, bands: [0, 24, 32] },
  bloomboar: { name: 'Bloomboar', zone: 'meadow', rarity: 'uncommon', hp: 900, power: 640, income: 200, dmg: 10, every: 2.6, bands: [0, 13, 34] },
  solwyrm: { name: 'Solwyrm', zone: 'meadow', rarity: 'rare', hp: 2400, power: 1300, income: 460, dmg: 9, every: 2, bands: [0, 1.5, 7], shy: true },

  prickle: { name: 'Prickle', zone: 'canyon', rarity: 'common', hp: 7000, power: 2600, income: 1500, dmg: 8, every: 2.2, bands: [65, 28, 10] },
  sandscoot: { name: 'Sandscoot', zone: 'canyon', rarity: 'uncommon', hp: 14000, power: 4300, income: 2400, dmg: 10, every: 1.9, bands: [35, 40, 28] },
  geodillo: { name: 'Geodillo', zone: 'canyon', rarity: 'rare', hp: 38000, power: 8200, income: 4600, dmg: 13, every: 2.5, bands: [0, 26, 42] },
  emberkit: { name: 'Emberkit', zone: 'canyon', rarity: 'epic', hp: 90000, power: 19000, income: 11000, dmg: 14, every: 1.7, bands: [0, 2.5, 9], shy: true },
}
export const SPECIES_IDS = Object.keys(SPECIES)
export const RARE_FROM = 2 // rarity index from which night and luck raise the odds

// --- Zones -----------------------------------------------------------------------
export const ZONES = [
  { id: 'meadow', n: 1, name: 'Meadow', color: '#6fdc5a', power: 0 },
  { id: 'canyon', n: 2, name: 'Canyon', color: '#f2b134', power: 60000, needs: 'meadow' },
  { id: 'peaks', n: 3, name: 'Peaks', color: '#7cc4ff', needs: 'canyon', soon: true },
  { id: 'hollow', n: 4, name: 'Hollow', color: '#b07be8', needs: 'peaks', soon: true },
  { id: 'ocean', n: 5, name: 'Ocean', color: '#58d6e8', needs: 'hollow', soon: true },
  { id: 'z6', n: 6, name: '???', color: '#ff7a5c', needs: 'ocean', soon: true },
  { id: 'z7', n: 7, name: '???', color: '#ff7a5c', needs: 'z6', soon: true },
  { id: 'z8', n: 8, name: '???', color: '#ff7a5c', needs: 'z7', soon: true },
  { id: 'sanctum', n: 9, name: 'Sanctum', color: '#e9e2ff', needs: 'z8', soon: true },
  { id: 'godfall', n: 10, name: 'Godfall', color: '#ff5d6c', needs: 'sanctum', soon: true },
]
export const zoneById = (id) => ZONES.find((z) => z.id === id)

// --- Bosses (shared by everyone in the zone) -----------------------------------------
// attacks: windup = s the red warning is shown before it lands. dmg is of PLAYER.hp.
export const BOSSES = {
  meadow: {
    name: 'Elder Mossgolem', zone: 'meadow', power: 40000, hp: 34000, coins: 120000, firstCoins: 250000, respawn: 45,
    speed: 2.4, rest: 1.7,
    attacks: [
      { kind: 'slam', windup: 1.35, r: 9, dmg: 34 },
      { kind: 'rocks', windup: 1.5, r: 3.6, dmg: 26, count: 3 },
      { kind: 'line', windup: 1.25, len: 27, w: 5.5, dmg: 30 },
    ],
  },
  canyon: {
    name: 'Dune Tyrant', zone: 'canyon', power: 900000, hp: 1100000, coins: 6000000, firstCoins: 12000000, respawn: 60,
    speed: 3.4, rest: 1.35,
    attacks: [
      { kind: 'slam', windup: 1.15, r: 10, dmg: 38 },
      { kind: 'rocks', windup: 1.3, r: 4, dmg: 30, count: 5 },
      { kind: 'line', windup: 1.05, len: 32, w: 6, dmg: 36 },
    ],
  },
}
export const BOSS_RULES = { minShare: 0.01, resetAfter: 12, restAfterHit: 0.6 }

// --- Player and combat --------------------------------------------------------------
export const PLAYER = {
  hp: 100,
  regen: 9, // per s
  regenDelay: 4, // s without being hit
  reviveSafe: 4, // s nothing can hurt you after a respawn or revive
  speed: 10, // m/s before upgrades
  tutorialFloor: 25, // health never drops below this in tutorial steps 1-3
}
export const COMBAT = {
  base: 10, // punch damage at 0 Power
  powerUnit: 250, // damage = base * (1 + power / powerUnit) ^ powerCurve
  powerCurve: 0.62,
  punchEvery: 0.36, // s between punches before upgrades
  combo: [1, 1, 1.6], // damage of the three hits
  comboWindow: 1.1, // s
  crit: 0.05,
  critMult: 2,
  range: 3.4, // m from the creature's edge
  petDamage: 0.05, // of the pet's power per hit
  petEvery: 1.1, // s
  leash: 9, // m a creature may leave its home
  defeatedFor: 30, // s it stays summonable
  respawn: [9, 16], // s
  releaseCoins: 0.7, // seconds of the creature's own income
}

// --- Army --------------------------------------------------------------------------
export const ARMY = {
  startSlots: 2,
  slotCosts: [10000, 90000, 600000, 5000000, 45000000, 400000000], // 3rd slot, 4th slot, ...
  storageMax: 200,
  sellSeconds: 34, // a pet sells for this many seconds of its income
}

// --- Drum -------------------------------------------------------------------------
export const DRUMS = [
  { name: 'Wooden Drum', cost: 0, power: 50 },
  { name: 'Leather Drum', cost: 150000, power: 160 },
  { name: 'Bronze Drum', cost: 1800000, power: 550 },
  { name: 'Crystal Drum', cost: 22000000, power: 2000 },
  { name: 'Royal Drum', cost: 300000000, power: 8000 },
  { name: 'Storm Drum', cost: 4500000000, power: 35000 },
]
export const DRUM = {
  holdEvery: 0.3, // s per beat while holding
  maxRate: 8, // beats/s the server accepts
  beat: 0.5, // s, the glowing ring's pulse
  beatWindow: 0.1, // s either side counts as on the beat
  beatBonus: 0.5, // +50 %
}

// --- Plot --------------------------------------------------------------------------
// `pen`: stored pets that live in the pen and earn all the time.
export const PLOTS = [
  { name: 'Wooden Camp', cost: 0, pen: 4 },
  { name: 'Stone Camp', cost: 60000, pen: 8 },
  { name: 'Iron Camp', cost: 900000, pen: 12 },
  { name: 'Crystal Camp', cost: 14000000, pen: 18 },
  { name: 'Royal Camp', cost: 220000000, pen: 25 },
]
export const OFFLINE = { rate: 0.4, capHours: 4, min: 90 } // share of income, longest time paid, s before it counts

// --- Upgrades shrine -----------------------------------------------------------------
export const UPGRADES = {
  speed: { name: 'Walk Speed', what: '+6% speed', max: 10, cost: 6000, grow: 2.7, step: 0.06 },
  punch: { name: 'Punch Speed', what: '+7% punches', max: 10, cost: 9000, grow: 2.9, step: 0.07 },
  crit: { name: 'Critical Chance', what: '+3% criticals', max: 10, cost: 12000, grow: 2.8, step: 0.03 },
  income: { name: 'Pet Income', what: '+12% Coins', max: 15, cost: 15000, grow: 2.6, step: 0.12 },
}

// --- Shop: Coins only, never Gems or Robux --------------------------------------------
// A boost costs at least `cost`, and at least `seconds` of the player's current income.
export const SHOP = {
  power2: { name: 'Double Power', what: 'x2 Power from the drum', minutes: 10, cost: 12000, seconds: 210, icon: 'swords' },
  coins2: { name: 'Double Coins', what: 'x2 Coins from pets', minutes: 10, cost: 25000, seconds: 420, icon: 'coin' },
  luck: { name: 'Lucky Clover', what: 'Rare creatures appear more', minutes: 10, cost: 30000, seconds: 300, icon: 'clover' },
  strong: { name: 'Mighty Fists', what: '+50% punch damage', minutes: 10, cost: 18000, seconds: 240, icon: 'fist' },
}
export const SHOP_MAX_MINUTES = 60 // boosts of one kind stack up to this

// --- Index ------------------------------------------------------------------------
export const INDEX_REWARDS = [
  { found: 3, coins: 2500 },
  { found: 6, coins: 12000 },
  { found: 10, coins: 50000 },
  { found: 16, coins: 250000 },
  { found: 24, coins: 1500000 },
  { found: 34, coins: 12000000 },
  { found: 45, coins: 80000000 },
]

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
    { id: 'power-rush', name: 'Power Rush', description: 'Double drum Power for 10 minutes', videos: 1, kind: 'timed', best: false, gives: { boost: 'power2', minutes: 10 } },
    { id: 'coin-rush', name: 'Coin Rush', description: 'Double pet Coins for 10 minutes', videos: 1, kind: 'timed', best: false, gives: { boost: 'coins2', minutes: 10 } },
    { id: 'coin-chest', name: 'Coin Chest', description: '15 minutes of your income at once', videos: 2, kind: 'repeatable', best: false, gives: { incomeMinutes: 15 } },
    { id: 'sun-friend', name: 'Large Solwyrm', description: 'A Large Solwyrm joins your army', videos: 6, kind: 'permanent', best: true, gives: { pet: 'solwyrm', size: 3 } },
  ],
}
