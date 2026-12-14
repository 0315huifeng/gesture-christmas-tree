import type { RefObject } from 'react'
import type { HandPose } from '../gesture/classify'
import type { TrackingStatus } from '../gesture/useHandTracking'

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  status: TrackingStatus
  error: string
  pose: HandPose | null
  onStart: () => void
  onStop: () => void
}

const POSE_TEXT: Record<HandPose, string> = {
  OPEN: '左右旋轉，前後縮放，托起堆雪人',
  GRAB: '握拳／捏合',
  POINT: '食指繞一圈，切換下雪',
  NONE: '偵測到手，請比出手勢',
}

export function CameraPanel({ videoRef, overlayRef, status, error, pose, onStart, onStop }: Props) {
  const on = status === 'on'
  return (
    <section
      aria-label="手勢相機"
      className="fixed right-4 bottom-4 z-20 w-36 overflow-hidden rounded-lg border border-line bg-panel sm:right-6 sm:bottom-6 sm:w-64"
    >
      <div className="relative grid aspect-4/3">
        {/* 影像與骨架一起鏡像，讓左右方向符合直覺；只供觀看，不可攔截底下按鈕的點擊 */}
        <div className={`pointer-events-none absolute inset-0 -scale-x-100 transition-opacity duration-300 ${on ? 'opacity-100' : 'opacity-0'}`}>
          <video ref={videoRef} muted playsInline className="size-full object-cover" />
          <canvas ref={overlayRef} className="absolute inset-0 size-full object-cover" />
        </div>

        {!on && (
          <div className="flex flex-col items-center justify-center gap-3 p-3 text-center text-xs leading-relaxed text-mist sm:text-sm">
            {status === 'loading' ? (
              <p role="status">正在啟動相機與手勢模型…</p>
            ) : (
              <>
                <p role={error ? 'alert' : undefined}>{error || '影像只在這台裝置上處理，不會上傳。'}</p>
                <button
                  type="button"
                  onClick={onStart}
                  className="cursor-pointer rounded-md bg-lilac px-4 py-2 text-sm font-semibold text-night transition-colors hover:bg-frost"
                >
                  {error ? '再試一次' : '開啟相機'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {on && (
        <div className="flex min-h-10 items-center justify-between gap-2 border-t border-line py-1 pr-1 pl-3 text-xs">
          <span role="status">{pose ? POSE_TEXT[pose] : '請將手舉到鏡頭前'}</span>
          <button
            type="button"
            onClick={onStop}
            className="shrink-0 cursor-pointer rounded px-2 py-1.5 text-mist transition-colors hover:text-frost"
          >
            關閉
          </button>
        </div>
      )}
    </section>
  )
}
