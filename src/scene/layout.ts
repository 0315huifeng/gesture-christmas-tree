import { Color, Euler, Matrix4, Quaternion, Vector3 } from 'three'

export const TREE_HEIGHT = 10
export const TREE_RADIUS = 3.9
const BASE_Y = -TREE_HEIGHT / 2
const RIBBON_TURNS = 3

export interface ParticleLayout {
  count: number
  /** 只含旋轉與縮放；位移放在下方 attribute，由 shader 混合 */
  matrices: Matrix4[]
  colors: Color[]
  treePositions: Float32Array
  explodePositions: Float32Array
  /** xyz = 自轉軸，w = 隨機種子 0..1 */
  seeds: Float32Array
}

type Random = () => number

/** 固定種子的亂數，讓每次載入的樹形一致 */
function mulberry32(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomDirection(rand: Random, out: Vector3) {
  const z = rand() * 2 - 1
  const a = rand() * Math.PI * 2
  const r = Math.sqrt(1 - z * z)
  return out.set(r * Math.cos(a), z, r * Math.sin(a))
}

/** 高度 t (0 底 → 1 頂) 的樹半徑，疊加鋸齒做出一層層枝葉 */
function treeRadius(t: number) {
  const tier = (t * 7) % 1
  return TREE_RADIUS * (1 - t) * (1.06 - 0.26 * tier) + 0.06
}

/** 依權重挑選顏色，並加入輕微明度差異 */
function pickColor(rand: Random, palette: [string, number][]) {
  let roll = rand()
  for (const [hex, weight] of palette) {
    roll -= weight
    if (roll <= 0) return new Color(hex).multiplyScalar(0.8 + rand() * 0.4)
  }
  return new Color(palette[0][0])
}

function createLayout(
  count: number,
  seed: number,
  place: (
    i: number,
    rand: Random,
    position: Vector3,
    rotation: Quaternion,
    scale: Vector3,
  ) => Color,
): ParticleLayout {
  const rand = mulberry32(seed)
  const layout: ParticleLayout = {
    count,
    matrices: [],
    colors: [],
    treePositions: new Float32Array(count * 3),
    explodePositions: new Float32Array(count * 3),
    seeds: new Float32Array(count * 4),
  }
  const origin = new Vector3()
  const position = new Vector3()
  const rotation = new Quaternion()
  const scale = new Vector3()
  const dir = new Vector3()

  for (let i = 0; i < count; i++) {
    layout.colors.push(place(i, rand, position, rotation, scale))
    layout.matrices.push(new Matrix4().compose(origin, rotation, scale))
    position.toArray(layout.treePositions, i * 3)

    // 爆散：壓扁的星雲，由內而外漸疏，少數飛得更遠
    randomDirection(rand, dir)
    const r = 2 + 6.5 * rand() + 4 * rand() ** 5
    layout.explodePositions.set([dir.x * r, dir.y * r * 0.68, dir.z * r], i * 3)

    randomDirection(rand, dir)
    layout.seeds.set([dir.x, dir.y, dir.z, rand()], i * 4)
  }
  return layout
}

const UP = new Vector3(0, 1, 0)

export function createLeaves(count: number) {
  const dir = new Vector3()
  return createLayout(count, 11, (_i, rand, position, rotation, scale) => {
    const t = 1 - Math.sqrt(rand()) // 底部較寬，需要較多葉片
    const angle = rand() * Math.PI * 2
    const r = treeRadius(t) * Math.sqrt(0.22 + 0.78 * rand())
    position.set(Math.cos(angle) * r, BASE_Y + t * TREE_HEIGHT, Math.sin(angle) * r)

    // 八面體拉長成針葉狀，朝外並略微下垂
    dir.set(
      Math.cos(angle) + (rand() - 0.5) * 0.7,
      -0.45 + (rand() - 0.5) * 0.7,
      Math.sin(angle) + (rand() - 0.5) * 0.7,
    )
    rotation.setFromUnitVectors(UP, dir.normalize())
    const s = 0.085 + rand() * 0.075
    scale.set(s, s * (1.5 + rand() * 0.9), s)

    return pickColor(rand, [
      ['#12694c', 0.46],
      ['#1f8f68', 0.28],
      ['#0d4a45', 0.18],
      ['#9cc7bd', 0.08],
    ])
  })
}

export function createOrnaments(count: number, seed: number, size: number) {
  const euler = new Euler()
  return createLayout(count, seed, (_i, rand, position, rotation, scale) => {
    const t = (1 - Math.sqrt(rand())) * 0.96
    const angle = rand() * Math.PI * 2
    const r = treeRadius(t) * (0.9 + rand() * 0.16)
    position.set(Math.cos(angle) * r, BASE_Y + t * TREE_HEIGHT, Math.sin(angle) * r)
    rotation.setFromEuler(euler.set(rand() * 6.28, rand() * 6.28, rand() * 6.28))
    // 多數很小、少數較大，避免尺寸均勻而顯得呆板
    scale.setScalar(size * (0.55 + 1.1 * rand() ** 3))

    return pickColor(rand, [
      ['#ffffff', 0.45],
      ['#d9ccff', 0.35],
      ['#b79cff', 0.2],
    ])
  })
}

export function createRibbon(count: number) {
  // 圓錐螺旋：先累計弧長，再等距取樣，讓上下疏密一致
  const point = (t: number, out: Vector3) => {
    const angle = t * RIBBON_TURNS * Math.PI * 2
    const r = TREE_RADIUS * (1 - t) * 1.16 + 0.22
    return out.set(Math.cos(angle) * r, BASE_Y + 0.2 + t * (TREE_HEIGHT - 0.2), Math.sin(angle) * r)
  }
  const steps = 2000
  const lengths = [0]
  const a = point(0, new Vector3())
  const b = new Vector3()
  for (let i = 1; i <= steps; i++) {
    lengths.push(lengths[i - 1] + point(i / steps, b).distanceTo(a))
    a.copy(b)
  }
  const euler = new Euler()
  let cursor = 0

  return createLayout(count, 47, (i, rand, position, rotation, scale) => {
    const target = (i / (count - 1)) * lengths[steps]
    while (cursor < steps && lengths[cursor] < target) cursor++
    point(cursor / steps, position)
    position.x += (rand() - 0.5) * 0.05
    position.y += (rand() - 0.5) * 0.05
    position.z += (rand() - 0.5) * 0.05
    rotation.setFromEuler(euler.set(rand() * 6.28, rand() * 6.28, rand() * 6.28))
    scale.setScalar(0.034 + rand() * 0.022)
    return new Color('#ffffff')
  })
}
