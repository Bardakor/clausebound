import { time } from '@/lib/format'
import { useClaim } from './Claim'

export function Component() {
  const { claim } = useClaim()
  return (
    <div className="max-w-3xl">
      <ol className="divide-y divide-line border-y border-line">
        {claim.history.map((event) => (
          <li key={event.at + event.title} className="grid gap-x-6 py-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
            <time dateTime={event.at} className="text-sm text-print-soft">
              {time(event.at)}
            </time>
            <div>
              <p className={`font-medium ${event.actor === 'person' ? 'text-ink' : ''}`}>{event.title}</p>
              <p className="text-sm text-print-soft">{event.detail}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-print-soft">
        Blue entries are people. The database refuses any change to a recorded step or decision.
      </p>
      <details className="mt-2 text-sm text-print-soft">
        <summary className="inline-flex min-h-11 items-center underline decoration-line-strong underline-offset-4 hover:decoration-print">
          Technical details
        </summary>
        <p className="wrap-anywhere">
          Fingerprint of the invoice, SHA-256: <span className="font-mono">{claim.invoice_sha256}</span>. If
          one character of the invoice changed, it would be another one.
        </p>
      </details>
    </div>
  )
}
