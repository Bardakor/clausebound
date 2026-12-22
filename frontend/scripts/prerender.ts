/** Writes the pages that need no server into dist, after `vite build`. Everything else opens app.html. */
import { mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

process.env.NODE_ENV = 'production'
const PAGES = { '/': 'index', '/how-it-works': 'how-it-works', '/privacy': 'privacy', '/404': '404' }
/** Pages worth finding from a search engine. A visitor's own claims are not. */
const PUBLIC = ['/', '/how-it-works', '/policies', '/evaluation', '/privacy']

const out = await mkdtemp('node_modules/.prerender-')
await build({ build: { ssr: 'src/prerender.tsx', outDir: out, copyPublicDir: false }, logLevel: 'warn' })
const { render } = (await import(pathToFileURL(join(out, 'prerender.js')).href)) as {
  render: (path: string) => Promise<string>
}

const shell = await readFile('dist/index.html', 'utf8')
await rename('dist/index.html', 'dist/app.html')
const assets = await readdir('dist/assets')
const asset = (start: string, end: string) => {
  const found = assets.find((name) => name.startsWith(start) && name.endsWith(end))
  if (!found) throw new Error(`No ${start}*${end} in dist/assets`)
  return `/assets/${found}`
}
const chunk: Record<string, string> = {
  '/': 'Landing-',
  '/how-it-works': 'HowItWorks-',
  '/privacy': 'Privacy-',
}
const fonts = ['geist-latin-wght-normal', 'geist-mono-latin-wght-normal']
  .map(
    (name) =>
      `<link rel="preload" as="font" type="font/woff2" crossorigin href="${asset(name, '.woff2')}">`,
  )
  .join('')

for (const [path, file] of Object.entries(PAGES)) {
  const html = await render(path)
  if (html.includes('style="')) throw new Error(`${path} has an inline style, which the policy blocks`)
  // React puts the title and the tags of the head in front of the page.
  const head = /^(?:<title>.*?<\/title>|<meta [^>]*>|<link [^>]*>)*/.exec(html)?.[0] ?? ''
  if (!head.includes('<title>')) throw new Error(`${path} has no title`)
  const code = chunk[path]
    ? `<link rel="modulepreload" crossorigin href="${asset(chunk[path], '.js')}">`
    : ''
  await writeFile(
    `dist/${file}.html`,
    shell
      .replace(/<title>.*?<\/title>/, () => head + fonts + code)
      .replace('<div id="root"></div>', () => `<div id="root">${html.slice(head.length)}</div>`),
  )
}

const site = process.env.VITE_SITE_URL
const urls = PUBLIC.map((path) => `<url><loc>${site}${path}</loc></url>`).join('')
await writeFile(
  'dist/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`,
)
await writeFile(
  'dist/robots.txt',
  `User-agent: *\nDisallow: /api/\nDisallow: /claims\nDisallow: /overview\n\nSitemap: ${site}/sitemap.xml\n`,
)
await rm(out, { recursive: true })
