import { useQuery } from '@tanstack/react-query'
import { FileText, FlaskConical, Inbox, ScrollText, Waypoints } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { session, useStartOver } from '@/api/queries'
import { Loaded } from '@/components/States'
import { Wordmark } from './Wordmark'

const PAGES = [
  ['/overview', 'Overview', Inbox],
  ['/claims', 'Claims', FileText],
  ['/policies', 'Policies', ScrollText],
  ['/evaluation', 'Tests', FlaskConical],
  ['/how-it-works', 'How it works', Waypoints],
] as const

/** A row that scrolls on a small screen, a column at the side of a large one. */
export function Menu() {
  return PAGES.map(([to, label, Icon]) => (
    <NavLink
      key={to}
      to={to}
      className="flex h-11 items-center gap-2.5 rounded-control px-2.5 text-sm max-sm:px-2 whitespace-nowrap text-print-soft hover:text-print aria-[current=page]:font-medium aria-[current=page]:text-print xl:h-9 xl:hover:bg-well xl:aria-[current=page]:bg-print/6"
    >
      <Icon aria-hidden strokeWidth={1.75} className="size-4 shrink-0 max-xl:hidden" />
      {label}
    </NavLink>
  ))
}

export function AppLayout() {
  return (
    <div className="xl:grid xl:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-20 rounded-control bg-print px-4 py-3 text-desk focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to the content
      </a>
      <header className="sticky top-0 z-10 border-b border-line bg-desk px-4 sm:px-8 xl:h-dvh xl:border-r xl:border-b-0 xl:px-3 xl:py-2 print:hidden">
        <div className="flex items-center gap-x-6 max-md:flex-wrap xl:flex-col xl:items-stretch">
          <div className="xl:px-2.5">
            <Wordmark />
          </div>
          <nav
            aria-label="Main"
            className="flex gap-x-1 overflow-x-auto max-sm:gap-x-0 max-md:-mx-4 max-md:w-screen max-md:px-2 max-md:pb-1 sm:max-md:-mx-8 sm:max-md:px-6 xl:mt-2 xl:flex-col xl:gap-y-0.5"
          >
            <Menu />
          </nav>
        </div>
      </header>
      <div className="min-w-0">
        <main
          id="main"
          tabIndex={-1}
          // At least one screen high, so that the footer does not jump while a page loads.
          className="mx-auto min-h-dvh w-full max-w-6xl px-4 py-8 outline-none sm:px-8 xl:py-10 print:min-h-0 print:p-0"
        >
          <Outlet />
        </main>
        <Notice />
      </div>
    </div>
  )
}

/** Claims live in a visitor's workspace, so nothing about them is requested before there is one. The
 * other pages open none, and set no cookie. */
export function WithWorkspace() {
  return (
    <Loaded query={useQuery(session)} what="your workspace">
      {() => <Outlet />}
    </Loaded>
  )
}

function Notice() {
  // Never asks for a workspace itself.
  const { data: workspace } = useQuery({ ...session, enabled: false })
  const startOver = useStartOver()
  const navigate = useNavigate()
  // Null until the question has been asked once.
  const [asking, setAsking] = useState<boolean | null>(null)
  const link =
    'min-h-11 font-medium text-print underline decoration-line-strong underline-offset-4 hover:decoration-print'

  async function reset() {
    // Leave first: the claim on screen may not exist in the new workspace.
    await navigate('/overview')
    document.getElementById('main')?.focus()
    startOver.mutate(undefined, { onSuccess: () => setAsking(null) })
  }
  return (
    <footer className="border-t border-line print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-1 px-4 py-4 text-xs text-print-soft sm:px-8">
        <p className="max-w-3xl">
          An experiment. People, providers, policies and invoices are invented.{' '}
          {workspace?.mode === 'live'
            ? `Invoices are read by ${workspace.provider}.`
            : 'A small script reads the invoices in place of an AI, so every visit gives the same result.'}{' '}
          {workspace && 'This desk is yours alone and closes after a day. '}
          <Link to="/privacy" className="underline underline-offset-4">
            What is kept
          </Link>
        </p>
        {!workspace ? null : asking ? (
          <p className="flex flex-wrap items-center gap-x-4 text-print">
            Erase your decisions and the claims you added?
            <button type="button" disabled={startOver.isPending} onClick={reset} className={link}>
              {startOver.isPending ? 'Resetting…' : 'Yes, start again'}
            </button>
            {/* biome-ignore lint/a11y/noAutofocus: the question takes the place of the button that asked it */}
            <button type="button" autoFocus onClick={() => setAsking(false)} className={link}>
              Cancel
            </button>
          </p>
        ) : (
          <button
            type="button"
            // biome-ignore lint/a11y/noAutofocus: cancelling brings this button back
            autoFocus={asking === false}
            onClick={() => setAsking(true)}
            className={link}
          >
            Reset the demo
          </button>
        )}
        {startOver.error && (
          <p role="alert" className="w-full text-stop">
            {startOver.error.message}
          </p>
        )}
      </div>
    </footer>
  )
}
