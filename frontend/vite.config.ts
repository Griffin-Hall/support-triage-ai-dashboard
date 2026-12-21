import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { privateIntake } from './scripts/privateIntake'

// https://vitejs.dev/config/
export default defineConfig(({mode})=>({
  plugins: [react(), ...(mode==='private' ? [privateIntake()] : [])],
  server: {
    fs: { allow: [".", "../backend/src/orderDomain.ts","../backend/src/studio.ts","../backend/src/localParser.ts"] },
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.TRIAGE_API_TARGET || 'http://127.0.0.1:3001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
}))
