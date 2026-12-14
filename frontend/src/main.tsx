import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { queryClient } from './api/queries'
import { AppLayout, WithWorkspace } from './layout/AppLayout'
import { Crashed, NotFound } from './pages/NotFound'
import './index.css'

const router = createBrowserRouter([
  {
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
                ],
              },
            ],
          },
          { path: '/policies/:policy?', lazy: () => import('./pages/Policies') },
          { path: '/evaluation', lazy: () => import('./pages/Evaluation') },
          { path: '/how-it-works', lazy: () => import('./pages/HowItWorks') },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root')
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
