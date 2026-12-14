import { useEffect, useMemo } from 'react'
import {
  BoxGeometry,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  TetrahedronGeometry,
  type BufferGeometry,
  type Material,
} from 'three'
import { createLeaves, createOrnaments, createRibbon, type ParticleLayout } from './layout'
import { applyMorph } from './morphMaterial'

export const COUNTS = { leaves: 6000, cubes: 620, icosahedrons: 520, ribbon: 1300 }

function buildMesh(geometry: BufferGeometry, material: Material, layout: ParticleLayout) {
  geometry.setAttribute('aTree', new InstancedBufferAttribute(layout.treePositions, 3))
  geometry.setAttribute('aExplode', new InstancedBufferAttribute(layout.explodePositions, 3))
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(layout.seeds, 4))
  const mesh = new InstancedMesh(geometry, material, layout.count)
  for (let i = 0; i < layout.count; i++) {
    mesh.setMatrixAt(i, layout.matrices[i])
    mesh.setColorAt(i, layout.colors[i])
  }
  // 位移在 shader 內計算，CPU 端的包圍球不準確
  mesh.frustumCulled = false
  return mesh
}

function buildAll() {
  return [
    // 樹葉：半霧面金屬
    buildMesh(
      new OctahedronGeometry(1),
      applyMorph(new MeshStandardMaterial({ metalness: 0.85, roughness: 0.42 })),
      createLeaves(COUNTS.leaves),
    ),
    // 立方體：鏡面
    buildMesh(
      new BoxGeometry(1.5, 1.5, 1.5),
      applyMorph(new MeshStandardMaterial({ metalness: 1, roughness: 0.05 }), 1),
      createOrnaments(COUNTS.cubes, 23, 0.12),
    ),
    // 二十面體：帶虹彩的寶石
    buildMesh(
      new IcosahedronGeometry(1),
      applyMorph(
        new MeshPhysicalMaterial({
          metalness: 0.75,
          roughness: 0.06,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          iridescence: 0.7,
          iridescenceIOR: 1.7,
        }),
        1,
      ),
      createOrnaments(COUNTS.icosahedrons, 31, 0.135),
    ),
    // 絲帶：自發光，供 Bloom 產生柔光
    buildMesh(
      new TetrahedronGeometry(1),
      applyMorph(
        new MeshStandardMaterial({
          metalness: 0.2,
          roughness: 0.3,
          emissive: '#efe9ff',
          emissiveIntensity: 1.5,
        }),
      ),
      createRibbon(COUNTS.ribbon),
    ),
  ]
}

export function Particles() {
  const meshes = useMemo(buildAll, [])

  // dispose 只釋放 GPU 資源；StrictMode 重新掛載時 three 會自動重新上傳
  useEffect(
    () => () => {
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        ;(mesh.material as Material).dispose()
        mesh.dispose()
      }
    },
    [meshes],
  )

  return meshes.map((mesh) => <primitive key={mesh.uuid} object={mesh} dispose={null} />)
}
