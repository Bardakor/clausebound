import { createReadStream } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import vercel from '../vercel.json' with { type: 'json' }

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))
const api = process.env.API_URL ?? 'http://localhost:8010'

// Social previews need an absolute address. Vercel gives the production domain at build time.
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL
process.env.VITE_SITE_URL ??= domain ? `https://${domain}` : 'http://localhost:5180'

/** The built site as Vercel serves it: the headers and rewrites of vercel.json, then a real 404. */
const asDeployed: Plugin = {
  name: 'as-deployed',
  configurePreviewServer({ middlewares }) {
    middlewares.use((request, response, next) => {
      const { pathname, search } = new URL(request.url ?? '/', 'http://localhost')
      if (pathname !== '/' && pathname.endsWith('/') && !pathname.startsWith('/api/')) {
        // "//host/" would be read as another site.
        const location = pathname.replace(/^\/+|\/+$/g, '')
        response.writeHead(308, { location: `/${location}${search}` }).end()
        return
      }
      const page = pathname.split('/')[1] ?? ''
      if (['overview', 'claims', 'policies', 'evaluation'].includes(page)) request.url = '/app.html'
      if (['how-it-works', 'privacy'].includes(page)) request.url = `/${page}.html`
      if (!page) request.url = '/index.html'
      next()
    })
    return () =>
      middlewares.use((_, response) => {
        response.writeHead(404, { 'content-type': 'text/html' })
        createReadStream(path('./dist/404.html')).pipe(response)
      })
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), asDeployed],
  resolve: {
    alias: {
      '@reports': path('../backend/clausebound/data/evaluation'),
      '@': path('./src'),
    },
  },
  server: { port: 5180, proxy: { '/api': api }, fs: { allow: ['..'] } },
  preview: {
    port: 5181,
    proxy: { '/api': api },
    headers: Object.fromEntries(
      vercel.headers.flatMap((rule) => rule.headers.map((h) => [h.key, h.value])),
    ),
  },
  test: { include: ['src/**/*.test.ts'] },
})
