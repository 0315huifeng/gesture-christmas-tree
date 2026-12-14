import type { Material } from 'three'

/** 所有粒子共用同一組 uniform，每幀只需更新這三個數值 */
export const morphUniforms = {
  /** 1 = 聖誕樹，0 = 爆散 */
  uTree: { value: 0 },
  uTime: { value: 0 },
  /** 自轉角，於 0..2π 循環 */
  uSpin: { value: 0 },
}

const HEADER = /* glsl */ `
attribute vec3 aTree;
attribute vec3 aExplode;
attribute vec4 aSeed;
uniform float uTree;
uniform float uTime;
uniform float uSpin;
uniform float uIdleSpin;

vec3 spinAround(vec3 v, vec3 axis, float angle) {
  float c = cos(angle);
  return v * c + cross(axis, v) * sin(angle) + axis * dot(axis, v) * (1.0 - c);
}

// 每顆粒子有不同延遲，聚散時才有層次
float treeAmount() {
  float stagger = 0.7;
  return smoothstep(0.0, 1.0, clamp(uTree * (1.0 + stagger) - aSeed.w * stagger, 0.0, 1.0));
}

// 整數倍速，uSpin 循環時不會跳動
float spinAngle(float tree) {
  float speed = aSeed.w < 0.33 ? -1.0 : (aSeed.w < 0.66 ? 1.0 : 2.0);
  return uSpin * speed * max(1.0 - tree, uIdleSpin);
}
`

/**
 * 把「樹形 ↔ 爆散」的位移與自轉注入標準 PBR 材質。
 * 運算全在 GPU，8000+ 個實例不需逐幀上傳矩陣。
 */
export function applyMorph<T extends Material>(material: T, idleSpin = 0): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, morphUniforms, { uIdleSpin: { value: idleSpin } })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HEADER}`)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        float mTree = treeAmount();
        float mSpin = spinAngle(mTree);
        objectNormal = spinAround(objectNormal, aSeed.xyz, mSpin);`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        transformed = spinAround(transformed, aSeed.xyz, mSpin);`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        float mSeed = aSeed.w * 6.2831;
        vec3 mDrift = vec3(
          sin(uTime * 0.50 + mSeed),
          cos(uTime * 0.42 + mSeed * 3.0),
          sin(uTime * 0.36 + mSeed * 5.0)
        ) * 0.28 * (1.0 - mTree);
        vec3 mCenter = mix(aExplode, aTree, mTree) + mDrift;
        // 中途繞樹幹旋入，兩端為零
        mCenter = spinAround(mCenter, vec3(0.0, 1.0, 0.0), sin(mTree * 3.14159) * 1.3);
        vec4 mvPosition = modelViewMatrix * vec4((instanceMatrix * vec4(transformed, 1.0)).xyz + mCenter, 1.0);
        gl_Position = projectionMatrix * mvPosition;`,
      )
    // 限制單一像素亮度：鏡面正對光源時數值極大，會被 Bloom 放大成光團
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `outgoingLight = min(outgoingLight, vec3(2.4));
      #include <opaque_fragment>`,
    )
  }
  material.customProgramCacheKey = () => 'tree-morph'
  return material
}
