import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { overview } from '@/api/queries'
import { ButtonLink } from '@/components/Button'
import { ClaimRows } from '@/components/ClaimRows'
import { Page } from '@/components/Page'
import { Empty, Loaded } from '@/components/States'
import { count, euros } from '@/lib/format'
import { REASON } from '@/lib/labels'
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
          ? `Start with the ${count(data.review, 'claim')} that cannot be settled without your judgement.`
          : 'No claim needs a judgement call right now.'
      }
      actions={
        <ButtonLink to="/claims/new" look="plain">
          Add a claim
        </ButtonLink>
      }
    >
      <Queue {...data} />

      {/* On a phone the claims built to go wrong come before the list, so a first visit finds them. */}
      <div className="mt-12 grid items-start gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-y-10">
        <section className="lg:col-start-2 lg:row-start-1">
          <h2 className="text-lg font-semibold">Try to break it</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {SCENARIOS.map(({ to, title, text }) => (
              <li key={to} className="relative py-2.5 hover:bg-well/60">
                <Link
                  to={to}
                  className="text-sm font-semibold after:absolute after:inset-0 after:content-['']"
                >
                  {title}
                </Link>
                <p className="text-sm text-print-soft">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <h2 className="mb-3 text-lg font-semibold">Oldest first</h2>
          {data.next_claims.length ? (
            <ClaimRows claims={data.next_claims} />
          ) : (
            <Empty>
              <p>Every claim has been decided.</p>
              <ButtonLink to="/claims/new" look="quiet">
                Add a claim to continue
              </ButtonLink>
            </Empty>
          )}
        </section>

        <div className="space-y-10 lg:col-start-2 lg:row-start-2">
          <section>
            <h2 className="text-lg font-semibold">Why a person is needed</h2>
            {data.review_reasons.length ? (
              <ul className="mt-3 divide-y divide-line">
                {data.review_reasons.map(({ reason, claims }) => (
                  <li key={reason} className="flex justify-between gap-4 py-2.5 text-sm">
                    <span>{REASON[reason]}</span>
                    <span className="font-semibold">{claims}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-print-soft">No claim is waiting for a judgement call.</p>
            )}
          </section>
          <section>
            <h2 className="text-lg font-semibold">Signed so far</h2>
            <p className="mt-2 text-sm text-print-soft">
              {count(data.decided, 'claim')} decided and {euros(data.paid_cents)} paid.{' '}
              {data.followed === data.decided
                ? 'Every decision followed the recommendation.'
                : `${data.followed} of ${data.decided} decisions followed the recommendation.`}
            </p>
          </section>
        </div>
      </div>
    </Page>
  )
}

/** The open claims as one bar. Widths follow the counts, and each part opens its list. */
function Queue({ to_analyse, review, ready, ready_cents, waiting }: Schemas['Overview']) {
  const parts = [
    {
      status: 'review',
      number: review,
      label: 'need judgement',
      look: 'bg-print text-desk hover:bg-print/85',
    },
    {
      status: 'ready',
      number: ready,
      label: `ready to sign, ${euros(ready_cents)}`,
      look: 'bg-sheet ring-1 ring-inset ring-line-strong hover:bg-well',
    },
    { status: 'new', number: to_analyse, label: 'to analyse', look: 'bg-well hover:bg-sheet' },
    { status: 'waiting', number: waiting, label: 'waiting for the member', look: 'bg-well hover:bg-sheet' },
  ].filter((part) => part.number > 0)
  return (
    <ul aria-label="Open claims" className="flex gap-1 max-sm:flex-col">
      {parts.map(({ status, number, label, look }) => (
        <li key={status} className="min-w-36" style={{ flexGrow: number }}>
          <Link
            to={`/claims?status=${status}`}
            className={`flex h-full min-h-24 flex-col justify-between rounded-sheet p-4 transition-colors duration-150 max-sm:min-h-0 max-sm:flex-row max-sm:items-baseline max-sm:justify-start max-sm:gap-3 ${look}`}
          >
            <span className="text-2xl font-bold">{number}</span>
            <span className="text-sm">{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
