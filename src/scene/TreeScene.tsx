import './safeOutput' // 必須最先載入
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ExtrudeGeometry, Fog, MathUtils, Shape, type Group, type Mesh } from 'three'
import { interaction, type TreeState } from '../interaction'
import { TREE_HEIGHT } from './layout'
import { morphUniforms } from './morphMaterial'
import { Particles } from './Particles'
import { Snow } from './Snow'
import { Snowman } from './Snowman'

const MORPH_SECONDS = 1.9
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

function TopStar() {
  const ref = useRef<Mesh>(null)
  const geometry = useMemo(() => {
    const shape = new Shape()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.2 : 0.48
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2
      shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r)
    }
    shape.closePath()
    return new ExtrudeGeometry(shape, {
      depth: 0.04,
      bevelThickness: 0.12,
      bevelSize: 0.1,
      bevelSegments: 1,
    }).center()
  }, [])

  useFrame(() => {
    // 最後 35% 才出現，像是樹完成後點亮
    const s = MathUtils.smoothstep(morphUniforms.uTree.value, 0.65, 1)
    ref.current!.scale.setScalar(Math.max(s, 0.0001))
    ref.current!.rotation.y = (1 - s) * 5
  })

  return (
    <mesh ref={ref} geometry={geometry} position={[0, TREE_HEIGHT / 2 + 0.5, 0]}>
      <meshStandardMaterial
        color="#ffffff"
        metalness={0.6}
        roughness={0.15}
        emissive="#cbb8ff"
        emissiveIntensity={0.9}
      />
    </mesh>
  )
}

function Rig({ state }: { state: TreeState }) {
  const group = useRef<Group>(null)
  const motion = useRef({ target: 0, velocity: 0 })

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05) // 切換分頁回來時避免暴衝
    const u = morphUniforms
    const goal = state === 'TREE' ? 1 : 0
    const step = dt / MORPH_SECONDS
    u.uTree.value += MathUtils.clamp(goal - u.uTree.value, -step, step)
    u.uTime.value += dt
    if (!reducedMotion.matches) u.uSpin.value = (u.uSpin.value + dt * 0.7) % (Math.PI * 2)

    // 拖曳：1:1 跟隨輸入；放開後帶慣性滑行，最後回到緩慢自轉
    const m = motion.current
    const moved = Number.isFinite(interaction.pendingRotation) ? interaction.pendingRotation : 0
    interaction.pendingRotation = 0
    m.target += moved
    if (interaction.dragging) {
      m.velocity = MathUtils.lerp(m.velocity, moved / Math.max(dt, 0.001), 1 - Math.exp(-10 * dt))
    } else {
      const idle = reducedMotion.matches ? 0 : 0.12
      m.velocity = MathUtils.damp(m.velocity, idle, 1.6, dt)
      m.target += m.velocity * dt
    }
    group.current!.rotation.y = MathUtils.damp(group.current!.rotation.y, m.target, 14, dt)
  })

  return (
    <group ref={group}>
      <Particles />
      <TopStar />
    </group>
  )
}

const MIN_ZOOM = 0.55
const MAX_ZOOM = 1.8

/** 依螢幕比例決定基準距離（直式較遠），再套用手勢或滾輪的縮放 */
function CameraRig() {
  const scene = useThree((s) => s.scene)
  const zoom = useRef({ target: 0, current: 0 }) // 對數，0 = 原始大小

  useEffect(() => {
    scene.fog = new Fog('#0a0911')
    return () => {
      scene.fog = null
    }
  }, [scene])

  useFrame(({ camera, size }, delta) => {
    const z = zoom.current
    z.target = MathUtils.clamp(
      z.target + (Number.isFinite(interaction.pendingZoom) ? interaction.pendingZoom : 0),
      Math.log(MIN_ZOOM),
      Math.log(MAX_ZOOM),
    )
    interaction.pendingZoom = 0
    z.current = MathUtils.damp(z.current, z.target, 9, Math.min(delta, 0.05))

    const base = Math.max(20, 12 / (size.width / size.height) + 7)
    const distance = base / Math.exp(z.current)
    camera.position.set(0, 1.2, distance)
    camera.lookAt(0, 0.1, 0)
    // 霧跟著鏡頭距離走，拉遠時樹才不會變暗
    if (scene.fog instanceof Fog) {
      scene.fog.near = distance - 5
      scene.fog.far = distance + 14
    }
  })
  return null
}

/** 第一幀畫完（著色器編譯完成）後通知外層 */
function ReadySignal({ onReady }: { onReady: () => void }) {
  const frames = useRef(0)
  useFrame(() => {
    if (++frames.current === 3) onReady()
  })
  return null
}

/** 顯示卡負載過高或驅動重置時，瀏覽器會收回繪圖環境，畫面從此空白；偵測到就重建 */
function ContextGuard({ onLost }: { onLost: () => void }) {
  const canvas = useThree((s) => s.gl.domElement)
  useEffect(() => {
    let timer = 0
    const handle = () => {
      timer = window.setTimeout(onLost, 600) // 稍等驅動恢復
    }
    canvas.addEventListener('webglcontextlost', handle)
    return () => {
      // 場景卸載時 R3F 會主動釋放環境，先移除監聽以免誤判
      canvas.removeEventListener('webglcontextlost', handle)
      clearTimeout(timer)
    }
  }, [canvas, onLost])
  return null
}

const MIN_DPR = 0.8
const MAX_DPR = Math.min(window.devicePixelRatio, 1.75)

interface Props {
  state: TreeState
  snowing: boolean
  snowman: boolean
  onReady: () => void
  /** 顯示卡中斷繪圖，需要重建整個場景 */
  onContextLost: () => void
}

export default function TreeScene({ state, snowing, snowman, onReady, onContextLost }: Props) {
  const [dpr, setDpr] = useState(Math.min(1.25, MAX_DPR))
  return (
    <Canvas
      dpr={dpr}
      camera={{ fov: 42, near: 0.1, far: 80, position: [0, 1.2, 20] }}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={['#0a0911']} />
      <CameraRig />
      <ContextGuard onLost={onContextLost} />
      <ReadySignal onReady={onReady} />
      {/* 依實際幀率調整解析度；來回震盪三次後固定，避免畫質跳動 */}
      <PerformanceMonitor
        bounds={() => [45, 57]}
        flipflops={3}
        onDecline={() => setDpr((d) => Math.max(MIN_DPR, d - 0.15))}
        onIncline={() => setDpr((d) => Math.min(MAX_DPR, d + 0.15))}
      />
      <Rig state={state} />
      <Snow active={snowing} />
      <Snowman active={snowman} />

      <directionalLight position={[6, 9, 8]} intensity={2.2} color="#fff6ea" />
      <directionalLight position={[-8, 2, -5]} intensity={2.6} color="#a98bff" />

      {/* 程式化攝影棚燈箱，金屬反射不依賴外部 HDR 檔 */}
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#14111f']} />
        <Lightformer form="rect" intensity={5} position={[0, 7, 4]} scale={[9, 2, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={4} position={[7, 1, 3]} scale={[1.2, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={5} color="#a88aff" position={[-7, 1, 1]} scale={[2, 9, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={3} color="#bfe9ff" position={[2, 0, -8]} scale={[8, 2, 1]} target={[0, 0, 0]} />
        <Lightformer form="ring" intensity={4} position={[-3, 3, 8]} scale={1.6} target={[0, 0, 0]} />
      </Environment>

      <EffectComposer multisampling={2}>
        <Bloom mipmapBlur intensity={0.7} luminanceThreshold={1} luminanceSmoothing={0.3} radius={0.65} />
        <Vignette offset={0.3} darkness={0.6} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  )
}
