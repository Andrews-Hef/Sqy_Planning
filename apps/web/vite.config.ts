import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const API = process.env.API_URL ?? 'http://localhost:3000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Same origin as in production (Caddy proxies /api and /socket.io).
    proxy: {
      '/api': API,
      '/socket.io': { target: API, ws: true },
    },
  },
})
