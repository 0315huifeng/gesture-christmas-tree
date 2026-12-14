interface Step {
  x: number
  y: number
  /** 與前一段移動方向的夾角（帶正負號） */
  turn: number
  time: number
}

/** 一圈必須在這段時間內畫完（毫秒） */
const WINDOW_MS = 2200
/** 手指停下超過這段時間才能再次觸發；連續繞很多圈只算一次（毫秒） */
const REARM_MS = 500
/** 以下長度皆以手掌長度為單位，與手離鏡頭的遠近無關 */
const MIN_STEP = 0.12
const MIN_SIZE = 0.45

/**
 * 偵測指尖是否畫出一圈：累計移動方向的轉角，接近一整圈即成立（平滑會吃掉起頭一小段，故門檻略低於 360°）。
 * 來回揮動會出現急轉而歸零；直線移動則沒有轉角，所以都不會誤觸。
 */
export function createCircleDetector() {
  let steps: Step[] = []
  let heading: number | null = null
  let armed = true
  // 先平滑再取樣：關節點的逐幀抖動會被誤認成急轉
  let smooth: { x: number; y: number; unit: number } | null = null

  const clear = () => {
    steps = []
    heading = null
  }

  return {
    /** x、y 為已修正長寬比的畫面座標，palm 為同座標下的手掌長度 */
    update(rawX: number, rawY: number, palm: number, time: number): boolean {
      smooth ??= { x: rawX, y: rawY, unit: palm }
      smooth.x += (rawX - smooth.x) * 0.55
      smooth.y += (rawY - smooth.y) * 0.55
      smooth.unit += (palm - smooth.unit) * 0.15
      const { x, y, unit } = smooth
      const last = steps.at(-1)
      if (!last) {
        steps.push({ x, y, turn: 0, time })
        return false
      }
      if (time - last.time > REARM_MS) {
        armed = true
        clear()
        steps.push({ x, y, turn: 0, time })
        return false
      }
      const dx = x - last.x
      const dy = y - last.y
      if (Math.hypot(dx, dy) < MIN_STEP * unit) return false

      const direction = Math.atan2(dy, dx)
      let turn = heading === null ? 0 : direction - heading
      turn = Math.atan2(Math.sin(turn), Math.cos(turn))
      heading = direction
      if (Math.abs(turn) > Math.PI * 0.6) steps = [] // 急轉：不是圓
      steps.push({ x, y, turn: steps.length ? turn : 0, time })
      steps = steps.filter((s) => time - s.time < WINDOW_MS)

      const total = steps.reduce((sum, s) => sum + s.turn, 0)
      if (!armed || Math.abs(total) < Math.PI * 1.55) return false

      const xs = steps.map((s) => s.x)
      const ys = steps.map((s) => s.y)
      const width = Math.max(...xs) - Math.min(...xs)
      const height = Math.max(...ys) - Math.min(...ys)
      if (Math.min(width, height) < MIN_SIZE * unit) return false
      armed = false
      return true
    },
    reset() {
      clear()
      smooth = null
      armed = true
    },
  }
}
