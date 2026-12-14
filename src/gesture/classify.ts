import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

export type HandPose = 'OPEN' | 'GRAB' | 'POINT' | 'NONE'
type Point = Pick<NormalizedLandmark, 'x' | 'y' | 'z'>

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

const FINGERS = [
  [8, 6],
  [12, 10],
  [16, 14],
  [20, 18],
] as const // [指尖, 第二關節]

/**
 * 以 MediaPipe 的 worldLandmarks（公尺、以手為原點）判斷手勢，
 * 因此不受手與鏡頭的距離、畫面長寬比影響。
 */
export function classifyHand(world: Point[], previous: HandPose): HandPose {
  const wrist = world[0]
  const palm = distance(wrist, world[9])
  const reach = FINGERS.map(([tip, pip]) => distance(world[tip], wrist) / distance(world[pip], wrist))
  const extended = reach.filter((r) => r > 1.15).length
  const curled = reach.filter((r) => r < 1).length
  const pinch = distance(world[4], world[8]) / palm

  // 遲滯：進入捏合要夠近，離開要夠遠，避免在臨界值抖動
  if (pinch < (previous === 'GRAB' ? 0.45 : 0.3)) return 'GRAB'
  // 食指也要收起才算握拳，單指移動遊標時才不會誤觸
  if (curled >= 3 && reach[0] < 1.1) return 'GRAB'
  if (extended >= 4 && pinch > 0.6) return 'OPEN'
  // 只伸出食指
  if (reach[0] > 1.15 && curled >= 2 && reach[1] < 1.1) return 'POINT'
  return 'NONE'
}

/** 同一姿勢連續出現數幀才採用，濾掉單幀誤判 */
export function createPoseFilter(framesNeeded = 3) {
  let stable: HandPose = 'NONE'
  let candidate: HandPose = 'NONE'
  let frames = 0
  return {
    update(world: Point[]): HandPose {
      const raw = classifyHand(world, stable)
      frames = raw === candidate ? frames + 1 : 1
      candidate = raw
      if (frames >= framesNeeded) stable = raw
      return stable
    },
    reset() {
      stable = candidate = 'NONE'
      frames = 0
    },
  }
}
