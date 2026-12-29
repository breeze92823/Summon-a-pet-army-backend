// The authoritative game: every rule that touches Coins, Power, pets, bosses, unlocks and the
// tutorial. The game server runs one per room; without a server (offline play) the browser runs
// the same class for its one player. Clients only send requests; everything is checked here.
//
// out(playerId, type, data) sends to one player, out(null, type, data, zone) to everyone in a zone.
import { ARMY, BOSSES, BOSS_RULES, COMBAT, DAY, DRUM, DRUMS, INDEX_REWARDS, KNOBS, OFFLINE, PLAYER, PLOTS, RARITY_ORDER, SHOP, SHOP_MAX_MINUTES, SPECIES, TUTORIAL, UPGRADES, ZONES, zoneById } from './balance.js'
import { HUB, PLOT, PLOT_COUNT, PLOT_SPOTS, WILD, boundsOk, insidePlot, padOf, plotToWorld } from './layout.js'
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
      drumTokens: 3, drumAt: now, drumClient: 0, drumBeat: -1, beats: 0, home: false, sent: {}, dirty: new Set(), joinedAt: now,
    }
    this.players.set(id, s)

    // Offline earnings: the pen keeps working at a reduced rate, up to a cap.
    let offline = null
    const away = profile.lastSeen ? Math.min((now - profile.lastSeen) / 1000, OFFLINE.capHours * 3600) : 0
    if (away > OFFLINE.min) {
      const base = R.income({ ...profile, boosts: {} }, false, now) * OFFLINE.rate * away
      if (base >= 1) offline = { secs: Math.floor(away), coins: R.reward(profile, 'coins', Math.floor(base), this.knobs) }
    }
    profile.lastSeen = now
    // New players start at their first creature, everyone else at home.
    this.place(s, profile.tut <= 3 ? 'meadow' : 'hub')
    if (profile.tut === 4) this.setTut(s, 5)
    s.dirty.clear()
    s.unsaved = true
    this.welcome(s, offline)
    return s
  }
  // Everything a client needs to draw its world. Also sent again after a lost connection.
  welcome(s, offline = null) {
    this.out(s.id, 'welcome', { id: s.id, plot: s.plot, seed: s.seed, punches: s.punches, now: this.clock(), profile: s.p, hp: s.hp, down: s.down, knobs: this.knobs, at: this.spotOf(s), wild: this.wildList(s), boss: this.bossView(s.zone), offline })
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
      if (g.pet && !this.addPet(s, g.pet, g.size)) this.earn(s, R.petPrice({ s: g.pet, z: g.size }))
      this.out(s.id, 'bought', { what: 'video', name: item.name })
    }
    s.dirty.add('video')
    this.flush(s)
  }

  leave(id) {
    const s = this.players.get(id)
    if (!s) return
    s.p.lastSeen = this.clock()
    for (const b of Object.values(this.bosses)) b.hurtBy.delete(id)
    this.players.delete(id)
  }

  spotOf(s) {
    return { zone: s.zone, x: s.x, z: s.z, yaw: s.yaw }
  }

  place(s, zone) {
    let at
    if (zone === 'hub') {
      const w = plotToWorld(s.plot, PLOT.arrive.x, PLOT.arrive.z)
      at = { x: w.x, z: w.z, yaw: PLOT_SPOTS[s.plot].yaw + Math.PI } // facing the drum
    } else at = WILD[zone].spawn
    s.zone = zone
    s.x = at.x
    s.y = 0
    s.z = at.z
    s.yaw = at.yaw
    s.poseAt = this.clock()
    s.budget = TELEPORT_SLACK
    s.target = null
    s.home = zone === 'hub'
    s.wild.clear()
    if (zone !== 'hub') WILD[zone].spawns.forEach((_, i) => this.spawn(s, i))
  }

  // --- Wild creatures (each player has their own) -----------------------------------------
  rareMult(p, now) {
    const night = R.dayPhase(now).night || this.knobs.timeOfDay === 'night'
    return (night ? DAY.rareNight : 1) * (R.boosted(p, 'luck', now) ? DAY.rareLuck : 1) * (this.knobs.rareMultiplier ?? 1)
  }

  spawn(s, i) {
    const [x, z, band] = WILD[s.zone].spawns[i]
    let roll = R.rollWild(s.zone, band, this.rand, this.rareMult(s.p, this.clock()))
    // The tutorial's first two targets are always an easy Budling.
    if (s.p.tut <= 3 && s.zone === 'meadow') {
      if (i === 0) roll = { s: 'budling', z: s.p.tut === 3 ? 0 : 2 }
      else if (i === 1) roll = { s: 'budling', z: 0 }
      else if (i === 2) roll = { s: 'sparkfang', z: 0 }
    }
    const max = R.wildHp(roll.s, roll.z)
    const w = { i, s: roll.s, z: roll.z, x, zz: z, hp: max, max, state: 'wild', until: 0, hitAt: 0, n: (s.wild.get(i)?.n ?? 0) + 1 }
    s.wild.set(i, w)
    return w
  }
  wildView = (w) => ({ i: w.i, s: w.s, z: w.z, hp: w.hp, max: w.max, st: w.state, n: w.n })
  wildList(s) {
    return [...s.wild.values()].filter((w) => w.state !== 'gone').map(this.wildView)
  }

  // --- Requests ---------------------------------------------------------------------
  handle(id, type, msg) {
    const s = this.players.get(id)
    const fn = Object.hasOwn(ACTIONS, type) ? ACTIONS[type] : null // never 'constructor' and the like
    if (!s || !fn) return
    const why = fn.call(this, s, msg && typeof msg === 'object' ? msg : {})
    if (typeof why === 'string') this.out(id, 'no', { type, why })
    this.flush(s)
  }

  // Sends the changed top-level fields of the profile to its owner.
  flush(s) {
    if (!s.dirty.size) return
    const patch = {}
    for (const k of s.dirty) patch[k] = s.p[k]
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

  addPet(s, species, size) {
    const p = s.p
    if (p.pets.length >= ARMY.storageMax) return null
    const pet = { id: p.nextPet++, s: species, z: size }
    p.pets.push(pet)
    const active = p.active.length < p.slots
    if (active) p.active.push(pet.id)
    const key = `${species}:${size}`
    const isNew = !p.index[key]
    if (isNew) p.index[key] = 1
    s.dirty.add('pets').add('active').add('index').add('nextPet')
    return { pet, active, isNew }
  }

  // Damage on a wild creature or the boss. Returns the new health.
  hurtWild(s, w, dmg, now) {
    w.hp = Math.max(0, w.hp - dmg)
    s.target = w.i
    s.targetUntil = now + 6000
    if (w.hp <= 0) {
      w.state = 'defeated'
      w.until = now + COMBAT.defeatedFor * 1000
      s.target = null
      if (s.p.tut === 1) this.setTut(s, 2)
      this.out(s.id, 'defeated', { i: w.i, secs: COMBAT.defeatedFor })
    } else if (!w.hitAt) w.hitAt = now + SPECIES[w.s].every * 600
    return w.hp
  }

  hurtPlayer(s, dmg, now) {
    if (s.down || now < s.safeUntil) return
    s.hp = Math.max(s.p.tut <= 3 ? PLAYER.tutorialFloor : 0, s.hp - dmg)
    s.hurtAt = now
    if (s.hp <= 0) {
      s.down = true
      s.target = null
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
    return { zone, def, hp: def.hp, max: def.hp, state: 'idle', x: at.x, z: at.z, yaw: 0, hurtBy: new Map(), attack: null, nextAt: 0, turn: 0, quietAt: 0, until: 0 }
  }
  bossView(zone) {
    const b = this.bosses[zone]
    return b ? { zone, hp: b.hp, max: b.max, state: b.state, x: b.x, z: b.z, yaw: b.yaw, left: b.state === 'gone' ? Math.max(0, b.until - this.clock()) / 1000 : 0 } : null
  }
  inArena(zone, slack = 0) {
    const a = WILD[zone].boss
    return [...this.players.values()].filter((s) => s.zone === zone && !s.down && Math.hypot(s.x - a.x, s.z - a.z) < a.r + slack)
  }
  hurtBoss(s, b, dmg, now) {
    if (b.state === 'idle') {
      b.state = 'fight'
      b.nextAt = now + 1500
      this.out(null, 'boss', this.bossView(b.zone), b.zone)
    }
    b.quietAt = now
    b.hp = Math.max(0, b.hp - dmg)
    b.hurtBy.set(s.id, (b.hurtBy.get(s.id) ?? 0) + dmg)
    if (b.hp <= 0) this.beatBoss(b, now)
    else this.out(null, 'bossHp', { hp: b.hp, by: s.id }, b.zone)
  }
  beatBoss(b, now) {
    b.state = 'gone'
    b.attack = null
    b.until = now + b.def.respawn * 1000
    this.out(null, 'boss', this.bossView(b.zone), b.zone)
    const next = ZONES.find((z) => z.needs === b.zone)
    for (const [id, dmg] of b.hurtBy) {
      const s = this.players.get(id)
      if (!s || dmg < b.max * BOSS_RULES.minShare) continue
      const first = !s.p.wins[b.zone]
      s.p.wins[b.zone] = (s.p.wins[b.zone] ?? 0) + 1
      const coins = this.earn(s, b.def.coins + (first ? b.def.firstCoins : 0))
      let unlocked = null
      if (next && !s.p.zones.includes(next.id)) {
        s.p.zones.push(next.id)
        unlocked = next.id
      }
      s.dirty.add('wins').add('zones')
      this.out(id, 'bossWin', { zone: b.zone, coins, first, unlocked, open: !!next && !next.soon })
      this.flush(s)
    }
    b.hurtBy.clear()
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
      if (now - b.quietAt > BOSS_RULES.resetAfter * 1000) {
        this.bosses[b.zone] = this.freshBoss(b.zone, b.def)
        this.out(null, 'boss', this.bossView(b.zone), b.zone)
      }
      return
    }
    if (b.attack) {
      if (now < b.attack.at) return
      const a = b.attack
      b.attack = null
      b.nextAt = now + b.def.rest * 1000
      for (const s of near) if (inShape(a, s.x, s.z) && s.y < 1.6) this.hurtPlayer(s, a.dmg, now)
      return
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
    b.yaw = Math.atan2(target.x - b.x, target.z - b.z)
    if (best > 6) {
      const home = WILD[b.zone].boss
      const nx = b.x + Math.sin(b.yaw) * b.def.speed * dt
      const nz = b.z + Math.cos(b.yaw) * b.def.speed * dt
      if (Math.hypot(nx - home.x, nz - home.z) < home.r - 7) {
        b.x = nx
        b.z = nz
      }
    }
    if (now >= b.nextAt) {
      const list = b.def.attacks
      let def = list[b.turn++ % list.length]
      if (def.kind === 'slam' && best > def.r + 2) def = list[1]
      const a = { kind: def.kind, dmg: def.dmg, at: now + def.windup * 1000, windup: def.windup, shapes: [] }
      if (def.kind === 'slam') a.shapes.push({ x: b.x, z: b.z, r: def.r })
      else if (def.kind === 'line') a.shapes.push({ x: b.x, z: b.z, yaw: b.yaw, len: def.len, w: def.w })
      else {
        for (let i = 0; i < def.count; i++) {
          const s = near[i % near.length]
          const spread = i < near.length ? 0 : 7
          a.shapes.push({ x: s.x + (this.rand() - 0.5) * 2 * spread, z: s.z + (this.rand() - 0.5) * 2 * spread, r: def.r })
        }
      }
      b.attack = a
      this.out(null, 'bossAttack', { kind: a.kind, windup: a.windup, shapes: a.shapes, x: b.x, z: b.z, yaw: b.yaw }, b.zone)
    } else if (Math.floor(now / 200) !== Math.floor((now - dt * 1000) / 200)) this.out(null, 'bossMove', { x: b.x, z: b.z, yaw: b.yaw }, b.zone)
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
      s.p.playtime++
      s.unsaved = true
      s.p.lastSeen = now
      s.home = s.zone === 'hub' && insidePlot(s.plot, s.x, s.z)
      const rate = R.income(s.p, s.home, now)
      if (rate > 0) this.earn(s, rate)
    }
    if (!s.down && s.hp < PLAYER.hp && now - s.hurtAt > PLAYER.regenDelay * 1000) {
      const before = Math.floor(s.hp / 10)
      s.hp = Math.min(PLAYER.hp, s.hp + PLAYER.regen * dt)
      if (Math.floor(s.hp / 10) !== before) this.out(s.id, 'hp', { hp: s.hp })
    }
    if (s.zone === 'hub') return

    for (const w of s.wild.values()) {
      if (w.state === 'defeated' && now >= w.until) this.removeWild(s, w, now)
      else if (w.state === 'gone' && now >= w.until) this.out(s.id, 'spawn', this.wildView(this.spawn(s, w.i)))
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
          this.out(s.id, 'wildHit', { i: w.i })
          this.hurtPlayer(s, SPECIES[w.s].dmg * (0.75 + w.z * 0.18), now)
        }
      }
    }

    // Active pets join whatever their player is fighting.
    if (s.target === null || s.down) return
    if (now > s.targetUntil) {
      s.target = null
      return
    }
    const b = this.bosses[s.zone]
    const w = s.target === 'boss' ? null : s.wild.get(s.target)
    if (w ? w.state !== 'wild' : b.state !== 'fight') {
      s.target = null
      return
    }
    const pets = R.activePets(s.p)
    for (let k = 0; k < pets.length; k++) {
      if (!(now >= (s.petAt[k] ?? 0))) continue
      s.petAt[k] = now + (COMBAT.petEvery + k * 0.07) * 1000
      const dmg = R.petDamage(pets[k])
      this.out(s.id, 'petHit', { k, i: s.target, dmg, hp: Math.max(0, (w ? w.hp : b.hp) - dmg) })
      if (w) this.hurtWild(s, w, dmg, now)
      else this.hurtBoss(s, b, dmg, now)
      if (s.target === null || b.state === 'gone') break
      s.targetUntil = now + 6000
    }
  }

  removeWild(s, w, now) {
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

export function inShape(a, x, z) {
  for (const q of a.shapes) {
    if (a.kind !== 'line') {
      if (Math.hypot(x - q.x, z - q.z) <= q.r) return true
      continue
    }
    const fx = Math.sin(q.yaw)
    const fz = Math.cos(q.yaw)
    const along = (x - q.x) * fx + (z - q.z) * fz
    const side = Math.abs((x - q.x) * fz - (z - q.z) * fx)
    if (along > -1 && along < q.len && side < q.w / 2) return true
  }
  return false
}

// Each action checks everything itself. Returning a string refuses it with a reason.
const ACTIONS = {
  // Movement is client-driven inside a speed budget; a jump too far is put back.
  pose(s, m) {
    if (!finite(m.x) || !finite(m.y) || !finite(m.z)) return
    if (m.zone !== s.zone) return // sent before the client heard about a trip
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
      s.swings++ // a swing at nothing: only for the others to see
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
    const dmg = R.punchDamage(s.p, now) * COMBAT.combo[s.combo] * (crit ? COMBAT.critMult : 1)
    if (boss) {
      s.target = 'boss'
      s.targetUntil = now + 6000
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
    const got = this.addPet(s, w.s, w.z)
    if (!got) return 'full'
    // Announced before 'gone', so the client plays the summoning instead of a fade.
    this.out(s.id, 'summoned', { i: w.i, ...got })
    const step = s.p.tut
    this.removeWild(s, w, this.clock())
    if (step === 2) this.setTut(s, 3)
    else if (step === 3) this.setTut(s, 4)
  },
  release(s, m) {
    const w = s.wild.get(m.i)
    if (!w || w.state !== 'defeated') return 'gone'
    const coins = this.earn(s, Math.round(R.petIncome(w) * COMBAT.releaseCoins))
    this.out(s.id, 'released', { i: w.i, coins })
    this.removeWild(s, w, this.clock())
  },

  // { to: zone id }. Home works from anywhere; other zones need their pad.
  travel(s, m) {
    if (s.down) return 'down'
    if (m.to === 'hub') {
      this.place(s, 'hub')
      if (s.p.tut === 4) this.setTut(s, 5)
    } else {
      const zone = zoneById(m.to)
      if (!zone || zone.soon || !WILD[m.to]) return 'soon'
      if (!s.p.zones.includes(m.to)) return 'locked'
      const pad = padOf(m.to)
      if (s.zone !== 'hub' || Math.hypot(s.x - pad.x, s.z - pad.z) > HUB.padRadius + 4) return 'far'
      this.place(s, m.to)
      if (s.p.tut === 6 && m.to === 'meadow') this.setTut(s, TUTORIAL.done)
    }
    this.out(s.id, 'arrived', { ...this.spotOf(s), wild: this.wildList(s), boss: this.bossView(s.zone) })
  },
  // After a knockout, or the portal's "Reset Character".
  respawn(s) {
    s.down = false
    s.hp = PLAYER.hp
    s.safeUntil = this.clock() + PLAYER.reviveSafe * 1000
    this.place(s, s.zone)
    this.out(s.id, 'up', { hp: s.hp })
    this.out(s.id, 'arrived', { ...this.spotOf(s), wild: this.wildList(s), boss: this.bossView(s.zone), respawn: true })
  },

  // { t: the client's clock in ms } so the rhythm bonus does not depend on the connection.
  drum(s, m) {
    const at = plotToWorld(s.plot, PLOT.drum.x, PLOT.drum.z)
    if (s.zone !== 'hub' || Math.hypot(s.x - at.x, s.z - at.z) > PLOT.drumReach + 1.5) return 'far'
    const now = this.clock()
    s.drumTokens = Math.min(3, s.drumTokens + ((now - s.drumAt) / 1000) * DRUM.maxRate)
    s.drumAt = now
    if (s.drumTokens < 1) return
    s.drumTokens--
    let onBeat = false
    if (finite(m.t) && Math.abs(m.t - now) < 1500 && m.t > s.drumClient) {
      const beat = Math.round(m.t / (DRUM.beat * 1000))
      onBeat = beat !== s.drumBeat && Math.abs(m.t - beat * DRUM.beat * 1000) <= DRUM.beatWindow * 1000
      if (onBeat) s.drumBeat = beat
      s.drumClient = m.t
    }
    const got = R.reward(s.p, 'power', R.drumPower(s.p, now) * (onBeat ? 1 + DRUM.beatBonus : 1), this.knobs)
    s.beats++
    s.dirty.add('power')
    if (s.p.tut === 5) {
      s.p.tutPower += got
      s.dirty.add('tutPower')
      if (s.p.tutPower >= TUTORIAL.drumPower) this.setTut(s, 6)
    }
    this.out(s.id, 'beat', { got, onBeat })
  },

  // --- Buying ---
  buySlot(s) {
    const cost = R.slotCost(s.p)
    if (cost === null) return 'max'
    if (!this.pay(s, cost)) return 'coins'
    s.p.slots++
    s.dirty.add('slots')
    this.out(s.id, 'bought', { what: 'slot' })
  },
  upDrum(s) {
    const next = DRUMS[s.p.drum + 1]
    if (!next) return 'max'
    if (!this.pay(s, next.cost)) return 'coins'
    s.p.drum++
    s.dirty.add('drum')
    this.out(s.id, 'bought', { what: 'drum' })
  },
  upPlot(s) {
    const next = PLOTS[s.p.plot + 1]
    if (!next) return 'max'
    if (!this.pay(s, next.cost)) return 'coins'
    s.p.plot++
    s.dirty.add('plot')
    this.out(s.id, 'bought', { what: 'plot' })
  },
  upgrade(s, m) {
    if (!Object.hasOwn(UPGRADES, m.k)) return
    const cost = R.upgradeCost(s.p, m.k)
    if (cost === null) return 'max'
    if (!this.pay(s, cost)) return 'coins'
    s.p.up[m.k]++
    s.dirty.add('up')
    this.out(s.id, 'bought', { what: 'upgrade', k: m.k })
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
    s.p.active = s.p.active.filter((id) => id !== m.id)
    s.dirty.add('active')
  },
  equipBest(s) {
    const p = s.p
    p.active = [...p.pets].sort((a, b) => R.petPower(b) - R.petPower(a) || a.id - b.id).slice(0, p.slots).map((x) => x.id)
    s.dirty.add('active')
  },
  sell(s, m) {
    const p = s.p
    const pet = R.petById(p, m.id)
    if (!pet) return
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
  indexReward(s) {
    const r = INDEX_REWARDS[s.p.rewards]
    if (!r || R.foundCount(s.p) < r.found) return 'locked'
    s.p.rewards++
    s.dirty.add('rewards')
    this.out(s.id, 'coins', { coins: this.earn(s, r.coins), why: 'index' })
  },
}

export const RARE_CONFIRM = RARITY_ORDER.indexOf('rare') // selling from this rarity up asks first
