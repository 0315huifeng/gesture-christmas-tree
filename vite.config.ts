import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 相對路徑：讓網站放在 GitHub Pages 的子目錄也能運作
export default defineConfig({ base: './', plugins: [react(), tailwindcss()] })
