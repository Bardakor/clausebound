import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { day, euros } from '@/lib/format'
import { REASON, recommendation } from '@/lib/labels'
import { Status } from './Status'

/** A list of claims. The whole row opens the claim. */
export function ClaimRows({ claims }: { claims: Schemas['ClaimSummary'][] }) {
  return (
    <ul className="@container divide-y divide-line overflow-clip rounded-sheet bg-sheet ring-1 ring-line">
      {claims.map((claim) => (
        <li
          key={claim.reference}
          className="relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 gap-y-1 px-4 py-3 text-sm hover:bg-well has-focus-visible:bg-well @3xl:grid-cols-[9.5rem_minmax(0,1fr)_8rem_13.5rem] @3xl:px-5"
        >
          <div className="min-w-0">
            <Link
              to={`/claims/${claim.reference}`}
              className="font-medium after:absolute after:inset-0 after:content-['']"
            >
              {claim.member_name}
            </Link>
            <p className="text-xs text-print-soft">{claim.reference}</p>
          </div>
          <div className="min-w-0 @max-3xl:order-last @max-3xl:col-span-2">
            <p className="@3xl:truncate">{claim.title}</p>
            <p className="text-xs text-print-soft @max-3xl:hidden">Sent {day(claim.submitted_on)}</p>
          </div>
          <Amount {...claim} />
          <div className="@max-3xl:order-last @max-3xl:col-span-2">
            <Status name={claim.status} />
            {claim.review_reasons[0] && claim.status === 'review' && (
              <p className="text-xs text-print-soft @3xl:pl-4.5">{REASON[claim.review_reasons[0]]}</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function Amount(claim: Schemas['ClaimSummary']) {
  const { outcome, payable_cents, billed_cents, decided_cents, review_reasons, status } = claim
  const settled = status === 'paid' && decided_cents !== null
  const text = settled
    ? euros(decided_cents)
    : outcome && payable_cents !== null
      ? recommendation({ outcome, payable_cents, review_reasons })
      : null
  return (
    <div className="text-right tabular-nums">
      <p className={`font-medium ${settled ? 'text-ink' : ''}`}>
        {text ?? <span className="sr-only">Not analysed</span>}
      </p>
      {billed_cents !== null && <p className="text-xs text-print-soft">{euros(billed_cents)} billed</p>}
    </div>
  )
}
