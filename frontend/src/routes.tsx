import { QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, StrictMode } from 'react'
import { Outlet, type RouteObject, ScrollRestoration } from 'react-router'
import { queryClient } from './api/queries'
import { AppLayout, WithWorkspace } from './layout/AppLayout'
import { Crashed, NotFound } from './pages/NotFound'

/** Around the router, in the browser and when pages are written at build time. */
export function App({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </StrictMode>
  )
}

function Root() {
  return (
    <>
      <Outlet />
      {/* Each full load has the key "default". Without the address, a page would open where another was left. */}
      <ScrollRestoration getKey={({ key, pathname }) => (key === 'default' ? pathname : key)} />
    </>
  )
}

export const routes: RouteObject[] = [
  {
    element: <Root />,
    errorElement: <Crashed />,
    HydrateFallback: () => null,
    children: [
      { path: '/', lazy: () => import('./pages/Landing') },
      {
        element: <AppLayout />,
        children: [
          {
            element: <WithWorkspace />,
            children: [
              { path: '/overview', lazy: () => import('./pages/Overview') },
              { path: '/claims', lazy: () => import('./pages/Claims') },
              { path: '/claims/new', lazy: () => import('./pages/NewClaim') },
              {
                path: '/claims/:reference',
                lazy: () => import('./pages/claim/Claim'),
                children: [
                  { index: true, lazy: () => import('./pages/claim/Review') },
                  { path: 'steps', lazy: () => import('./pages/claim/Steps') },
                  { path: 'history', lazy: () => import('./pages/claim/History') },
                  { path: 'letter', lazy: () => import('./pages/claim/Letter') },
                ],
              },
            ],
          },
          { path: '/policies/:policy?', lazy: () => import('./pages/Policies') },
          { path: '/evaluation', lazy: () => import('./pages/Evaluation') },
          { path: '/how-it-works', lazy: () => import('./pages/HowItWorks') },
          { path: '/privacy', lazy: () => import('./pages/Privacy') },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]
