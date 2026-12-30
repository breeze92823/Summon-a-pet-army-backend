// Where things are, in metres (+X east, +Z south). The browser builds the world from this and the
// server checks positions against it, so a pad or a drum is in the same place for both.
import { ZONES } from './balance.js'

const TAU = Math.PI * 2

// --- Hub: a round arena, a plaza with a ring of pads, six plots around it --------------
export const HUB = {
  radius: 104, // of the grass, up to the cliffs
  plaza: 34,
  altar: 8.5,
  padRing: 24.5,
  padRadius: 4.6,
  plotRing: 64, // distance of a plot's centre
  plotHalfW: 14,
  plotHalfD: 18,
}
export const PLOT_COUNT = 6

// yaw turns local +Z (the plot's front, with the drum) toward the plaza.
export const PLOT_SPOTS = Array.from({ length: PLOT_COUNT }, (_, i) => {
  const a = (i / PLOT_COUNT) * TAU + Math.PI / 6
  return { x: Math.sin(a) * HUB.plotRing, z: Math.cos(a) * HUB.plotRing, yaw: a + Math.PI }
})
// Local places inside a plot.
export const PLOT = {
  drum: { x: 0, z: 11 },
  drumReach: 5.2,
  drumSign: { x: 8.6, z: 10 },
  plotSign: { x: -8.6, z: 10 },
  arrive: { x: 0, z: 17.4 },
  pen: { x0: -12.4, x1: 12.4, z0: -16.6, z1: 4.6 },
}
export function plotToWorld(i, x, z) {
  const p = PLOT_SPOTS[i]
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c }
}
export function worldToPlot(i, x, z) {
  const p = PLOT_SPOTS[i]
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  const dx = x - p.x
  const dz = z - p.z
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}
export function insidePlot(i, x, z, slack = 0) {
  const l = worldToPlot(i, x, z)
  return Math.abs(l.x) <= HUB.plotHalfW + slack && Math.abs(l.z) <= HUB.plotHalfD + slack
}

export const PADS = ZONES.map((zone, i) => {
  const a = (i / ZONES.length) * TAU
  return { zone: zone.id, x: Math.sin(a) * HUB.padRing, z: Math.cos(a) * HUB.padRing, a }
})
export const padOf = (id) => PADS.find((p) => p.zone === id)

// Machines and shops stand in the gaps between the plots (angle, distance), facing the plaza.
const spot = (deg, dist) => {
  const a = (deg / 360) * TAU
  return { x: Math.sin(a) * dist, z: Math.cos(a) * dist, yaw: a + Math.PI }
}
export const BUILDINGS = {
  upgrades: { ...spot(-8, 80), r: 9 },
  shop: { ...spot(9, 84), r: 7 },
  growthPod: { ...spot(53, 78), r: 9.5, soon: 'Growth Pod', color: '#8be04e' },
  mutation: { ...spot(69, 80), r: 8.5, soon: 'Mutation Chamber', color: '#c77bf2' },
  souls: { ...spot(113, 82), r: 8, soon: 'Daily Souls', color: '#58d6e8' },
  tips: { ...spot(128, 82), r: 7 },
  board: { ...spot(180, 88), r: 7 },
  snowflake: { ...spot(232, 82), r: 6.5, soon: 'Snowflake Shop', color: '#9fdcff' },
  advent: { ...spot(246, 84), r: 5.5, soon: 'Advent Calendar', color: '#ff7d7d' },
  banners: { ...spot(294, 84), r: 6.5, soon: 'Banner Shop', color: '#ff6b57' },
  event: { ...spot(307, 80), r: 5.5, soon: 'Event Portal', color: '#9fdcff' },
}

// --- Wild zones: a valley running north (-Z) from the arrival point to the boss's arena and door --
// spawns: [x, z, band] homes of wild creatures. Band 0 = near, 1 = middle, 2 = far.
// places: landmarks to discover (quests, treasure). Scenery is built around these spots.
const NEAR = [[-3.5, 31, 0], [15, 26, 0], [-15, 16, 0], [6, 9, 0], [-27, 32, 0]]
const MIDDLE = [[22, 4, 1], [-10, -8, 1], [9, -17, 1], [-28, -2, 1], [30, -22, 1]]
const FAR = [[-22, -30, 2], [3, -37, 2], [22, -46, 2], [-32, -52, 2]]
const MORE = [[-18, -50, 2], [36, -38, 2], [-36, -20, 1], [14, -6, 1]]
function valley({ flip = 1, more = 0, places, treasure }) {
  const spawns = [...NEAR, ...MIDDLE, ...FAR, ...MORE.slice(0, more)].map(([x, z, band]) => [x * flip, z, band])
  return {
    spawn: { x: 0, z: 46, yaw: Math.PI },
    bounds: { x: 50, z0: -112, z1: 62 },
    home: { x: 19 * flip, z: 52 },
    boss: { x: 0, z: -80, r: 21 },
    retry: { x: 0, z: -46, yaw: Math.PI }, // back on their feet after a knockout by the boss
    door: { x: 0, z: -101, r: 5 }, // walk in to reach the next world
    fromDoor: { x: 0, z: -94, yaw: 0 }, // where a player coming back stands
    back: { x: -9 * flip, z: 59, r: 2.4 }, // the way back to the previous world
    spawns, places,
    treasure: treasure ?? [[-8, 24], [12, 14], [-20, 4], [16, -12], [-14, -22], [26, -34], [-26, -42], [10, -50], [-38, 12], [36, 10]].map(([x, z]) => [x * flip, z]),
  }
}
const at = (name, x, z, r = 6) => ({ name, x, z, r })
/** @type {Record<string, any>} */
export const WILD = {
  meadow: valley({ places: [at('the Lily Pond', 29, 7, 7), at('the Giant Oak', -23, -52, 9)] }),
  canyon: valley({ flip: -1, places: [at('the Stone Arch', 30, 17, 8), at('the Dragon Bones', -20, -20, 7)] }),
  peaks: valley({ places: [at('the Frozen Lake', -36, 6, 9), at('the Ice Cave', 38, -48, 8)] }),
  hollow: valley({ flip: -1, more: 1, places: [at('the Fairy Ring', 36, 14, 7), at('the Crystal Spring', -37, -14, 8), at('the Old Stump House', 38, -48, 8)] }),
  ocean: valley({ more: 1, places: [at('the Sunken Ship', -36, 10, 9), at('the Giant Clam', 39, -8, 7), at('the Kelp Temple', -40, -44, 9)] }),
  volcano: valley({ flip: -1, more: 2, places: [at('the Lava Falls', 40, 8, 8), at('the Obsidian Spires', -38, -6, 8), at('the Forge Ruins', 38, -50, 8)] }),
  jungle: valley({ more: 2, places: [at('the Sunken Idol', -38, 12, 8), at('the Fossil Pit', 40, -6, 8), at('the Lost Pyramid', 38, -54, 9)] }),
  isles: valley({ flip: -1, more: 3, places: [at('the Rainbow Falls', 38, 12, 8), at('the Windmill Isle', -38, -4, 8), at('the Balloon Dock', 40, -50, 8)] }),
  sanctum: valley({ more: 3, places: [at('the Moon Pool', -37, 12, 8), at('the Lantern Walk', 39, -4, 8), at('the Star Dial', -40, -50, 8)] }),
  godfall: valley({ flip: -1, more: 4, places: [at('the Broken Crown', 38, 12, 8), at("the Titan's Hand", -39, -4, 9), at('the Last Choir', 40, -52, 8)] }),
}
export const BOSS_CARD = 90 // the "spawn place" of a beaten boss waiting to be summoned

export function boundsOk(zone, x, z) {
  if (zone === 'hub') return Math.hypot(x, z) <= HUB.radius + 3
  const b = WILD[zone]?.bounds
  return !!b && Math.abs(x) <= b.x + 6 && z >= b.z0 - 6 && z <= b.z1 + 6
}
