import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  MeshStandardMaterial,
  Vector3,
  type Group,
} from 'three'
import { TREE_HEIGHT } from './layout'
import { createFlakeGeometry } from './Snow'

const COUNT = 2600
const FORM_SECONDS = 3
const MELT_SECONDS = 1.6

/** 由下到上三顆雪球；appear 是在整體進度中開始成形的時間點 */
const BALLS = [
  { radius: 1.55, y: 1.4, appear: 0.3 },
  { radius: 1.12, y: 3.45, appear: 0.48 },
  { radius: 0.82, y: 5.05, appear: 0.64 },
]
const TOP = 5.9

function createBody() {
  const uniforms = { uMan: { value: 0 }, uTime: { value: 0 } }
  const geometry = createFlakeGeometry()
  const home = new Float32Array(COUNT * 4)
  const air = new Float32Array(COUNT * 4)
  const p = new Vector3()
  const center = new Vector3()
  const areas = BALLS.map((b) => b.radius ** 2)
  const totalArea = areas.reduce((a, b) => a + b)

  for (let i = 0; i < COUNT; i++) {
    // 依表面積分配到三顆球，並捨去藏在相鄰雪球裡的點
    let hidden = true
    while (hidden) {
      let roll = Math.random() * totalArea
      const index = Math.max(0, areas.findIndex((a) => (roll -= a) <= 0))
      const ball = BALLS[index]
      p.randomDirection().multiplyScalar(ball.radius * MathUtils.randFloat(0.97, 1.03))
      p.y += ball.y
      hidden = BALLS.some((b, j) => j !== index && p.distanceTo(center.set(0, b.y, 0)) < b.radius * 0.96)
    }
    home.set([p.x, p.y, p.z, Math.random()], i * 4)
    // 凝聚前散布在整個雪景中
    air.set(
      [MathUtils.randFloat(-8, 20), MathUtils.randFloat(-1, 14), MathUtils.randFloat(-9, 6), Math.random()],
      i * 4,
    )
  }
  geometry.setAttribute('aHome', new InstancedBufferAttribute(home, 4))
  geometry.setAttribute('aAir', new InstancedBufferAttribute(air, 4))

  const material = new MeshStandardMaterial({
    color: '#e4e6f6',
    roughness: 0.45,
    metalness: 0.1,
    emissive: '#b9b4dd',
    emissiveIntensity: 0.12,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute vec4 aHome;
        attribute vec4 aAir;
        uniform float uMan;
        uniform float uTime;
        // 由腳到頭依序成形，呼應手往上托的動作
        float gather() {
          float delay = 0.62 * (aHome.y / ${TOP.toFixed(1)}) + 0.12 * aHome.w;
          return smoothstep(0.0, 1.0, clamp((uMan - delay * 0.75) / 0.42, 0.0, 1.0));
        }
        vec3 tumble(vec3 v, float g) {
          vec3 axis = normalize(aAir.xyz + vec3(0.01, 0.02, 0.03));
          float a = aHome.w * 6.2831 + uTime * (1.0 - g) * 1.5;
          return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a));
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nfloat g = gather();\nobjectNormal = tumble(objectNormal, g);',
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        vec3 center = mix(aAir.xyz, aHome.xyz, g);
        center.y -= (1.0 - g) * uMan * 1.5;
        // 繞著雪人旋入
        float swirl = (1.0 - g) * g * 5.0;
        center.xz = mat2(cos(swirl), sin(swirl), -sin(swirl), cos(swirl)) * center.xz;
        float size = mix(0.07, 0.13, aAir.w) * smoothstep(0.0, 0.1, uMan);
        vec4 mvPosition = modelViewMatrix * vec4(tumble(transformed, g) * size + center, 1.0);
        gl_Position = projectionMatrix * mvPosition;`,
      )
  }
  material.customProgramCacheKey = () => 'snowman'

  const mesh = new InstancedMesh(geometry, material, COUNT)
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

/** 多面體雪球：重算法線讓每一面都是平的，與樹的寶石切面一致 */
function createCore(radius: number) {
  const geometry = new IcosahedronGeometry(radius * 0.97, 3)
  geometry.computeVertexNormals()
  return geometry
}

/** 帶一點回彈的出現效果 */
function pop(progress: number, start: number, length = 0.14) {
  const t = MathUtils.clamp((progress - start) / length, 0, 1) - 1
  return Math.max(0.0001, 1 + 2.2 * t ** 3 + 1.2 * t ** 2)
}

const EYES = [-0.28, 0.28]
const GEMS = [3.05, 3.5, 3.95]

export function Snowman({ active }: { active: boolean }) {
  const { mesh, uniforms } = useMemo(createBody, [])
  const cores = useMemo(() => BALLS.map((b) => createCore(b.radius)), [])
  const root = useRef<Group>(null)
  const solid = useRef<Group>(null)
  const coreRefs = useRef<Group>(null)
  const face = useRef<Group>(null)
  const arms = useRef<Group>(null)
  const scarf = useRef<Group>(null)
  const hat = useRef<Group>(null)

  useFrame(({ size }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const step = dt / (active ? FORM_SECONDS : MELT_SECONDS)
    const man = uniforms.uMan
    man.value += MathUtils.clamp(Number(active) - man.value, -step, step)
    uniforms.uTime.value += dt

    const v = man.value
    mesh.count = v > 0 ? COUNT : 0
    solid.current!.visible = v > 0
    coreRefs.current!.children.forEach((core, i) => {
      core.scale.setScalar(Math.max(0.0001, MathUtils.smoothstep(v, BALLS[i].appear, BALLS[i].appear + 0.24)))
    })
    arms.current!.scale.setScalar(pop(v, 0.76))
    scarf.current!.scale.setScalar(pop(v, 0.8))
    face.current!.scale.setScalar(pop(v, 0.84))
    hat.current!.scale.setScalar(pop(v, 0.86))

    // 站在樹的左側；螢幕較窄時縮小並往中間、往前靠，確保不會跑出畫面
    const aspect = size.width / size.height
    const halfWidth = Math.max(20, 12 / aspect + 7) * Math.tan(MathUtils.degToRad(21)) * aspect
    const x = Math.min(6.6, halfWidth - 2.6)
    const narrow = x < 5.5
    root.current!.position.set(-x, -TREE_HEIGHT / 2 - 0.15, narrow ? 4 : 1)
    root.current!.scale.setScalar(narrow ? 0.72 : 0.92)
  })

  useEffect(
    () => () => {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
      cores.forEach((c) => c.dispose())
    },
    [mesh, cores],
  )

  return (
    <group ref={root} rotation-y={0.28}>
      <primitive object={mesh} dispose={null} />
      <group ref={solid}>
        <group ref={coreRefs}>
          {BALLS.map((ball, i) => (
            <mesh key={ball.y} geometry={cores[i]} position-y={ball.y}>
              <meshStandardMaterial color="#d3d6ec" roughness={0.6} metalness={0.05} />
            </mesh>
          ))}
        </group>

        <group ref={face} position={[0, 5.05, 0]}>
          {EYES.map((x) => (
            <mesh key={x} position={[x, 0.2, 0.8]}>
              <octahedronGeometry args={[0.12]} />
              <meshStandardMaterial color="#16131f" roughness={0.1} metalness={0.8} />
            </mesh>
          ))}
          <mesh position={[0, -0.04, 1.14]} rotation-x={Math.PI / 2}>
            <coneGeometry args={[0.13, 0.75, 6]} />
            <meshStandardMaterial color="#ff8a3d" roughness={0.35} metalness={0.2} />
          </mesh>
          {GEMS.map((y) => (
            <mesh key={y} position={[0, y - 5.05, 1.14 - Math.abs(y - 3.5) * 0.18]}>
              <icosahedronGeometry args={[0.13]} />
              <meshStandardMaterial color="#8f6bff" roughness={0.08} metalness={0.8} />
            </mesh>
          ))}
        </group>

        <group ref={arms} position={[0, 3.6, 0]}>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.95, 0.1, 0]} rotation-z={side * -0.95}>
              <mesh position-y={0.75}>
                <cylinderGeometry args={[0.05, 0.08, 1.5, 5]} />
                <meshStandardMaterial color="#6a4a3a" roughness={0.6} metalness={0.3} />
              </mesh>
              {[-0.6, 0.6].map((angle) => (
                <mesh key={angle} position={[angle * -0.3, 1.5, 0]} rotation-z={angle}>
                  <cylinderGeometry args={[0.03, 0.05, 0.5, 5]} />
                  <meshStandardMaterial color="#6a4a3a" roughness={0.6} metalness={0.3} />
                </mesh>
              ))}
            </group>
          ))}
        </group>

        <group ref={scarf} position={[0, 4.36, 0]}>
          <mesh rotation-x={Math.PI / 2}>
            <torusGeometry args={[0.72, 0.2, 6, 18]} />
            <meshStandardMaterial color="#7a54e8" roughness={0.45} metalness={0.4} />
          </mesh>
          <mesh position={[0.42, -0.5, 0.95]} rotation={[-0.12, 0.3, 0.12]}>
            <boxGeometry args={[0.36, 0.95, 0.12]} />
            <meshStandardMaterial color="#7a54e8" roughness={0.45} metalness={0.4} />
          </mesh>
        </group>

        <group ref={hat} position={[0, 5.72, 0]} rotation-z={0.1}>
          <mesh>
            <cylinderGeometry args={[0.98, 0.98, 0.1, 16]} />
            <meshStandardMaterial color="#2b2640" roughness={0.3} metalness={0.8} />
          </mesh>
          <mesh position-y={0.5}>
            <cylinderGeometry args={[0.66, 0.6, 1, 16]} />
            <meshStandardMaterial color="#2b2640" roughness={0.3} metalness={0.8} />
          </mesh>
          <mesh position-y={0.17}>
            <cylinderGeometry args={[0.63, 0.63, 0.22, 16]} />
            <meshStandardMaterial color="#c9b8ff" roughness={0.2} metalness={0.7} />
          </mesh>
        </group>
      </group>
    </group>
  )
}
