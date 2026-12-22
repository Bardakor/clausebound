import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { claims, overview } from '@/api/queries'
import { ButtonLink } from '@/components/Button'
import { ClaimRows } from '@/components/ClaimRows'
import { Page } from '@/components/Page'
import { Empty, Loaded } from '@/components/States'
import { count, euros } from '@/lib/format'
import { SCENARIOS } from '@/lib/scenarios'

export function Component() {
  const query = useQuery(overview)
  return (
    <Loaded query={query} what="the overview">
      {(data) => <Overview {...data} />}
    </Loaded>
  )
}

function Overview(data: Schemas['Overview']) {
  const open = data.to_analyse + data.review + data.ready
  return (
    <Page
      title={open ? `${count(open, 'claim')} to deal with` : 'Nothing left to deal with'}
      lead={
        data.review
          ? `This is the desk of a health insurer. ${count(data.review, 'claim')} ${data.review === 1 ? 'has' : 'have'} no routine answer and ${data.review === 1 ? 'waits' : 'wait'} for your decision.`
          : 'This is the desk of a health insurer. No claim is waiting for your decision right now.'
      }
      actions={
        <ButtonLink to="/claims/new" look="plain">
          Add a claim
        </ButtonLink>
      }
    >
      <StartHere />

      <section className="mt-14">
        <h2 className="mb-3 text-lg font-medium">Claims waiting, oldest first</h2>
        <Queue {...data} />
        <div className="mt-4">
          {data.next_claims.length ? (
            <>
              <ClaimRows claims={data.next_claims} />
              {open > data.next_claims.length && (
                <ButtonLink to="/claims" look="quiet" className="mt-2">
                  See every claim
                </ButtonLink>
              )}
            </>
          ) : (
            <Empty>
              <p>Every claim has been decided.</p>
              <ButtonLink to="/claims/new" look="quiet">
                Add a claim to continue
              </ButtonLink>
            </Empty>
          )}
        </div>
        {data.decided > 0 && (
          <p className="mt-4 text-sm text-print-soft">
            Signed so far: {count(data.decided, 'claim')}, {euros(data.paid_cents)} paid.{' '}
            {data.followed === data.decided
              ? 'Every decision followed the recommendation.'
              : `${data.followed} of ${data.decided} decisions followed the recommendation.`}
          </p>
        )}
      </section>
    </Page>
  )
}

/** Four claims that show what the desk is for. Signing one ticks it off, in any order. */
function StartHere() {
  const { data: all = [] } = useQuery(claims)
  const isDone = (to: string) =>
    all.some((c) => to.endsWith(c.reference) && ['paid', 'refused', 'waiting'].includes(c.status))
  const done = SCENARIOS.filter(({ to }) => isDone(to)).length
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 className="text-lg font-medium">Start here: four claims built to go wrong</h2>
        <p className="text-sm text-print-soft">{done ? `${done} of 4 signed` : 'In any order'}</p>
      </div>
      <ul className="mt-3 grid gap-px overflow-clip rounded-sheet bg-line ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
        {SCENARIOS.map(({ to, title, text }) => (
          <li key={to} className="group relative bg-sheet p-5 hover:bg-well has-focus-visible:bg-well">
            <h3 className="font-medium">
              <Link to={to} className="after:absolute after:inset-0 after:content-['']">
                {title}
              </Link>
            </h3>
            <p className="mt-1.5 text-sm text-print-soft">{text}</p>
            {isDone(to) && (
              <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-ink">
                <Check aria-hidden className="size-4" /> Signed
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The open claims as one bar. Widths follow the counts, and each part opens its list. */
function Queue({ to_analyse, review, ready, ready_cents, waiting }: Schemas['Overview']) {
  const quiet = 'bg-sheet hover:bg-well'
  const parts = [
    {
      status: 'review',
      number: review,
      label: 'need your decision',
      look: 'bg-print text-desk hover:bg-print/85',
    },
    {
      status: 'ready',
      number: ready,
      label: `ready to sign, ${euros(ready_cents)}`,
      look: quiet,
    },
    { status: 'new', number: to_analyse, label: 'to analyse', look: quiet },
    { status: 'waiting', number: waiting, label: 'waiting for the member', look: quiet },
  ].filter((part) => part.number > 0)
  return (
    <ul
      aria-label="Open claims"
      className="flex gap-px overflow-clip rounded-sheet bg-line ring-1 ring-line max-sm:flex-col"
    >
      {parts.map(({ status, number, label, look }) => (
        <li key={status} className="min-w-36" style={{ flexGrow: number }}>
          <Link
            to={`/claims?status=${status}`}
            className={`flex h-full items-baseline gap-3 px-4 py-3 outline-offset-[-4px] transition-colors duration-150 ${look}`}
          >
            <span className="text-xl font-medium">{number}</span>
            <span className="text-sm">{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
