// The authoritative game: every rule that touches Coins, Power, pets, bosses, unlocks and the
// tutorial. The game server runs one per room; without a server (offline play) the browser runs
// the same class for its one player. Clients only send requests; everything is checked here.
//
// out(playerId, type, data) sends to one player, out(null, type, data, zone) to everyone in a zone.
import { ARMY, BANNER_FROM, BOSSES, BOSS_RULES, BOUNTY, COMBAT, DAILY, DAY, DRUM, DRUMS, KNOBS, LEVELS, OFFLINE, PET, PITY, PLAYER, PLOTS, QUESTS, RARE_SLOT, RARITY_ORDER, SHOP, SHOP_MAX_MINUTES, SPECIES, STARS, TREASURE, TUTORIAL, UPGRADES, WORLD_REWARD, ZONES, bossSpecies, zoneById } from './balance.js'
import { BOSS_CARD, HUB, PLOT, PLOT_COUNT, PLOT_SPOTS, WILD, boundsOk, insidePlot, padOf, plotToWorld } from './layout.js'
import * as R from './rules.js'

const defaults = () => Object.fromEntries(KNOBS.map((k) => [k.key, k.default ?? (k.kind === 'multiplier' ? 1 : null)]))
const finite = (v) => typeof v === 'number' && Number.isFinite(v)
const TELEPORT_SLACK = 5 // m of movement always allowed (lag bursts)

export class GameWorld {
  constructor(out, { now = Date.now, rand = Math.random } = {}) {
    this.out = out
    this.clock = now
    this.rand = rand
    this.players = new Map()
    this.knobs = defaults()
    this.bosses = {}
    for (const [zone, def] of Object.entries(BOSSES)) this.bosses[zone] = this.freshBoss(zone, def)
    this.last = now()
  }

  // --- Joining and leaving ----------------------------------------------------------
  freePlot() {
    const taken = new Set([...this.players.values()].map((s) => s.plot))
    for (let i = 0; i < PLOT_COUNT; i++) if (!taken.has(i)) return i
    return -1
  }

  // profile: a loadProfile() result. Returns the session, or null when every plot is taken.
  join(id, name, profile) {
    const plot = this.freePlot()
    if (plot < 0) return null
    const now = this.clock()
    const s = {
      id, name, p: profile, plot, zone: 'meadow', x: 0, z: 0, y: 0, yaw: Math.PI, speed: 0,
      hp: PLAYER.hp, hurtAt: 0, safeUntil: 0, down: false,
      wild: new Map(), target: null, targetUntil: 0, petAt: [], poseAt: now, budget: TELEPORT_SLACK,
      seed: Math.floor(this.rand() * 2 ** 31), punches: 0, swings: 0, punchTokens: 2, punchAt: now, combo: 0, comboAt: 0,
      beatAt: 0, drumClient: 0, beats: 0, home: false, dirty: new Set(), joinedAt: now,
      memo: new Map(), // zone -> its wild creatures while the player is elsewhere
      hurt: new Map(), // pet id -> { hp, at, rest, fall, save, x, z, safe }: only pets below full health
      heardAt: now, // the last message of this player's game
      fainted: 0, // changes whenever a pet faints or wakes
      sum: null, // cached income of the pen and the active pets
      chest: null, chestAt: now + TREASURE.every[0] * 500, xpAt: now,
    }
    this.players.set(id, s)

    // Away: the camp worked at its own rate, pets learned, and rested time was charged. All from the
    // server's clock and the last time this account was seen, so rejoining or a changed clock gives nothing.
    let offline = null
    const away = profile.lastSeen ? Math.max(0, (now - profile.lastSeen) / 1000) : 0
    if (away > OFFLINE.min && profile.pets.length) {
      const g = R.awayGain(profile, away)
      const best = R.pennedPets(profile).concat(R.activePets(profile))
      let levels = 0
      for (const pet of best) {
        const was = R.petLevel(pet)
        pet.x = (pet.x ?? 0) + g.xp
        levels += R.petLevel(pet) - was
      }
      profile.rested = R.restedFor(profile, away)
      profile.spirit = DRUM.spirit
      const coins = g.coins >= 1 ? R.reward(profile, 'coins', g.coins, this.knobs) : 0
      const power = g.power >= 1 ? R.reward(profile, 'power', g.power, this.knobs) : 0
      if (coins || power) offline = { secs: Math.floor(away), coins, power, levels, rested: Math.round(profile.rested), full: g.paid >= OFFLINE.fullHours * 3600 }
    }
    profile.lastSeen = now
    // New players start at their first creature, everyone else at home.
    this.place(s, profile.tut <= 3 ? 'meadow' : 'hub')
    if (profile.tut === 4) this.setTut(s, 5)
    this.newDay(s, now)
    for (const zone of profile.zones) this.settle(s, zone)
    s.dirty.clear()
    s.unsaved = true
    this.welcome(s, offline)
    return s
  }
  // Everything a client needs to draw its world. Also sent again after a lost connection.
  welcome(s, offline = null) {
    this.out(s.id, 'welcome', { id: s.id, plot: s.plot, seed: s.seed, punches: s.punches, now: this.clock(), profile: s.p, hp: s.hp, down: s.down, army: this.armyView(s), knobs: this.knobs, at: this.spotOf(s), wild: this.wildList(s), boss: this.bossView(s.zone), chest: this.chestView(s), offline })
  }
  welcomeBack(id) {
    const s = this.players.get(id)
    if (s) this.welcome(s)
  }

  // One verified video toward an item. Reaching the count gives it and starts over, in one change.
  countVideo(id, item, videos) {
    const s = this.players.get(id)
    if (!s || !item) return
    const p = s.p
    p.video[item.id] = (p.video[item.id] ?? 0) + 1
    if (p.video[item.id] >= videos) {
      p.video[item.id] = 0
      const g = item.gives
      if (g.boost) {
        p.boosts[g.boost] = Math.max(this.clock(), p.boosts[g.boost] ?? 0) + g.minutes * 60000
        s.dirty.add('boosts')
      }
      if (g.incomeMinutes) this.earn(s, Math.max(5000, R.fullIncome(p) * g.incomeMinutes * 60))
      // With a full storage its price is paid out instead.
      if (g.pet && !this.addPet(s, g.pet, g.size)) this.earn(s, R.petPrice({ s: g.pet, z: g.size, x: 0 }))
      this.out(s.id, 'bought', { what: 'video', name: item.name })
    }
    s.dirty.add('video')
    this.flush(s)
  }

  leave(id) {
    const s = this.players.get(id)
    if (!s) return
    this.takeCard(s)
    s.p.lastSeen = this.clock()
    this.players.delete(id)
  }

  chestView(s) {
    return s.chest && { x: s.chest.x, z: s.chest.z, secs: (s.chest.until - this.clock()) / 1000 }
  }
  spotOf(s) {
    return { zone: s.zone, x: s.x, z: s.z, yaw: s.yaw }
  }

  // spot: where to stand in a wild zone (default: its arrival point).
  place(s, zone, spot = null) {
    let at
    if (zone === 'hub') {
      const w = plotToWorld(s.plot, PLOT.arrive.x, PLOT.arrive.z)
      at = { x: w.x, z: w.z, yaw: PLOT_SPOTS[s.plot].yaw + Math.PI } // facing the drum
    } else at = spot ?? WILD[zone].spawn
    const now = this.clock()
    if (s.zone !== zone) {
      this.takeCard(s)
      if (s.wild.size) s.memo.set(s.zone, s.wild)
      s.wild = s.memo.get(zone) ?? new Map()
      s.chest = null
      s.chestAt = Math.max(s.chestAt, now + 40000)
    }
    s.zone = zone
    s.x = at.x
    s.y = 0
    s.z = at.z
    s.yaw = at.yaw
    s.poseAt = now
    s.budget = TELEPORT_SLACK
    s.target = null
    s.home = zone === 'hub'
    // The same creatures wait as before, so travelling back and forth never rerolls them.
    if (zone !== 'hub') WILD[zone].spawns.forEach((_, i) => {
      const w = s.wild.get(i)
      if (!w || (w.state !== 'wild' && now >= w.until) || s.p.tut <= 3) this.spawn(s, i)
      else if (w.state === 'wild') {
        w.hp = w.max
        w.hitAt = 0
      }
    })
  }

  // --- Wild creatures (each player has their own) -----------------------------------------
  rareMult(p, now) {
    const night = R.dayPhase(now).night || this.knobs.timeOfDay === 'night'
    return (night ? DAY.rareNight : 1) * (R.boosted(p, 'luck', now) ? DAY.rareLuck : 1) * (this.knobs.rareMultiplier ?? 1)
  }

  spawn(s, i) {
    const [x, z, band] = WILD[s.zone].spawns[i]
    const luck = s.p.pity[s.zone]
    const due = band === 2 && luck ? [7, 6, RARE_SLOT].find((k) => luck[k] >= PITY[k]) : null
    let roll = R.rollWild(s.zone, band, this.rand, this.rareMult(s.p, this.clock()), due)
    // The tutorial's first two targets are always an easy Budling.
    if (s.p.tut <= 3 && s.zone === 'meadow') {
      if (i === 0) roll = { s: 'budling', z: s.p.tut === 3 ? 1 : 2 }
      else if (i === 1) roll = { s: 'budling', z: 1 }
      else if (i === 2) roll = { s: 'sparkfang', z: 0 }
    }
    const slot = SPECIES[roll.s].slot
    if (luck && slot >= RARE_SLOT) {
      luck[slot] = 0
      s.dirty.add('pity')
    }
    const max = R.wildHp(roll.s, roll.z, roll.g)
    const w = { i, s: roll.s, z: roll.z, g: roll.g ?? 0, x, zz: z, hp: max, max, state: 'wild', until: 0, hitAt: 0, n: (s.wild.get(i)?.n ?? 0) + 1 }
    s.wild.set(i, w)
    return w
  }
  wildView = (w) => ({ i: w.i, s: w.s, z: w.z, g: w.g, x: w.x, zz: w.zz, hp: w.hp, max: w.max, st: w.state, n: w.n, secs: w.state === 'defeated' ? (w.until - this.clock()) / 1000 : 0 })
  wildList(s) {
    return [...s.wild.values()].filter((w) => w.state !== 'gone').map(this.wildView)
  }

  // --- Requests ---------------------------------------------------------------------
  handle(id, type, msg) {
    const s = this.players.get(id)
    const fn = Object.hasOwn(ACTIONS, type) ? ACTIONS[type] : null // never 'constructor' and the like
    if (!s || !fn) return
    s.heardAt = this.clock()
    const why = fn.call(this, s, msg && typeof msg === 'object' ? msg : {})
    if (typeof why === 'string') this.out(id, 'no', { type, why })
    this.flush(s)
  }

  // Sends the changed top-level fields of the profile to its owner.
  flush(s) {
    if (!s.dirty.size) return
    const patch = {}
    for (const k of s.dirty) patch[k] = s.p[k]
    if ('pets' in patch || 'active' in patch || 'plot' in patch) s.sum = null
    s.dirty.clear()
    s.unsaved = true
    this.out(s.id, 'profile', patch)
  }

  pay(s, cost) {
    if (!(cost >= 0) || s.p.coins < cost) return false
    s.p.coins -= cost
    s.dirty.add('coins')
    return true
  }
  earn(s, coins) {
    const n = R.reward(s.p, 'coins', coins, this.knobs)
    s.dirty.add('coins')
    return n
  }

  setTut(s, step) {
    if (s.p.tut >= TUTORIAL.done) return
    s.p.tut = step
    if (step === 5) s.p.tutPower = 0
    s.dirty.add('tut').add('tutPower')
  }

  addPet(s, species, size, golden = 0) {
    const p = s.p
    if (p.pets.length >= ARMY.storageMax) return null
    const pet = { id: p.nextPet++, s: species, z: size, x: 0, ...(golden ? { g: 1 } : {}) }
    p.pets.push(pet)
    const active = p.active.length < p.slots
    if (active) p.active.push(pet.id)
    const isNew = !p.index[species]
    if (isNew) p.index[species] = 1
    const bits = (1 << size) | (golden ? 32 : 0)
    const newSize = ((p.sizes[species] ?? 0) & bits) !== bits
    p.sizes[species] = (p.sizes[species] ?? 0) | bits
    s.dirty.add('pets').add('active').add('index').add('sizes').add('nextPet')
    return { pet, active, isNew, newSize }
  }
  // Every summoned creature counts for quests, however it came.
  summoned(s, pet) {
    this.note(s, 'catch', 1, SPECIES[pet.s].slot, SPECIES[pet.s].zone)
    this.note(s, 'size', 1, pet.z)
  }

  // --- Quests, daily quests -------------------------------------------------------------
  // Something happened. arg: which (place in the world, size, landmark). World quests only listen to
  // their own world; drumming, buying and levels count for every open chain.
  note(s, type, n = 1, arg, zone = s.zone) {
    const p = s.p
    if (p.tut < TUTORIAL.goals && !(p.tut >= 3 && type === 'catch')) return
    const anywhere = type === 'drum' || type === 'buy' || type === 'level'
    for (const z of p.zones) {
      if (!anywhere && z !== zone) continue
      const q = R.questOf(p, z)
      if (!q || q[0] !== type) continue
      if (type === 'size' ? arg < q[2] : q[2] !== undefined && q[2] !== arg) continue
      const st = (p.quests[z] ??= { n: 0, c: 0 })
      st.c = type === 'level' ? Math.max(st.c, n) : st.c + n
      s.dirty.add('quests')
      this.settle(s, z)
    }
    if (type === 'beat' && zone === R.topZone(p).id && (s.dirty.add('bounty'), ++p.bounty >= BOUNTY.count)) {
      p.bounty = 0
      this.out(s.id, 'questDone', { bounty: true, text: `Beat ${BOUNTY.count} creatures`, ...this.pack(s, R.bountyReward(p)) })
    }
    for (const d of p.daily.list) {
      const q = DAILY.list[d.q]
      if (d.done || q[0] !== type || (type === 'size' && arg < q[2])) continue
      d.c = Math.min(q[1], d.c + n)
      s.dirty.add('daily')
      if (d.c < q[1]) continue
      d.done = true
      const r = R.dailyReward(p)
      this.out(s.id, 'questDone', { daily: true, text: R.questText(q), ...this.pack(s, r) })
    }
  }
  // Finishes every quest of a chain that is complete, also ones done before they were asked for.
  settle(s, zone) {
    const p = s.p
    if (p.tut < TUTORIAL.goals) return
    for (let q = R.questOf(p, zone); q; q = R.questOf(p, zone)) {
      const st = (p.quests[zone] ??= { n: 0, c: 0 })
      if (q[0] === 'level') st.c = Math.max(st.c, ...p.pets.map(R.petLevel))
      else if (q[0] === 'place' && p.places.includes(`${zone}:${q[2]}`)) st.c = 1
      else if (q[0] === 'boss' && p.wins[zone]) st.c = 1
      if (st.c < q[1]) return
      const r = R.questReward(p, st.n)
      st.n++
      st.c = 0
      s.dirty.add('quests')
      this.out(s.id, 'questDone', { zone, n: st.n, of: QUESTS[zone].length, text: R.questText(q, zone), ...this.pack(s, r) })
    }
  }
  // Hands over a bundle; returns what was really given.
  pack(s, r) {
    const out = { coins: 0, power: 0, souls: 0 }
    if (r.coins) out.coins = this.earn(s, r.coins)
    if (r.power) {
      out.power = R.reward(s.p, 'power', r.power, this.knobs)
      s.dirty.add('power')
    }
    if (r.souls) {
      s.p.souls += out.souls = r.souls
      s.dirty.add('souls')
    }
    return out
  }
  newDay(s, now) {
    const day = R.dayOf(now)
    const d = s.p.daily
    if (d.day >= day || s.p.tut < TUTORIAL.goals) return // never backwards, whatever the clock does
    s.p.daily = { day, rerolls: DAILY.rerolls, list: [] }
    for (let i = 0; i < DAILY.count; i++) s.p.daily.list.push(this.rollDaily(s))
    s.dirty.add('daily')
  }
  rollDaily(s) {
    const have = s.p.daily.list.map((d) => d.q)
    const fit = DAILY.list.map((_, i) => i).filter((i) => !have.includes(i) && (DAILY.list[i][0] !== 'boss' || Object.keys(s.p.wins).length))
    return { q: fit[Math.floor(this.rand() * fit.length)], c: 0, done: false }
  }

  // Damage on a wild creature or the boss. Returns the new health.
  hurtWild(s, w, dmg, now) {
    w.hp = Math.max(0, w.hp - dmg)
    if (w.hp <= 0) {
      w.state = 'defeated'
      w.until = now + COMBAT.defeatedFor * 1000
      s.target = null
      if (s.p.tut === 1) this.setTut(s, 2)
      s.hp = Math.min(PLAYER.hp, s.hp + PLAYER.winHeal)
      this.out(s.id, 'hp', { hp: s.hp })
      for (const pet of R.activePets(s.p)) this.healPet(s, pet, PET.winHeal)
      const power = R.reward(s.p, 'power', R.wildPower(s.p, w), this.knobs)
      s.p.spirit = Math.min(DRUM.spirit, s.p.spirit + DRUM.warm)
      const luck = (s.p.pity[s.zone] ??= { 4: 0, 6: 0, 7: 0 })
      for (const k in luck) luck[k]++
      s.dirty.add('power').add('spirit').add('pity')
      this.out(s.id, 'defeated', { i: w.i, secs: COMBAT.defeatedFor, power })
      this.learn(s, R.activePets(s.p), LEVELS.fight)
      this.note(s, 'beat')
    } else if (!w.hitAt) w.hitAt = now + SPECIES[w.s].every * 600
    return w.hp
  }

  // Pets gain experience; a new level is announced and changes what they earn.
  learn(s, pets, xp) {
    let top = 0
    for (const pet of pets) {
      const was = R.petLevel(pet)
      pet.x = (pet.x ?? 0) + xp
      const n = R.petLevel(pet)
      if (n === was) continue
      top = Math.max(top, n)
      s.dirty.add('pets')
      this.out(s.id, 'level', { id: pet.id, n })
    }
    if (top) this.note(s, 'level', top)
  }

  // --- Health of the own pets ---
  // [id, health, full health, s of rest left, s left to save it, x, z] of every pet that is not at full health.
  armyView(s) {
    return [...s.hurt].map(([id, v]) => {
      const pet = R.petById(s.p, id)
      return pet && [id, v.hp, R.petHealth(pet), v.rest, v.fall, v.x, v.z]
    }).filter(Boolean)
  }
  // Fallen or resting: it cannot fight.
  resting(s, pet) {
    const v = s.hurt.get(pet.id)
    return !!v && (v.rest > 0 || v.fall > 0)
  }
  // How much harder this world hits pets.
  wrath(s) {
    return 1 + PET.grow * (zoneById(s.zone).n - 1)
  }
  fallen(s, id = null) {
    for (const [k, v] of s.hurt) if (v.fall > 0 && (id === null || k === id)) return true
    return false
  }
  hurtPet(s, pet, dmg, now, from) {
    const max = R.petHealth(pet)
    const v = s.hurt.get(pet.id) ?? { hp: max, at: 0, rest: 0, fall: 0, save: 0, x: 0, z: 0, safe: 0 }
    if (v.rest > 0 || v.fall > 0 || now < v.safe) return
    v.hp = Math.max(s.p.tut < TUTORIAL.goals ? max * PET.tutorialFloor : 0, v.hp - dmg)
    v.at = now
    if (v.hp <= 0) {
      s.fainted++
      const others = s.p.pets.length - [...s.hurt.values()].filter((q) => q.fall > 0).length
      if (R.mortal(pet) && others > 1) {
        v.fall = PET.rescue
        v.save = 0
        Object.assign(v, this.fallSpot(s, from))
      } else v.rest = PET.rest
    }
    s.hurt.set(pet.id, v)
    this.out(s.id, 'petHp', { id: pet.id, hp: v.hp, max, rest: v.rest, fall: v.fall, x: v.x, z: v.z, hit: dmg, from })
  }
  // Where it drops: a few steps from its player, toward the fight.
  fallSpot(s, from) {
    const b = this.bosses[s.zone]
    const w = from === 'boss' ? { x: b.x, zz: b.z } : s.wild.get(from)
    const a = Math.atan2(w.x - s.x, w.zz - s.z)
    const arena = WILD[s.zone].boss
    for (let i = 0; i < 6; i++) {
      const at = a + (i % 2 ? -1 : 1) * (0.7 + this.rand() * 0.5 + i * 0.35)
      const x = s.x + Math.sin(at) * 5.5
      const z = s.z + Math.cos(at) * 5.5
      if (boundsOk(s.zone, x, z) && (from !== 'boss' || Math.hypot(x - arena.x, z - arena.z) < arena.r - 2)) return { x, z }
    }
    return { x: s.x, z: s.z }
  }
  // Every tick: fallen pets wait for their player.
  rescuePets(s, now, dt) {
    const here = now - s.heardAt < PET.lost * 1000
    for (const [id, v] of s.hurt) {
      if (!(v.fall > 0)) continue
      const pet = R.petById(s.p, id)
      const beside = here && !s.down && Math.hypot(s.x - v.x, s.z - v.z) <= PET.reach
      v.save = beside ? v.save + dt : 0
      if (v.save >= PET.save) {
        v.fall = 0
        v.hp = R.petHealth(pet) * PET.savedHp
        v.at = now
        v.safe = now + PET.savedSafe * 1000
        s.fainted++
        this.out(s.id, 'petSaved', { id })
        this.out(s.id, 'army', this.armyView(s))
      } else if (s.down || now - s.heardAt > 15000) this.faint(s, v) // nobody loses a pet while knocked out or cut off
      else if (here && !beside && (v.fall -= dt) <= 0) {
        s.hurt.delete(id)
        s.p.pets = s.p.pets.filter((x) => x !== pet)
        s.p.active = s.p.active.filter((x) => x !== id)
        s.dirty.add('pets').add('active')
        this.out(s.id, 'petLost', { id, pet })
      }
    }
  }
  faint(s, v) {
    v.fall = 0
    v.rest = PET.rest
    this.out(s.id, 'army', this.armyView(s))
  }
  healPet(s, pet, share) {
    const v = s.hurt.get(pet.id)
    if (!v || v.rest > 0 || v.fall > 0) return
    const max = R.petHealth(pet)
    v.hp += max * share
    if (v.hp >= max) s.hurt.delete(pet.id)
  }
  // Once a second: resting pets wake up, hurt ones heal once nothing hits them.
  restPets(s, now) {
    if (!s.hurt.size) return
    for (const [id, v] of s.hurt) {
      const pet = R.petById(s.p, id)
      if (!pet) s.hurt.delete(id)
      else if (v.fall > 0) continue
      else if (v.rest > 0) {
        v.rest -= s.home ? PET.homeRest : 1
        if (v.rest > 0) continue
        s.hurt.delete(id)
        s.fainted++
      } else if (s.target === null && now - v.at > PET.regenDelay * 1000) this.healPet(s, pet, s.home ? PET.homeRegen : PET.regen)
    }
    this.out(s.id, 'army', this.armyView(s))
  }

  hurtPlayer(s, dmg, now, boss = null) {
    if (s.down || now < s.safeUntil) return
    const f = boss?.fighters.get(s.id)
    if (f) f.hits++
    s.hp = Math.max(s.p.tut <= 3 ? PLAYER.tutorialFloor : 0, s.hp - dmg)
    s.hurtAt = now
    if (s.hp <= 0) {
      s.down = true
      s.target = null
      s.bossFell = !!f
      if (f) f.downs++
      if (s.p.savedRevive > 0) {
        // A revive video that was checked too late counts for this knockout.
        s.p.savedRevive--
        s.dirty.add('savedRevive')
        this.revive(s.id)
        return
      }
      this.out(s.id, 'down', { zone: s.zone })
    }
    this.out(s.id, 'hp', { hp: s.hp, hit: dmg })
  }

  // Back on their feet where they fell (after a checked revive video).
  revive(id) {
    const s = this.players.get(id)
    if (!s) return false
    if (!s.down) {
      s.p.savedRevive = Math.min(5, s.p.savedRevive + 1)
      s.dirty.add('savedRevive')
      this.flush(s)
      return false
    }
    s.down = false
    s.hp = PLAYER.hp
    s.safeUntil = this.clock() + PLAYER.reviveSafe * 1000
    this.out(s.id, 'up', { hp: s.hp, revived: true })
    return true
  }

  // --- Bosses ----------------------------------------------------------------------
  freshBoss(zone, def) {
    const at = WILD[zone].boss
    return { zone, def, hp: def.hp, max: def.hp, state: 'idle', x: at.x, z: at.z, yaw: 0, fighters: new Map(), since: 0, strong: false, tired: false, steps: [], landing: [], nextAt: 0, turn: 0, quietAt: 0, until: 0 }
  }
  bossView(zone) {
    const b = this.bosses[zone]
    return b ? { zone, hp: b.hp, max: b.max, state: b.state, x: b.x, z: b.z, yaw: b.yaw, strong: b.strong, left: b.state === 'gone' ? Math.max(0, b.until - this.clock()) / 1000 : 0 } : null
  }
  inArena(zone, slack = 0) {
    const a = WILD[zone].boss
    const out = []
    for (const s of this.players.values()) if (s.zone === zone && !s.down && Math.hypot(s.x - a.x, s.z - a.z) < a.r + slack) out.push(s)
    return out
  }
  hurtBoss(s, b, dmg, now) {
    if (b.state === 'idle') {
      b.state = 'fight'
      b.since = now
      b.nextAt = now + 1500
    }
    let f = b.fighters.get(s.id)
    if (!f) {
      b.fighters.set(s.id, (f = { dmg: 0, hits: 0, downs: 0, at: now }))
      // Every fighter after the first makes it tougher, so a crowd is a longer fight, not a free win.
      if (b.fighters.size > 1) {
        const more = b.def.hp * BOSS_RULES.perFighter
        b.hp += more
        b.max += more
      }
      this.out(null, 'boss', this.bossView(b.zone), b.zone)
    }
    b.quietAt = f.at = now
    dmg = Math.min(dmg, b.hp)
    b.hp -= dmg
    f.dmg += dmg
    if (b.hp <= 0) return this.beatBoss(b, now)
    this.out(null, 'bossHp', { hp: b.hp, by: s.id, share: f.dmg / b.max }, b.zone)
    if (!b.strong && b.hp < b.max * BOSS_RULES.phaseAt) {
      b.strong = true
      b.steps.length = b.landing.length = 0 // its roar breaks off what was coming, on every screen too
      b.nextAt = now + 1400
      this.out(null, 'boss', this.bossView(b.zone), b.zone)
    }
  }
  beatBoss(b, now) {
    b.state = 'gone'
    b.steps.length = b.landing.length = 0
    b.until = now + b.def.respawn * 1000
    this.out(null, 'boss', this.bossView(b.zone), b.zone)
    const next = ZONES.find((z) => z.needs === b.zone)
    for (const [id, f] of b.fighters) {
      const s = this.players.get(id)
      const share = f.dmg / b.max
      if (!s || share < BOSS_RULES.helpShare) continue
      // The Coins are for everyone who helped. The door, the card and the stars need a real share.
      const real = share >= BOSS_RULES.minShare - 1e-9
      const first = real && !s.p.wins[b.zone]
      const coins = this.earn(s, b.def.coins + (first ? b.def.firstCoins : 0))
      let unlocked = null
      let stars = 0
      let bonus = 0
      if (real) {
        s.p.wins[b.zone] = (s.p.wins[b.zone] ?? 0) + 1
        if (next && !s.p.zones.includes(next.id)) {
          s.p.zones.push(next.id)
          unlocked = next.id
        }
        const had = s.p.stars[b.zone] ?? 0
        const got = (f.downs ? 0 : 1) | (now - b.since < STARS.swift * 1000 ? 2 : 0) | (f.hits <= STARS.nimble ? 4 : 0)
        stars = got & ~had
        if (stars) {
          s.p.stars[b.zone] = had | got
          for (let k = stars; k; k >>= 1) if (k & 1) bonus += this.earn(s, R.starReward(s.p))
        }
        s.p.spirit = DRUM.spirit
        s.dirty.add('wins').add('zones').add('stars').add('spirit')
        this.learn(s, R.activePets(s.p), LEVELS.fight * 8)
      }
      this.out(id, 'bossWin', { zone: b.zone, coins, first, unlocked, share, real, stars, bonus, secs: Math.round((now - b.since) / 1000) })
      if (real) {
        this.note(s, 'boss', 1, undefined, b.zone)
        const species = bossSpecies(b.zone)
        if (s.zone === b.zone && (!s.p.index[species] || this.rand() < BOSS_RULES.catchAgain)) this.giveCard(s, b, species, now)
      }
      this.flush(s)
    }
    b.fighters.clear()
  }
  // The beaten boss waits for its winner like any defeated creature.
  giveCard(s, b, species, now) {
    this.takeCard(s) // an earlier one that still waits comes along now
    const z = 1 + R.pickIndex([30, 45, 20, 5], this.rand())
    const w = { i: BOSS_CARD, s: species, z, g: 0, x: b.x, zz: b.z, hp: 0, max: 1, state: 'defeated', until: now + BOSS_RULES.cardFor * 1000, hitAt: 0, n: 1 }
    s.wild.set(BOSS_CARD, w)
    this.out(s.id, 'card', this.wildView(w))
  }
  // Walking away from it (or losing the connection) summons it: nobody loses a boss that way.
  takeCard(s) {
    const w = s.wild.get(BOSS_CARD)
    if (!w) return
    s.wild.delete(BOSS_CARD)
    const got = this.addPet(s, w.s, w.z, w.g)
    if (!got) {
      // A full storage: its price is paid out instead.
      this.out(s.id, 'coins', { coins: this.earn(s, R.petPrice({ s: w.s, z: w.z, x: 0 })), why: 'full' })
      return
    }
    this.summoned(s, got.pet)
    this.out(s.id, 'joined', got)
  }

  tickBoss(b, now, dt) {
    if (b.state === 'gone') {
      if (now >= b.until) {
        this.bosses[b.zone] = this.freshBoss(b.zone, b.def)
        this.out(null, 'boss', this.bossView(b.zone), b.zone)
      }
      return
    }
    if (b.state !== 'fight') return
    const near = this.inArena(b.zone, 5)
    if (!near.length || now - b.quietAt > BOSS_RULES.resetAfter * 2500) {
      b.steps.length = b.landing.length = 0 // nothing old waits for whoever comes back
      if (now - b.quietAt > BOSS_RULES.resetAfter * 1000) {
        this.bosses[b.zone] = this.freshBoss(b.zone, b.def)
        this.out(null, 'boss', this.bossView(b.zone), b.zone)
      }
      return
    }
    // Whoever left the fight for good takes their part of its extra health along.
    if (b.fighters.size > 1) for (const [id, f] of b.fighters) {
      if (now - f.at < 30000 || b.fighters.size < 2) continue
      const s = this.players.get(id)
      if (s && near.includes(s)) continue
      const less = b.def.hp * BOSS_RULES.perFighter
      b.hp *= (b.max - less) / b.max
      b.max -= less
      b.fighters.delete(id)
      this.out(null, 'boss', this.bossView(b.zone), b.zone)
    }
    // A fight that takes too long: it recovers, faster than a player who is not ready can hurt it.
    if (now - b.since > BOSS_RULES.freshFor * 1000) {
      if (!b.tired) this.out(null, 'bossRests', { zone: b.zone }, b.zone)
      b.tired = true
      b.hp = Math.min(b.max, b.hp + b.max * BOSS_RULES.recover * dt)
    }
    for (let i = 0; i < b.landing.length; ) {
      const a = b.landing[i]
      if (now < a.at) {
        i++
        continue
      }
      b.landing.splice(i, 1)
      for (const s of near) {
        // Pets in the fight jump aside by themselves, mostly.
        if (s.target === 'boss' && !s.down) for (const pet of R.activePets(s.p)) if (this.rand() < PET.bossHit) this.hurtPet(s, pet, a.dmg * PET.boss * this.wrath(s), now, 'boss')
        if (inShape(a, s.x, s.z) && s.y < 1.6) this.hurtPlayer(s, a.dmg, now, b)
      }
      if (a.dash) {
        b.x = a.dash.x
        b.z = a.dash.z
      }
    }
    // Walks after the nearest player, then warns and strikes.
    let target = near[0]
    let best = Infinity
    for (const s of near) {
      const d = Math.hypot(s.x - b.x, s.z - b.z)
      if (d < best) {
        best = d
        target = s
      }
    }
    while (b.steps.length && now >= b.steps[0].at) this.strike(b, b.steps.shift(), near, target, now)
    if (b.steps.length || b.landing.length) return
    b.yaw = Math.atan2(target.x - b.x, target.z - b.z)
    if (best > 6) {
      const to = this.keepIn(b, b.x + Math.sin(b.yaw) * b.def.speed * dt, b.z + Math.cos(b.yaw) * b.def.speed * dt)
      if (to.free) {
        b.x = to.x
        b.z = to.z
      }
    }
    if (now >= b.nextAt) {
      const list = b.def.attacks.filter((a) => b.strong || !a.late)
      let def = list[b.turn++ % list.length]
      if (def.kind === 'slam' && best > def.r + 2) def = list[b.turn++ % list.length]
      const quick = b.strong ? BOSS_RULES.phase : { windup: 1, rest: 1 }
      const n = def.gap ? def.count : 1
      const roll = this.rand()
      for (let i = 0; i < n; i++) b.steps.push({ def, i, roll, windup: def.windup * quick.windup, at: now + i * (def.gap ?? 0) * 1000 })
      b.nextAt = now + ((n - 1) * (def.gap ?? 0) + def.windup * quick.windup + b.def.rest * quick.rest) * 1000
    } else if (Math.floor(now / 200) !== Math.floor((now - dt * 1000) / 200)) this.out(null, 'bossMove', { x: b.x, z: b.z, yaw: b.yaw, hp: b.hp }, b.zone)
  }
  // The nearest place to x, z the boss may stand on.
  keepIn(b, x, z) {
    const home = WILD[b.zone].boss
    const d = Math.hypot(x - home.x, z - home.z)
    const max = home.r - 7
    return d < max ? { x, z, free: true } : { x: home.x + ((x - home.x) / d) * max, z: home.z + ((z - home.z) / d) * max, free: false }
  }
  // One step of an attack: warned now, lands after its windup.
  strike(b, step, near, target, now) {
    const { def, i } = step
    b.yaw = Math.atan2(target.x - b.x, target.z - b.z)
    const a = { at: now + step.windup * 1000, dmg: def.dmg, shapes: SHAPES[def.kind](def, b, i, near, target, this.rand, step.roll) }
    if (def.kind === 'rampage') a.dash = this.keepIn(b, b.x + Math.sin(b.yaw) * 14, b.z + Math.cos(b.yaw) * 14)
    b.landing.push(a)
    this.out(null, 'bossAttack', { kind: def.kind, i, windup: step.windup, unique: !!def.unique, shapes: a.shapes, x: b.x, z: b.z, yaw: b.yaw }, b.zone)
  }

  // --- Clock ----------------------------------------------------------------------
  // Call about 10 times a second.
  tick() {
    const now = this.clock()
    const dt = Math.min(1, (now - this.last) / 1000)
    const second = Math.floor(now / 1000) !== Math.floor(this.last / 1000)
    this.last = now
    for (const b of Object.values(this.bosses)) this.tickBoss(b, now, dt)
    for (const s of this.players.values()) {
      this.tickPlayer(s, now, dt, second)
      this.flush(s)
    }
  }

  tickPlayer(s, now, dt, second) {
    if (second) {
      const p = s.p
      p.playtime++
      s.unsaved = true
      p.lastSeen = now
      s.home = s.zone === 'hub' && insidePlot(s.plot, s.x, s.z)
      s.sum ??= { pen: R.penRaw(p), active: R.activeRaw(p) }
      const rate = R.incomeFrom(p, s.sum.pen + (s.home ? s.sum.active : 0), now)
      if (rate > 0) this.earn(s, rate)
      if (p.rested > 0) {
        p.rested = Math.max(0, p.rested - 1)
        if (p.rested % 15 < 1) s.dirty.add('rested')
      }
      this.restPets(s, now)
      if (now - s.beatAt > (DRUM.cooldown + 1) * 1000 && p.spirit < DRUM.spirit) {
        p.spirit = Math.min(DRUM.spirit, p.spirit + DRUM.rest)
        if (s.home && Math.floor(now / 1000) % 5 === 0) s.dirty.add('spirit')
      }
      if (now - s.xpAt >= 10000) {
        s.xpAt = now
        this.learn(s, s.home ? R.pennedPets(p).concat(R.activePets(p)) : R.pennedPets(p), 10)
        this.newDay(s, now)
      }
      if (s.zone !== 'hub' && p.tut >= TUTORIAL.goals) this.look(s, now)
    }
    if (s.hurt.size) this.rescuePets(s, now, dt)
    if (!s.down && s.hp < PLAYER.hp && now - s.hurtAt > PLAYER.regenDelay * 1000) {
      const before = Math.floor(s.hp / 10)
      s.hp = Math.min(PLAYER.hp, s.hp + PLAYER.regen * dt)
      if (Math.floor(s.hp / 10) !== before) this.out(s.id, 'hp', { hp: s.hp })
    }
    if (s.zone === 'hub') return

    for (const w of s.wild.values()) {
      if (w.state === 'defeated' && now >= w.until) this.removeWild(s, w, now)
      else if (w.state === 'gone' && now >= w.until) {
        const v = this.wildView(this.spawn(s, w.i))
        this.out(s.id, 'spawn', { ...v, loud: RARITY_ORDER.indexOf(SPECIES[v.s].rarity) >= RARITY_ORDER.indexOf(BANNER_FROM) })
      }
      else if (w.state === 'wild' && w.hitAt) {
        const far = Math.hypot(s.x - w.x, s.z - w.zz) > COMBAT.leash + 5
        if (far || s.down) {
          // Out of its reach: it goes home and heals.
          w.hitAt = 0
          w.hp = w.max
          if (s.target === w.i) s.target = null
          this.out(s.id, 'wildHp', { i: w.i, hp: w.hp, calm: true })
        } else if (now >= w.hitAt) {
          w.hitAt = now + SPECIES[w.s].every * 1000
          const dmg = SPECIES[w.s].dmg * (0.75 + w.z * 0.18)
          // It strikes its player, or one of the pets that fight it.
          const pets = s.target === w.i ? R.activePets(s.p).filter((pet) => !this.resting(s, pet)) : []
          const pet = pets.length && this.rand() < PET.share ? pets[Math.floor(this.rand() * pets.length)] : null
          this.out(s.id, 'wildHit', { i: w.i, pet: pet?.id })
          if (pet) this.hurtPet(s, pet, dmg * PET.wild * this.wrath(s), now, w.i)
          else this.hurtPlayer(s, dmg, now)
        }
      }
    }

    // Active pets join whatever their player is punching, and stop soon after the last punch.
    if (s.target === null || s.down) return
    if (now > s.targetUntil) {
      s.target = null
      return
    }
    const b = this.bosses[s.zone]
    const w = s.target === 'boss' ? null : s.wild.get(s.target)
    // Against a boss they fight beside their player, never alone from a safe distance.
    const arena = WILD[s.zone].boss
    if (!w && Math.hypot(s.x - arena.x, s.z - arena.z) > arena.r + 5) {
      s.target = null
      return
    }
    if (w ? w.state !== 'wild' : b.state !== 'fight') {
      s.target = null
      return
    }
    const pets = R.activePets(s.p)
    for (let k = 0; k < pets.length; k++) {
      if (this.resting(s, pets[k]) || !(now >= (s.petAt[k] ?? 0))) continue
      s.petAt[k] = now + (COMBAT.petEvery + k * 0.07) * 1000
      const dmg = R.petDamage(s.p, pets[k]) * (w ? 1 : R.grip(s.p, s.zone))
      this.out(s.id, 'petHit', { k, i: s.target, dmg, hp: Math.max(0, (w ? w.hp : b.hp) - dmg) })
      if (w) this.hurtWild(s, w, dmg, now)
      else this.hurtBoss(s, b, dmg, now)
      if (s.target === null || b.state === 'gone') break
    }
  }

  // Landmarks found and treasure chests, once a second in a wild zone.
  look(s, now) {
    const L = WILD[s.zone]
    L.places.forEach((q, i) => {
      const key = `${s.zone}:${i}`
      if (Math.hypot(s.x - q.x, s.z - q.z) > q.r || s.p.places.includes(key)) return
      s.p.places.push(key)
      s.dirty.add('places')
      this.out(s.id, 'place', { zone: s.zone, i, ...this.pack(s, { coins: Math.max(TREASURE.minCoins, R.fullIncome(s.p) * 30) }) })
      this.note(s, 'place', 1, i)
    })
    const [from, to] = TREASURE.every
    if (s.chest) {
      if (now < s.chest.until) return
      s.chest = null
      s.chestAt = now + (from + this.rand() * (to - from)) * 1000
      this.out(s.id, 'chest', null)
    } else if (now >= s.chestAt && !s.down) {
      const near = L.treasure.filter(([x, z]) => Math.hypot(x - s.x, z - s.z) > 9).sort((a, b) => Math.hypot(a[0] - s.x, a[1] - s.z) - Math.hypot(b[0] - s.x, b[1] - s.z))
      const [x, z] = near[Math.floor(this.rand() * 3)]
      s.chest = { x, z, until: now + TREASURE.stay * 1000 }
      this.out(s.id, 'chest', { x, z, secs: TREASURE.stay })
    }
  }

  removeWild(s, w, now) {
    if (w.i === BOSS_CARD) {
      s.wild.delete(BOSS_CARD)
      this.out(s.id, 'gone', { i: w.i })
      return
    }
    const [a, b] = COMBAT.respawn
    w.state = 'gone'
    w.until = now + (s.p.tut <= 3 ? 1.5 : a + this.rand() * (b - a)) * 1000
    this.out(s.id, 'gone', { i: w.i })
    // The tutorial never waits for a creature that left.
    if (s.p.tut === 2) this.setTut(s, 1)
  }

  setKnobs(values) {
    this.knobs = { ...defaults(), ...values }
    for (const s of this.players.values()) this.out(s.id, 'knobs', this.knobs)
  }
}

// The shapes of every kind of boss attack. t: 'disc' x z r | 'ring' x z r0 r | 'line' x z yaw len w |
// 'cone' x z yaw r arc (half angle). i = the step of an attack that comes in several.
const TAU = Math.PI * 2
const disc = (x, z, r) => ({ t: 'disc', x, z, r })
const line = (x, z, yaw, len, w) => ({ t: 'line', x, z, yaw, len, w })
export const SHAPES = {
  slam: (d, b) => [disc(b.x, b.z, d.r)],
  rocks: (d, b, i, near, target, rand) => Array.from({ length: d.count }, (_, k) => {
    const s = near[k % near.length]
    const spread = k < near.length ? 0 : 7
    return disc(s.x + (rand() - 0.5) * 2 * spread, s.z + (rand() - 0.5) * 2 * spread, d.r)
  }),
  line: (d, b) => [line(b.x, b.z, b.yaw, d.len, d.w)],
  cone: (d, b) => [{ t: 'cone', x: b.x, z: b.z, yaw: b.yaw, r: d.r, arc: d.arc }],
  // A flower around the boss: only the gaps between the petals are safe.
  bloom: (d, b) => [disc(b.x, b.z, 4), ...Array.from({ length: d.count }, (_, k) => disc(b.x + Math.sin(b.yaw + (k / d.count) * TAU) * 9, b.z + Math.cos(b.yaw + (k / d.count) * TAU) * 9, d.r))],
  // One after the other under the target's feet: keep running.
  stings: (d, b, i, near, target) => [disc(target.x, target.z, d.r)],
  // Lanes sweep over the arena from one side.
  avalanche: (d, b, i, near, target, rand, roll) => {
    const home = WILD[b.zone].boss
    const k = (roll < 0.5 ? i : d.count - 1 - i) - (d.count - 1) / 2
    return [line(home.x + k * d.w * 1.2, home.z - home.r, 0, home.r * 2, d.w)]
  },
  spores: (d, b, i, near, target, rand) => {
    const home = WILD[b.zone].boss
    return Array.from({ length: d.count }, (_, k) => {
      const a = (k / d.count) * TAU * 2.4 + rand() * 0.7
      const r = 3 + (home.r - 5) * Math.sqrt((k + 0.5) / d.count)
      return disc(home.x + Math.sin(a) * r, home.z + Math.cos(a) * r, d.r)
    })
  },
  // Rings that run outward: step through behind each one, or jump.
  tide: (d, b, i) => [{ t: 'ring', x: b.x, z: b.z, r0: 1.5 + i * d.w, r: 1.5 + (i + 1) * d.w }],
  eruption: (d, b, i, near, target, rand, roll) => Array.from({ length: d.spokes }, (_, k) => line(b.x, b.z, roll * TAU + (k + (i % 2) / 2) * (TAU / d.spokes), d.len, d.w)),
  rampage: (d, b) => [line(b.x, b.z, b.yaw, d.len, d.w)],
  // A checkerboard of lightning, then its other half.
  thunder: (d, b, i) => {
    const home = WILD[b.zone].boss
    const out = []
    for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) if (((gx + gz) & 1) === i % 2 && Math.hypot(gx, gz) < 2.5) out.push(disc(home.x + gx * 8.2, home.z + gz * 8.2, d.r))
    return out
  },
  // Half the arena goes dark, then the other half.
  eclipse: (d, b, i, near, target, rand, roll) => {
    const home = WILD[b.zone].boss
    return [{ t: 'cone', x: home.x, z: home.z, yaw: roll * TAU + i * Math.PI, r: d.r, arc: Math.PI / 2 }]
  },
  // Everything burns except one circle of light: run into it.
  judgement: (d, b, i, near, target, rand, roll) => {
    const home = WILD[b.zone].boss
    const k = d.count === 1 ? 0 : roll * TAU
    return [{ t: 'ring', x: home.x + Math.sin(k) * 9, z: home.z + Math.cos(k) * 9, r0: d.r, r: 34 }]
  },
}
export function inShape(a, x, z) {
  for (const q of a.shapes) {
    const dx = x - q.x
    const dz = z - q.z
    const d = Math.hypot(dx, dz)
    if (q.t === 'disc' ? d <= q.r : q.t === 'ring' && d >= q.r0 && d <= q.r) return true
    if (q.t === 'cone' && d <= q.r && Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - q.yaw), Math.cos(Math.atan2(dx, dz) - q.yaw))) <= q.arc) return true
    if (q.t !== 'line') continue
    const fx = Math.sin(q.yaw)
    const fz = Math.cos(q.yaw)
    const along = dx * fx + dz * fz
    if (along > -1 && along < q.len && Math.abs(dx * fz - dz * fx) < q.w / 2) return true
  }
  return false
}

// Each action checks everything itself. Returning a string refuses it with a reason.
const ACTIONS = {
  // Movement is client-driven inside a speed budget; a jump too far is put back.
  pose(s, m) {
    if (!finite(m.x) || !finite(m.y) || !finite(m.z)) return
    if (s.down || m.zone !== s.zone) return // knocked out, or sent before the client heard about a trip
    const now = this.clock()
    const dt = Math.min(2, (now - s.poseAt) / 1000)
    s.poseAt = now
    const max = R.moveSpeed(s.p) * (this.knobs.moveSpeed ?? 1) * 1.25
    s.budget = Math.min(TELEPORT_SLACK + max * 1.5, s.budget + max * dt)
    const d = Math.hypot(m.x - s.x, m.z - s.z)
    if (d > s.budget || !boundsOk(s.zone, m.x, m.z)) {
      this.out(s.id, 'correct', this.spotOf(s))
      return
    }
    s.budget -= d
    s.x = m.x
    s.y = Math.min(30, Math.max(-5, m.y))
    s.z = m.z
    if (finite(m.yaw)) s.yaw = Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw))
    s.speed = finite(m.speed) ? Math.min(40, Math.max(0, m.speed)) : 0
  },

  // { i: spawn index | 'boss' }
  punch(s, m) {
    if (s.down) return
    if (m.i === undefined || s.zone === 'hub') {
      s.swings++ // a swing at nothing: the others see it, and the pets fight on
      if (s.target !== null) s.targetUntil = this.clock() + PET.stay * 1000
      return
    }
    const now = this.clock()
    const every = R.punchEvery(s.p) * 1000
    s.punchTokens = Math.min(2.5, s.punchTokens + (now - s.punchAt) / every)
    s.punchAt = now
    if (s.punchTokens < 1) return
    const boss = m.i === 'boss'
    const w = boss ? null : s.wild.get(m.i)
    const b = this.bosses[s.zone]
    if (boss ? b.state === 'gone' : !w || w.state !== 'wild') return
    const reach = COMBAT.range + 3
    const d = boss ? Math.hypot(s.x - b.x, s.z - b.z) - 3.5 : Math.hypot(s.x - w.x, s.z - w.zz) - COMBAT.leash - R.wildRadius(w.z)
    if (d > reach) return
    s.punchTokens--
    s.swings++
    s.combo = now - s.comboAt < COMBAT.comboWindow * 1000 ? (s.combo + 1) % 3 : 0
    s.comboAt = now
    const crit = R.critRoll(s.seed, s.punches++) < R.critChance(s.p)
    const dmg = (boss ? R.grip(s.p, s.zone) : 1) * R.punchDamage(s.p, now) * COMBAT.combo[s.combo] * (crit ? COMBAT.critMult : 1)
    if (crit) this.note(s, 'crit')
    s.target = m.i
    s.targetUntil = now + PET.stay * 1000
    if (boss) {
      this.out(s.id, 'punched', { i: 'boss', n: s.punches, dmg, crit, combo: s.combo })
      this.hurtBoss(s, b, dmg, now)
    } else {
      this.out(s.id, 'punched', { i: w.i, n: s.punches, dmg, crit, combo: s.combo, hp: Math.max(0, w.hp - dmg) })
      this.hurtWild(s, w, dmg, now)
    }
  },

  summon(s, m) {
    const w = s.wild.get(m.i)
    if (s.down || !w || w.state !== 'defeated') return 'gone'
    const got = this.addPet(s, w.s, w.z, w.g)
    if (!got) return 'full'
    // Announced before 'gone', so the client plays the summoning instead of a fade.
    this.out(s.id, 'summoned', { i: w.i, ...got })
    const step = s.p.tut
    this.removeWild(s, w, this.clock())
    if (step === 2) this.setTut(s, 3)
    else if (step === 3) this.setTut(s, 4)
    this.summoned(s, got.pet)
  },
  release(s, m) {
    const w = s.wild.get(m.i)
    if (!w || w.state !== 'defeated') return 'gone'
    const coins = this.earn(s, Math.round(R.petIncome(w) * COMBAT.releaseCoins))
    this.out(s.id, 'released', { i: w.i, coins })
    this.removeWild(s, w, this.clock())
  },

  // { to: zone id, by: 'door' | 'back' | nothing }. Home works from anywhere; a pad takes a player to
  // any open world, a door to the next one, and the arch at the start back to the one before.
  travel(s, m) {
    if (s.down) return 'down'
    if (this.fallen(s)) return 'fallen'
    if (m.to === 'hub') {
      this.place(s, 'hub')
      if (s.p.tut === 4) this.setTut(s, 5)
    } else {
      const zone = zoneById(m.to)
      if (!zone || zone.soon || !Object.hasOwn(WILD, m.to)) return 'soon'
      if (!s.p.zones.includes(m.to)) return 'locked'
      const close = (q, r) => Math.hypot(s.x - q.x, s.z - q.z) <= r + 4
      if (m.by === 'door') {
        if (s.zone !== zone.needs || !close(WILD[s.zone].door, WILD[s.zone].door.r)) return 'far'
        this.place(s, m.to)
      } else if (m.by === 'back') {
        if (zoneById(s.zone)?.needs !== m.to || !close(WILD[s.zone].back, WILD[s.zone].back.r)) return 'far'
        this.place(s, m.to, WILD[m.to].fromDoor)
      } else {
        if (s.zone !== 'hub' || !close(padOf(m.to), HUB.padRadius)) return 'far'
        this.place(s, m.to)
      }
      if (s.p.tut === 6 && m.to === 'meadow') {
        this.setTut(s, TUTORIAL.done)
        this.newDay(s, this.clock())
        for (const z of s.p.zones) this.settle(s, z)
      }
    }
    this.out(s.id, 'arrived', { ...this.spotOf(s), wild: this.wildList(s), boss: this.bossView(s.zone) })
  },
  // After a knockout, or the portal's "Reset Character".
  respawn(s) {
    s.down = false
    s.hp = PLAYER.hp
    s.safeUntil = this.clock() + PLAYER.reviveSafe * 1000
    const boss = s.bossFell && this.bosses[s.zone]?.state === 'fight'
    s.bossFell = false
    this.place(s, s.zone, boss ? WILD[s.zone].retry : null)
    this.out(s.id, 'up', { hp: s.hp })
    this.out(s.id, 'arrived', { ...this.spotOf(s), wild: this.wildList(s), boss: this.bossView(s.zone), chest: this.chestView(s), respawn: true })
  },

  // { t: the client's clock in ms } so the perfect beat does not depend on the connection.
  drum(s, m) {
    const at = plotToWorld(s.plot, PLOT.drum.x, PLOT.drum.z)
    if (s.zone !== 'hub' || Math.hypot(s.x - at.x, s.z - at.z) > PLOT.drumReach + 1.5) return 'far'
    const now = this.clock()
    if (now - s.beatAt < (DRUM.cooldown - DRUM.slack) * 1000) return // still swinging: clicking faster does nothing
    let onBeat = false
    if (finite(m.t) && Math.abs(m.t - now) < 1500 && m.t > s.drumClient) {
      const late = (m.t - s.drumClient) / 1000 - DRUM.cooldown
      onBeat = late > -0.03 && late <= DRUM.beatWindow
      s.drumClient = m.t
    }
    // A beat pays for the time since the last one, so nobody gains by sending them early.
    const time = Math.min(DRUM.fullAfter, (now - s.beatAt) / 1000)
    s.beatAt = now
    const warm = Math.min(time, s.p.spirit)
    s.p.spirit = Math.max(0, s.p.spirit - time)
    const worth = (warm + (time - warm) * DRUM.tired) / DRUM.holdEvery
    const got = R.reward(s.p, 'power', R.drumPower(s.p, now) * R.learnShare(s.p) * worth * (onBeat ? 1 + DRUM.beatBonus : 1), this.knobs)
    s.beats++
    s.dirty.add('power').add('spirit')
    this.note(s, 'drum', time)
    if (s.p.tut === 5) {
      s.p.tutPower += got
      s.dirty.add('tutPower')
      if (s.p.tutPower >= TUTORIAL.drumPower) this.setTut(s, 6)
    }
    this.out(s.id, 'beat', { got, onBeat, cold: warm < time })
  },

  // --- Buying ---
  buySlot(s) {
    const cost = R.slotCost(s.p)
    if (cost === null) return 'max'
    if (R.capped(s.p, 'slot')) return 'world'
    if (!this.pay(s, cost)) return 'coins'
    s.p.slots++
    s.dirty.add('slots')
    this.out(s.id, 'bought', { what: 'slot' })
    this.note(s, 'buy')
  },
  upDrum(s) {
    const next = DRUMS[s.p.drum + 1]
    if (!next) return 'max'
    if (R.capped(s.p, 'drum')) return 'world'
    if (!this.pay(s, next.cost)) return 'coins'
    s.p.drum++
    s.dirty.add('drum')
    this.out(s.id, 'bought', { what: 'drum' })
    this.note(s, 'buy')
  },
  upPlot(s) {
    const next = PLOTS[s.p.plot + 1]
    if (!next) return 'max'
    if (R.capped(s.p, 'plot')) return 'world'
    if (!this.pay(s, next.cost)) return 'coins'
    s.p.plot++
    s.dirty.add('plot')
    this.out(s.id, 'bought', { what: 'plot' })
    this.note(s, 'buy')
  },
  upgrade(s, m) {
    if (!Object.hasOwn(UPGRADES, m.k)) return
    const cost = R.upgradeCost(s.p, m.k)
    if (cost === null) return 'max'
    if (R.capped(s.p, m.k)) return 'world'
    if (!this.pay(s, cost)) return 'coins'
    s.p.up[m.k]++
    s.dirty.add('up')
    this.out(s.id, 'bought', { what: 'upgrade', k: m.k })
    this.note(s, 'buy')
  },
  shop(s, m) {
    if (!Object.hasOwn(SHOP, m.k)) return
    const now = this.clock()
    const item = SHOP[m.k]
    const until = Math.max(now, s.p.boosts[m.k] ?? 0) + item.minutes * 60000
    if (until - now > SHOP_MAX_MINUTES * 60000) return 'max'
    if (!this.pay(s, R.shopPrice(s.p, m.k))) return 'coins'
    s.p.boosts[m.k] = until
    s.dirty.add('boosts')
    this.out(s.id, 'bought', { what: 'boost', k: m.k })
  },

  // --- Army ---
  equip(s, m) {
    const p = s.p
    if (!R.petById(p, m.id) || p.active.includes(m.id)) return
    if (p.active.length >= p.slots) return 'slots'
    p.active.push(m.id)
    s.dirty.add('active')
  },
  unequip(s, m) {
    if (!s.p.active.includes(m.id)) return
    if (this.fallen(s, m.id)) return 'fallen'
    s.p.active = s.p.active.filter((id) => id !== m.id)
    s.dirty.add('active')
  },
  // Wakes a pet that fainted, for Coins.
  wake(s, m) {
    const v = s.hurt.get(m.id)
    if (!v || !(v.rest > 0) || !R.petById(s.p, m.id)) return
    if (!this.pay(s, R.wakePrice(s.p, v.rest))) return 'coins'
    s.hurt.delete(m.id)
    s.fainted++
    this.out(s.id, 'army', this.armyView(s))
  },
  equipBest(s) {
    if (this.fallen(s)) return 'fallen'
    const p = s.p
    p.active = [...p.pets].sort((a, b) => R.petPower(b) - R.petPower(a) || a.id - b.id).slice(0, p.slots).map((x) => x.id)
    s.dirty.add('active')
  },
  sell(s, m) {
    const p = s.p
    const pet = R.petById(p, m.id)
    if (!pet) return
    if (this.fallen(s)) return 'fallen'
    if (p.pets.length <= 1) return 'last' // the army never becomes empty
    p.pets = p.pets.filter((x) => x !== pet)
    p.active = p.active.filter((id) => id !== pet.id)
    const coins = R.petPrice(pet) // selling is trading, not earning: no event multiplier
    p.coins += coins
    s.dirty.add('pets').add('active').add('coins')
    this.out(s.id, 'sold', { coins })
  },

  // --- Index ---
  indexSeen(s) {
    for (const k of Object.keys(s.p.index)) s.p.index[k] = 2
    s.dirty.add('index')
  },
  // All 8 of a world: more income for good and a Mystery Soul.
  claimWorld(s, m) {
    if (!zoneById(m.zone) || !R.canClaimWorld(s.p, m.zone)) return 'locked'
    s.p.worlds.push(m.zone)
    s.dirty.add('worlds')
    this.pack(s, { souls: WORLD_REWARD.souls })
    this.out(s.id, 'worldDone', { zone: m.zone })
  },
  soul(s) {
    if (s.p.souls < 1) return 'gone'
    const roll = R.rollSoul(s.p, this.rand)
    const got = this.addPet(s, roll.s, roll.z, roll.g)
    if (!got) return 'full'
    s.p.souls--
    s.dirty.add('souls')
    this.out(s.id, 'soulOpened', got)
  },

  // --- Daily ---
  gift(s) {
    const day = R.dayOf(this.clock())
    if (s.p.tut < TUTORIAL.goals || day <= s.p.gift.day) return 'gone'
    const g = R.giftOf(s.p)
    s.p.gift = { day, n: s.p.gift.n + 1 }
    s.dirty.add('gift')
    if (g.boost) {
      s.p.boosts[g.boost] = Math.max(this.clock(), s.p.boosts[g.boost] ?? 0) + g.minutes * 60000
      s.dirty.add('boosts')
    }
    this.out(s.id, 'gifted', { ...g, ...this.pack(s, g) })
  },
  reroll(s, m) {
    const d = s.p.daily
    if (!Number.isInteger(m.i) || !d.list[m.i] || d.list[m.i].done || d.rerolls < 1) return 'gone'
    d.rerolls--
    d.list[m.i] = this.rollDaily(s)
    s.dirty.add('daily')
  },
  openChest(s) {
    if (!s.chest || s.down || Math.hypot(s.x - s.chest.x, s.z - s.chest.z) > TREASURE.reach + 3) return 'gone'
    const [from, to] = TREASURE.every
    s.chest = null
    s.chestAt = this.clock() + (from + this.rand() * (to - from)) * 1000
    const got = this.pack(s, { coins: Math.max(TREASURE.minCoins, R.fullIncome(s.p) * TREASURE.coins), power: (DRUMS[s.p.drum].power * TREASURE.drum) / DRUM.holdEvery })
    this.out(s.id, 'chestOpened', got)
    this.note(s, 'chest')
  },

  // --- Things shown once ---
  // The boss's entrance: nothing can hurt the player while the camera is away.
  met(s) {
    const a = WILD[s.zone]?.boss
    if (!a || s.p.met.includes(s.zone) || Math.hypot(s.x - a.x, s.z - a.z) > a.r + 10) return
    s.p.met.push(s.zone)
    s.dirty.add('met')
    s.safeUntil = Math.max(s.safeUntil, this.clock() + 3600)
  },
  portal(s, m) {
    if (s.zone !== 'hub' || !s.p.zones.includes(m.zone) || s.p.portals.includes(m.zone)) return
    s.p.portals.push(m.zone)
    s.dirty.add('portals')
  },
}

export const RARE_CONFIRM = RARITY_ORDER.indexOf('rare') // selling from this rarity up asks first
