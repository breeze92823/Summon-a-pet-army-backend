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

// --- Wild zones: a valley running north (-Z) from the arrival point to the boss gate ------
// spawns: [x, z, band] homes of wild creatures. Band 0 = near, 1 = middle, 2 = far.
export const WILD = {
  meadow: {
    spawn: { x: 0, z: 46, yaw: Math.PI },
    bounds: { x: 50, z0: -112, z1: 62 },
    home: { x: 19, z: 52 },
    boss: { x: 0, z: -80, r: 21 },
    spawns: [
      [-3.5, 31, 0], [15, 26, 0], [-15, 16, 0], [6, 9, 0], [-27, 32, 0],
      [22, 4, 1], [-10, -8, 1], [9, -17, 1], [-28, -2, 1], [30, -22, 1],
      [-22, -30, 2], [3, -37, 2], [22, -46, 2], [-32, -52, 2],
    ],
  },
  canyon: {
    spawn: { x: 0, z: 46, yaw: Math.PI },
    bounds: { x: 50, z0: -112, z1: 62 },
    home: { x: -19, z: 52 },
    boss: { x: 0, z: -80, r: 22 },
    spawns: [
      [-6, 28, 0], [14, 22, 0], [-20, 12, 0], [7, 5, 0], [28, 30, 0],
      [20, -8, 1], [-12, -12, 1], [2, -24, 1], [-30, -6, 1], [31, -28, 1],
      [-22, -36, 2], [8, -42, 2], [25, -50, 2], [-34, -54, 2],
    ],
  },
}

export function boundsOk(zone, x, z) {
  if (zone === 'hub') return Math.hypot(x, z) <= HUB.radius + 3
  const b = WILD[zone]?.bounds
  return !!b && Math.abs(x) <= b.x + 6 && z >= b.z0 - 6 && z <= b.z1 + 6
}
