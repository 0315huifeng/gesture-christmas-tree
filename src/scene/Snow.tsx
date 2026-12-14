import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BoxGeometry, InstancedBufferAttribute, InstancedMesh, MathUtils, MeshStandardMaterial } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const COUNT = 1100
const FADE_SECONDS = 2.2

/** 六角雪花：三根細長方體交叉 */
export function createFlakeGeometry() {
  return mergeGeometries(
    [0, 1, 2].map((i) => new BoxGeometry(2, 0.26, 0.26).rotateZ((i * Math.PI) / 3)),
  )
}

function createSnow() {
  const uniforms = { uSnow: { value: 0 }, uFall: { value: 0 } }

  const geometry = createFlakeGeometry()
  const spots = new Float32Array(COUNT * 4)
  const spins = new Float32Array(COUNT * 4)
  for (let i = 0; i < COUNT; i++) {
    // x、z 位置，w 為落下起點；前緣停在 z = 7，放大時不會貼到鏡頭
    spots.set([MathUtils.randFloatSpread(30), Math.random(), MathUtils.randFloat(-13, 7), Math.random()], i * 4)
    const a = Math.random() * Math.PI * 2
    const z = MathUtils.randFloatSpread(2)
    const r = Math.sqrt(1 - z * z)
    spins.set([r * Math.cos(a), r * Math.sin(a), z, Math.random()], i * 4)
  }
  geometry.setAttribute('aSpot', new InstancedBufferAttribute(spots, 4))
  geometry.setAttribute('aSpin', new InstancedBufferAttribute(spins, 4))

  const material = new MeshStandardMaterial({
    color: '#ffffff',
    metalness: 0.2,
    roughness: 0.35,
    emissive: '#dcd6ff',
    emissiveIntensity: 0.45,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute vec4 aSpot;
        attribute vec4 aSpin;
        uniform float uSnow;
        uniform float uFall;
        vec3 snowSpin(vec3 v) {
          float a = aSpin.w * 6.2831 + uFall * (0.4 + aSpin.w);
          return v * cos(a) + cross(aSpin.xyz, v) * sin(a) + aSpin.xyz * dot(aSpin.xyz, v) * (1.0 - cos(a));
        }`,
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = snowSpin(objectNormal);')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        float height = 19.0;
        float progress = fract(aSpot.y + uFall * (0.9 + aSpin.w * 0.9) / height);
        // 各片先後出現；上下邊界縮小，循環時看不出跳動
        float show = smoothstep(aSpot.w * 0.8, aSpot.w * 0.8 + 0.2, uSnow)
          * smoothstep(0.0, 0.06, progress) * smoothstep(1.0, 0.94, progress);
        vec3 center = vec3(aSpot.x, height * (0.5 - progress), aSpot.z);
        center.x += sin(uFall * 0.7 + aSpot.w * 6.2831) * 0.6;
        center.z += cos(uFall * 0.5 + aSpin.w * 6.2831) * 0.4;
        float size = mix(0.06, 0.15, aSpin.w * aSpin.w) * show;
        vec4 mvPosition = modelViewMatrix * vec4(snowSpin(transformed) * size + center, 1.0);
        gl_Position = projectionMatrix * mvPosition;`,
      )
  }
  material.customProgramCacheKey = () => 'snow'

  const mesh = new InstancedMesh(geometry, material, COUNT)
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

/** 不放進可旋轉的群組：轉動樹時雪仍筆直落下 */
export function Snow({ active }: { active: boolean }) {
  const { mesh, uniforms } = useMemo(createSnow, [])

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const step = dt / FADE_SECONDS
    uniforms.uSnow.value += MathUtils.clamp(Number(active) - uniforms.uSnow.value, -step, step)
    uniforms.uFall.value += dt
    // 以數量歸零代替隱藏：著色器在載入時就編譯好，第一次下雪不會卡頓
    mesh.count = uniforms.uSnow.value > 0 ? COUNT : 0
  })

  useEffect(
    () => () => {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    },
    [mesh],
  )

  return <primitive object={mesh} dispose={null} />
}
