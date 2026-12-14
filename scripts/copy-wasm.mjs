// 將 MediaPipe 的 WASM 複製到 public/，確保版本永遠與 npm 套件一致
import { cpSync } from 'node:fs'
cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/wasm', { recursive: true })
