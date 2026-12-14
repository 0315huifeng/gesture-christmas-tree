import type { RefObject } from 'react'
import type { HandPose } from '../gesture/classify'

/** 位置由追蹤迴圈直接寫入 transform；這裡只負責隨手勢改變外觀 */
export function HandCursor({ ref, pose }: { ref: RefObject<HTMLDivElement | null>; pose: HandPose | null }) {
  const ring = {
    OPEN: 'size-16 border-2 border-frost',
    GRAB: 'size-7 border-[6px] border-lilac',
    POINT: 'size-11 border-2 border-dashed border-frost',
    NONE: 'size-11 border border-mist',
  }[pose ?? 'NONE']

  return (
    <div
      ref={ref}
      aria-hidden
      className={`pointer-events-none fixed top-0 left-0 z-30 transition-opacity duration-200 ${pose ? 'opacity-100' : 'opacity-0'}`}
    >
      <div
        className={`absolute -translate-1/2 rounded-full transition-[width,height,border-width,border-color] duration-200 ${ring}`}
      />
      <div className="absolute size-1.5 -translate-1/2 rounded-full bg-frost" />
    </div>
  )
}
