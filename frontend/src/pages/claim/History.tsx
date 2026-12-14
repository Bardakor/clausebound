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
              <p className={`font-semibold ${event.actor === 'person' ? 'text-ink' : ''}`}>{event.title}</p>
              <p className="text-sm text-print-soft">{event.detail}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-print-soft">
        Blue entries are people. The database refuses any change to a recorded step or decision.
      </p>
      <p className="mt-1 text-sm wrap-anywhere text-print-soft">
        Fingerprint of the invoice, SHA-256: <span className="font-typed">{claim.invoice_sha256}</span>
      </p>
    </div>
  )
}
