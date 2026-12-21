import { useQuery } from '@tanstack/react-query'
import { ChevronLeft } from 'lucide-react'
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router'
import type { Schemas } from '@/api/client'
import { claim as claimQuery } from '@/api/queries'
import { useAnalysis } from '@/api/useAnalysis'
import { Loaded } from '@/components/States'
import { Status } from '@/components/Status'
import { count, day } from '@/lib/format'

type Context = { claim: Schemas['ClaimDetail']; analysis: ReturnType<typeof useAnalysis> }

export const useClaim = () => useOutletContext<Context>()

export function Component() {
  const { reference = '' } = useParams()
  // The key gives each claim its own state, so nothing carries over from the previous one.
  return <Claim key={reference} reference={reference} />
}

function Claim({ reference }: { reference: string }) {
  const query = useQuery(claimQuery(reference))
  const analysis = useAnalysis(reference)
  return (
    <Loaded query={query} what={reference}>
      {(claim) => (
        <>
          <title>{`${claim.member_name}, ${reference} | Clausebound`}</title>
          <Header {...claim} />
          <Outlet context={{ claim, analysis } satisfies Context} />
        </>
      )}
    </Loaded>
  )
}

function Header(claim: Schemas['ClaimDetail']) {
  const steps = claim.runs.at(-1)?.steps.length ?? 0
  const tabs = [
    { to: '.', label: 'Review' },
    { to: 'steps', label: steps ? `Analysis, ${count(steps, 'step')}` : 'Analysis' },
    { to: 'history', label: 'History' },
  ]
  const attached = claim.attachments.length ? `, with a ${claim.attachments.join(' and a ')}` : ''
  return (
    <header className="mb-8">
      <Link
        to="/claims"
        className="-ml-1 inline-flex min-h-8 items-center gap-1 text-sm text-print-soft hover:text-print"
      >
        <ChevronLeft aria-hidden className="size-4" /> Claims
      </Link>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-display text-2xl font-bold tracking-[-0.01em]">
          {claim.member_name}{' '}
          <span className="font-sans text-xl font-normal text-print-faint">{claim.reference}</span>
        </h1>
        <Status name={claim.status} />
      </div>
      <p className="mt-1 text-print-soft">
        {claim.title}. Sent {day(claim.submitted_on)}
        {attached}.
      </p>
      <nav aria-label="Claim" className="mt-5 flex gap-1 border-b border-line">
        {tabs.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '.'}
            replace
            preventScrollReset
            className="-mb-px flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm whitespace-nowrap text-print-soft first:pl-0 hover:text-print aria-[current=page]:border-print aria-[current=page]:font-semibold aria-[current=page]:text-print"
          >
            {label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
