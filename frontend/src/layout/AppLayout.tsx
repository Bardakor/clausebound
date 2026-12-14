import { useQuery } from '@tanstack/react-query'
import { NavLink, Outlet, ScrollRestoration } from 'react-router'
import type { Schemas } from '@/api/client'
import { session, useStartOver } from '@/api/queries'
import { Loaded } from '@/components/States'
import { Wordmark } from './Wordmark'

const PAGES = [
  ['/overview', 'Overview'],
  ['/claims', 'Claims'],
  ['/policies', 'Policies'],
  ['/evaluation', 'Evaluation'],
  ['/how-it-works', 'How it works'],
] as const

export function AppLayout() {
  const workspace = useQuery(session)
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-20 rounded-control bg-print px-4 py-3 text-desk focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to the content
      </a>
      <header className="sticky top-0 z-10 border-b border-line bg-desk">
        <div className="mx-auto flex max-w-7xl items-center gap-x-8 px-4 sm:px-8 max-md:flex-wrap">
          <Wordmark />
          <nav
            aria-label="Main"
            className="-mx-4 flex overflow-x-auto px-4 max-md:order-last max-md:w-screen"
          >
            {PAGES.map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                className="-mb-px flex h-12 items-center border-b-2 border-transparent px-3 text-sm whitespace-nowrap text-print-soft hover:text-print md:h-[calc(3.5rem+1px)] aria-[current=page]:border-print aria-[current=page]:font-semibold aria-[current=page]:text-print"
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 outline-none sm:px-8"
      >
        <Outlet />
      </main>
      {workspace.data && <Notice {...workspace.data} />}
      <ScrollRestoration />
    </div>
  )
}

/** Claims live in a visitor's workspace, so nothing about them is requested before there is one. */
export function WithWorkspace() {
  return (
    <Loaded query={useQuery(session)} what="your workspace">
      {() => <Outlet />}
    </Loaded>
  )
}

function Notice({ mode, provider }: Schemas['Session']) {
  const startOver = useStartOver()
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-1 px-4 py-4 text-xs text-print-soft sm:px-8">
        <p className="max-w-3xl">
          Experimental demo. People, providers, policies and invoices are invented.{' '}
          {mode === 'deterministic'
            ? 'A scripted reader stands in for the language model, so every visit gives the same result.'
            : `Documents are read by ${provider}.`}{' '}
          This workspace is yours alone and is deleted after a day.
        </p>
        <button
          type="button"
          disabled={startOver.isPending}
          onClick={() => startOver.mutate()}
          className="min-h-11 font-semibold text-print underline decoration-line-strong underline-offset-4 hover:decoration-print"
        >
          {startOver.isPending ? 'Resetting…' : 'Reset the demo'}
        </button>
        {startOver.error && (
          <p role="alert" className="w-full text-stop">
            {startOver.error.message}
          </p>
        )}
      </div>
    </footer>
  )
}
