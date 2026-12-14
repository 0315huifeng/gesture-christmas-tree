export type TreeState = 'TREE' | 'EXPLODE'

/**
 * 每幀都在變動的輸入資料。刻意不放進 React state：
 * 手勢迴圈與滑鼠事件寫入，useFrame 讀取，避免每秒數十次的重新渲染。
 */
export const interaction = {
  /** 尚未被場景消耗的旋轉量（弧度） */
  pendingRotation: 0,
  /** 尚未被場景消耗的縮放量（對數，正值放大） */
  pendingZoom: 0,
  /** 是否正在拖曳（手掌張開或滑鼠按住） */
  dragging: false,
}

/** 手掌橫越整個畫面時的旋轉量（弧度），數值越大越靈敏 */
export const HAND_SENSITIVITY = 9
/** 手掌遠近的縮放靈敏度；1 = 手看起來大一倍，場景也放大一倍 */
export const ZOOM_SENSITIVITY = 1.4
/** 滑鼠橫越整個視窗時的旋轉量（弧度） */
export const POINTER_SENSITIVITY = 6
