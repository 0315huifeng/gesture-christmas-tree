interface Sample {
  x: number
  y: number
  time: number
}

/** 托起動作必須在這段時間內完成（毫秒） */
const WINDOW_MS = 1200
/** 手掌張開並停留這麼久後才開始計算，避免「把手舉進鏡頭」被當成托起（毫秒） */
const SETTLE_MS = 350
/** 往上移動的距離，以手掌長度為單位 */
const MIN_RISE = 1

/** 偵測張開的手掌往上托：上升夠多，而且以垂直方向為主 */
export function createLiftDetector() {
  let samples: Sample[] = []
  let openSince: number | null = null

  return {
    /** x、y 為已修正長寬比的畫面座標（y 向下），palm 為同座標下的手掌長度 */
    update(x: number, y: number, palm: number, time: number): boolean {
      openSince ??= time
      if (time - openSince < SETTLE_MS) return false
      samples = samples.filter((s) => time - s.time < WINDOW_MS)
      samples.push({ x, y, time })
      const lifted = samples.some((s) => {
        const rise = s.y - y
        return rise > MIN_RISE * palm && Math.abs(x - s.x) < rise * 0.6
      })
      if (lifted) samples = []
      return lifted
    },
    reset() {
      samples = []
      openSince = null
    },
  }
}
