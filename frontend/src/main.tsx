import { startTransition } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { App, routes } from './routes'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root')

const router = createBrowserRouter(routes)
const app = (
  <App>
    <RouterProvider router={router} />
  </App>
)
if (root.hasChildNodes()) {
  // The page was written at build time. It stays on screen until the code of the page has arrived.
  const ready =
    router.state.initialized || new Promise((done) => router.subscribe((s) => s.initialized && done(s)))
  await ready
  // In a transition React works in short slices, so a tap is answered meanwhile.
  startTransition(() => {
    hydrateRoot(root, app)
  })
} else {
  createRoot(root).render(app)
}
