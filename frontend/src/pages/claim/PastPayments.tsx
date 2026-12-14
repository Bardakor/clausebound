import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { day, euros } from '@/lib/format'
import { CATEGORY } from '@/lib/labels'

export function PastPayments({ payments }: { payments: Schemas['LedgerEntry'][] }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Already reimbursed to this member</h2>
      {payments.length ? (
        <ul className="divide-y divide-line border-y border-line text-sm">
          {payments.map((p) => (
            <li
              key={p.claim_reference + p.category}
              className="flex items-baseline justify-between gap-4 py-2.5"
            >
              <span>
                <Link
                  to={`/claims/${p.claim_reference}`}
                  className="underline decoration-line-strong underline-offset-4 hover:decoration-print"
                >
                  {CATEGORY[p.category]}, {day(p.service_date)}
                </Link>
              </span>
              <span className="font-semibold">{euros(p.paid_cents)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-print-soft">Nothing yet.</p>
      )}
    </section>
  )
}
