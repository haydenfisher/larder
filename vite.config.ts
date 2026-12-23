import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// "demo" mode keeps everything in one browser (GitHub Pages); the normal build syncs through the Worker.
export default defineConfig(({ mode }) => ({ base: './', plugins: [react()], define: { __DEMO__: mode === 'demo' } }))
