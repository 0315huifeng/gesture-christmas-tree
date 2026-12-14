import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { useCallback, useEffect, useRef, useState } from 'react'
import { HAND_SENSITIVITY, interaction, ZOOM_SENSITIVITY } from '../interaction'
import { createPoseFilter, type HandPose } from './classify'
import { createCircleDetector } from './circle'
import { createLiftDetector } from './lift'
import { createZoomTracker, palmScale } from './palmScale'

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

export type TrackingStatus = 'off' | 'loading' | 'on' | 'error'

async function createLandmarker(): Promise<HandLandmarker> {
  // 動態載入：不開相機的人不必下載這包程式
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')
  const fileset = await FilesetResolver.forVisionTasks(new URL(`${import.meta.env.BASE_URL}wasm`, document.baseURI).href)
  const create = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numHands: 1,
    })
  return create('GPU').catch(() => create('CPU'))
}

function describeError(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') return '相機權限被拒絕。請在網址列允許使用相機，再試一次。'
  if (name === 'NotFoundError') return '找不到相機。請接上相機後再試一次。'
  if (name === 'NotReadableError') return '相機正被其他程式使用。請關閉該程式後再試一次。'
  if (!navigator.mediaDevices) return '需要 HTTPS 或 localhost 才能使用相機。'
  return '手勢模型載入失敗。請檢查網路連線後再試一次。'
}

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
]

function drawHand(canvas: HTMLCanvasElement, video: HTMLVideoElement, hand?: NormalizedLandmark[]) {
  const { videoWidth: w, videoHeight: h } = video
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, w, h)
  if (!hand) return
  ctx.strokeStyle = '#c9b8ff'
  ctx.fillStyle = '#ffffff'
  ctx.lineWidth = w / 160
  ctx.beginPath()
  for (const [a, b] of BONES) {
    ctx.moveTo(hand[a].x * w, hand[a].y * h)
    ctx.lineTo(hand[b].x * w, hand[b].y * h)
  }
  ctx.stroke()
  for (const p of hand) {
    ctx.beginPath()
    ctx.arc(p.x * w, p.y * h, w / 110, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** 手移動太快時模型會短暫跟丟；這段時間內找回就接續原本的拖曳（毫秒） */
const LOST_GRACE_MS = 300

/** 取畫面中央 76% 對應整個視窗，手不必伸到鏡頭邊緣 */
const toScreen = (v: number) => Math.min(1, Math.max(0, (v - 0.12) / 0.76))

export interface GestureHandlers {
  onPose: (pose: HandPose) => void
  /** 食指畫完一圈 */
  onCircle: () => void
  /** 張開的手掌往上托起 */
  onLift: () => void
}

export function useHandTracking(handlers: GestureHandlers) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const handlersRef = useRef(handlers)
  const [status, setStatus] = useState<TrackingStatus>('off')
  const [error, setError] = useState('')
  /** null = 畫面中沒有手 */
  const [pose, setPose] = useState<HandPose | null>(null)

  useEffect(() => {
    handlersRef.current = handlers
  }, [handlers])

  const stop = useCallback(() => {
    cleanupRef.current?.()
    cleanupRef.current = null
    setPose(null)
    setStatus('off')
  }, [])

  const start = useCallback(async () => {
    cleanupRef.current?.()
    let cancelled = false
    let raf = 0
    let stream: MediaStream | undefined
    let landmarker: HandLandmarker | undefined

    const cleanup = () => {
      cancelled = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((track) => track.stop())
      landmarker?.close()
      landmarker = undefined
      interaction.dragging = false
      if (videoRef.current) videoRef.current.srcObject = null
    }
    cleanupRef.current = cleanup
    setError('')
    setStatus('loading')

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      if (cancelled) return cleanup()
      const video = videoRef.current!
      video.srcObject = stream
      await video.play()
      landmarker = await createLandmarker()
      if (cancelled) return cleanup()
    } catch (cause) {
      if (cancelled) return
      console.error(cause)
      cleanup()
      setError(describeError(cause))
      setStatus('error')
      return
    }

    // 使用者中途拔除相機或收回權限
    stream.getVideoTracks()[0].onended = () => {
      cleanup()
      setPose(null)
      setError('相機連線中斷。請重新開啟相機。')
      setStatus('error')
    }
    setStatus('on')

    const filter = createPoseFilter()
    const zoom = createZoomTracker()
    const circle = createCircleDetector()
    const lift = createLiftDetector()
    const cursor = { x: 0, y: 0 }
    let lastVideoTime = -1
    let lastPose: HandPose | null = null
    /** 上一個明確的手勢（不含 NONE） */
    let lastIntent: HandPose | null = null
    let lastOpen = 0
    let lastPalmX: number | null = null
    let lastSeen = 0
    let lastPoint = 0

    const tick = () => {
      raf = requestAnimationFrame(tick)
      const video = videoRef.current
      if (!video || !landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return
      lastVideoTime = video.currentTime
      const now = performance.now()

      const result = landmarker.detectForVideo(video, now)
      const hand = result.landmarks[0] as NormalizedLandmark[] | undefined
      const world = result.worldLandmarks[0]
      if (overlayRef.current) drawHand(overlayRef.current, video, hand)

      let nextPose: HandPose | null = null
      if (hand && world) {
        lastSeen = now
        nextPose = filter.update(world)
        const aspect = video.videoWidth / video.videoHeight
        const palm = Math.hypot((hand[9].x - hand[0].x) * aspect, hand[9].y - hand[0].y)

        // 手掌水平位移 → 旋轉。x 取反以符合鏡像畫面
        const palmX = 1 - (hand[0].x + hand[5].x + hand[9].x + hand[13].x + hand[17].x) / 5
        const open = nextPose === 'OPEN'
        if (open && lastPalmX !== null) {
          const dx = palmX - lastPalmX
          if (Math.abs(dx) > 0.0015) interaction.pendingRotation += dx * HAND_SENSITIVITY
        }
        lastPalmX = open ? palmX : null

        // 手掌前後移動 → 縮放，與旋轉同時作用
        if (open) {
          const scale = palmScale(hand, world, aspect)
          interaction.pendingZoom += zoom.update(scale) * ZOOM_SENSITIVITY
        } else {
          zoom.reset()
        }
        interaction.dragging = open

        // 手掌往上托起
        if (open) {
          lastOpen = now
          if (lift.update(hand[9].x * aspect, hand[9].y, palm, now)) handlersRef.current.onLift()
        } else if (now - lastOpen > LOST_GRACE_MS) {
          lift.reset()
        }

        // 食指繞圈；短暫誤判成其他姿勢時保留軌跡，超過寬限才重來
        if (nextPose === 'POINT') {
          lastPoint = now
          if (circle.update(hand[8].x * aspect, hand[8].y, palm, now)) handlersRef.current.onCircle()
        } else if (now - lastPoint > LOST_GRACE_MS) {
          circle.reset()
        }

        // 遊標：移動越快跟得越緊，靜止時平滑去抖
        const x = toScreen(1 - hand[8].x) * window.innerWidth
        const y = toScreen(hand[8].y) * window.innerHeight
        const jump = Math.hypot(x - cursor.x, y - cursor.y)
        const follow = lastPose === null ? 1 : Math.min(0.9, 0.25 + jump / 120)
        cursor.x += (x - cursor.x) * follow
        cursor.y += (y - cursor.y) * follow
        if (cursorRef.current) {
          cursorRef.current.style.transform = `translate3d(${cursor.x}px, ${cursor.y}px, 0)`
        }
      } else if (now - lastSeen < LOST_GRACE_MS) {
        nextPose = lastPose
      } else {
        filter.reset()
        zoom.reset()
        circle.reset()
        lift.reset()
        lastIntent = null
        lastPalmX = null
        interaction.dragging = false
      }

      if (nextPose !== lastPose) {
        lastPose = nextPose
        setPose(nextPose)
        // 張開 → 辨識不明 → 張開，視為同一次動作；否則托起後會被重新打散
        if (nextPose && nextPose !== 'NONE' && !(nextPose === 'OPEN' && lastIntent === 'OPEN')) {
          lastIntent = nextPose
          handlersRef.current.onPose(nextPose)
        }
      }
    }
    tick()
  }, [])

  useEffect(() => () => cleanupRef.current?.(), [])

  return { videoRef, overlayRef, cursorRef, status, error, pose, start, stop }
}
