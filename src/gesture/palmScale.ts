import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

type Point = Pick<NormalizedLandmark, 'x' | 'y' | 'z'>

/** 手掌骨架線段（不含手指，避免手指彎曲影響） */
const PALM = [
  [0, 5],
  [0, 9],
  [0, 17],
  [5, 17],
] as const

/**
 * 手掌遠近：畫面上的大小 ÷ 真實大小，越靠近鏡頭越大。
 * 兩者同樣只取 xy 投影，手掌傾斜時會一起變短而互相抵消，
 * 所以轉動手腕不會被誤認成前後移動。
 */
export function palmScale(image: Point[], world: Point[], aspect: number) {
  let onScreen = 0
  let real = 0
  for (const [a, b] of PALM) {
    onScreen += Math.hypot((image[a].x - image[b].x) * aspect, image[a].y - image[b].y)
    real += Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y)
  }
  return onScreen / Math.max(real, 1e-4)
}

/** 回傳每幀的縮放變化量（對數）。小於死區的抖動忽略，緩慢移動仍會累積生效 */
export function createZoomTracker(deadZone = 0.025) {
  let smooth: number | null = null
  let anchor = 0
  return {
    update(scale: number) {
      const value = Math.log(scale)
      if (!Number.isFinite(value)) return 0
      if (smooth === null) {
        smooth = anchor = value
        return 0
      }
      smooth += (value - smooth) * 0.35
      const offset = smooth - anchor
      const delta = Math.sign(offset) * Math.max(0, Math.abs(offset) - deadZone)
      anchor += delta
      return delta
    },
    reset() {
      smooth = null
    },
  }
}
