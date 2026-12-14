import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { day, euros } from '@/lib/format'
import { REASON, recommendation } from '@/lib/labels'
import { Status } from './Status'

/** A list of claims. The whole row opens the claim. */
export function ClaimRows({ claims }: { claims: Schemas['ClaimSummary'][] }) {
  return (
    <ul className="divide-y divide-line rounded-sheet bg-sheet ring-1 ring-line">
      {claims.map((claim) => (
        <li
          key={claim.reference}
          className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 px-4 py-3 hover:bg-well/60 md:grid-cols-[minmax(0,1fr)_10rem_11rem]"
        >
          <div className="min-w-0">
            <Link
              to={`/claims/${claim.reference}`}
              className="font-semibold after:absolute after:inset-0 after:content-['']"
            >
              {claim.member_name}
            </Link>
            <p className="text-sm text-print-soft md:truncate">
              {claim.reference}, {day(claim.submitted_on)}. {claim.title}
            </p>
          </div>
          <Result {...claim} />
          <div className="max-md:col-span-2">
            <Status name={claim.status} />
            {claim.review_reasons[0] && claim.status === 'review' && (
              <p className="text-xs text-print-soft">{REASON[claim.review_reasons[0]]}</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function Result({ outcome, payable_cents, billed_cents, decided_cents, status }: Schemas['ClaimSummary']) {
  const settled = status === 'paid' && decided_cents !== null
  const text = settled
    ? euros(decided_cents)
    : outcome && payable_cents !== null
      ? recommendation({ outcome, payable_cents })
      : null
  return (
    <div className="text-right">
      <p className={`font-semibold ${settled ? 'text-ink' : ''}`}>
        {text ?? <span className="sr-only">Not analysed</span>}
      </p>
      {billed_cents !== null && <p className="text-xs text-print-soft">{euros(billed_cents)} billed</p>}
    </div>
  )
}
