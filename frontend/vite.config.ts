import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))
const api = process.env.API_URL ?? 'http://localhost:8010'

// Social previews need an absolute address. Vercel gives the production domain at build time.
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL
process.env.VITE_SITE_URL ??= domain ? `https://${domain}` : 'http://localhost:5180'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@report': path('../backend/clausebound/data/evaluation/deterministic.json'),
      '@': path('./src'),
    },
  },
  server: { port: 5180, proxy: { '/api': api }, fs: { allow: ['..'] } },
  preview: { port: 5181, proxy: { '/api': api } },
  test: { include: ['src/**/*.test.ts'] },
})
