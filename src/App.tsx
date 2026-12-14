import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { HandPose } from './gesture/classify'
import { useHandTracking } from './gesture/useHandTracking'
import { interaction, POINTER_SENSITIVITY, type TreeState } from './interaction'
import { CameraPanel } from './ui/CameraPanel'
import { HandCursor } from './ui/HandCursor'
import { StateSwitch } from './ui/StateSwitch'

// 3D 部分較大，延後載入讓介面先出現
const TreeScene = lazy(() => import('./scene/TreeScene'))

export default function App() {
  // 先以散落狀態進場，隨即聚攏成樹
  const [state, setState] = useState<TreeState>('EXPLODE')
  const [snowing, setSnowing] = useState(false)
  const [snowman, setSnowman] = useState(false)
  /** 改變時整個 3D 場景會重新建立 */
  const [sceneKey, setSceneKey] = useState(0)
  const rebuildScene = useCallback(() => setSceneKey((k) => k + 1), [])
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => setState('TREE'), 600)
    return () => clearTimeout(timer)
  }, [ready])

  const toggleSnow = useCallback(() => setSnowing((on) => !on), [])
  const changeState = useCallback((next: TreeState) => {
    setState(next)
    if (next === 'EXPLODE') setSnowman(false) // 打散時雪人也一起化回雪花
  }, [])
  const toggleSnowman = useCallback(() => setSnowman((on) => !on), [])

  const handlers = useMemo(
    () => ({
      onPose: (pose: HandPose) => {
        if (pose === 'GRAB') changeState('TREE')
        if (pose === 'OPEN') changeState('EXPLODE')
      },
      onCircle: toggleSnow,
      onLift: () => {
        // 手掌張開時樹是散開的；托起時讓樹聚攏，雪人才不會被粒子淹沒
        setState('TREE')
        setSnowing(true)
        setSnowman(true)
      },
    }),
    [changeState, toggleSnow],
  )
  const { start, stop, cursorRef, ...tracking } = useHandTracking(handlers)

  const lastX = useRef<number | null>(null)
  const onPointerDown = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    lastX.current = e.clientX
    interaction.dragging = true
  }
  const onPointerMove = (e: PointerEvent) => {
    if (lastX.current === null) return
    interaction.pendingRotation += ((e.clientX - lastX.current) / window.innerWidth) * POINTER_SENSITIVITY
    lastX.current = e.clientX
  }
  const endDrag = () => {
    lastX.current = null
    interaction.dragging = false
  }

  return (
    <main className="h-full font-sans select-none">
      <h1 className="sr-only">手勢聖誕樹</h1>
      <div
        className="h-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(e) => (interaction.pendingZoom -= e.deltaY * 0.001)}
      >
        <Suspense>
          <TreeScene
            key={sceneKey}
            state={state} snowing={snowing} snowman={snowman}
            onReady={onReady}
            onContextLost={rebuildScene}
          />
        </Suspense>
      </div>
      <p
        role="status"
        className={`pointer-events-none fixed inset-0 grid place-items-center text-sm text-mist transition-opacity duration-500 ${ready ? 'opacity-0' : ''}`}
      >
        {ready ? '' : '正在準備場景…'}
      </p>
      <StateSwitch
        state={state}
        onChange={changeState}
        snowing={snowing}
        onSnowToggle={toggleSnow}
        snowman={snowman}
        onSnowmanToggle={toggleSnowman}
      />
      <CameraPanel {...tracking} onStart={start} onStop={stop} />
      <HandCursor ref={cursorRef} pose={tracking.pose} />
    </main>
  )
}
