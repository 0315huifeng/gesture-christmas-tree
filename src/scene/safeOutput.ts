import { ShaderChunk } from 'three'

/**
 * 單一像素若算出 NaN 或無限大，Bloom 的模糊會把它擴散到整個畫面，看起來就是全黑。
 * dithering_fragment 是所有內建材質與後製著色器的最後一段，在這裡統一攔截。
 * 用位元判斷而非 isnan()：後者可能被顯示卡驅動最佳化掉。
 *
 * 必須在任何材質編譯之前匯入。
 */
const GUARD = /* glsl */ `
{
  uvec4 bits = floatBitsToUint(gl_FragColor) & uvec4(0x7fffffffu);
  if (any(greaterThanEqual(bits, uvec4(0x7f800000u)))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(16.0));
}
`

if (!ShaderChunk.dithering_fragment.includes(GUARD)) {
  ShaderChunk.dithering_fragment += GUARD
}
