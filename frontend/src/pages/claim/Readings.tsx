import { useState } from 'react'
import type { Schemas } from '@/api/client'
import type { useAnalysis } from '@/api/useAnalysis'
import { Button } from '@/components/Button'
import { Fact } from '@/components/Fact'
import { day, euros } from '@/lib/format'
import { FIELD, FIELDS } from '@/lib/labels'
import { Corrections } from './Corrections'

type Props = {
  claim: Schemas['ClaimDetail']
  run: Schemas['RunDetail']
  result: Schemas['Result']
  analysis: ReturnType<typeof useAnalysis>
}

type Header = Schemas['InvoiceHeader']

/** Every value taken from the invoice. A person can correct any of them, and the rules run again. */
export function Readings({ claim, run, result, analysis }: Props) {
  // Null until the form has been opened once.
  const [editing, setEditing] = useState<boolean | null>(null)
  const header = result.extraction?.header ?? {}
  // Then the decision itself is to type what the invoice says.
  const unread = result.assessment?.review_reasons[0] === 'unverified_extraction'
  return (
    <section>
      <div className="mb-2 flex min-h-11 items-center justify-between gap-4">
        <h2 className="text-lg font-medium">What was read</h2>
        {!claim.decision && !editing && !unread && (
          <Button
            look="quiet"
            disabled={analysis.phase === 'running'}
            // Cancelling brings back the button that opened the form.
            autoFocus={editing === false}
            onClick={() => setEditing(true)}
          >
            Fix a mistake
          </Button>
        )}
      </div>
      {editing ? (
        <div className="rounded-sheet bg-sheet p-5 ring-1 ring-line sm:p-6">
          <Corrections
            run={run}
            result={result}
            policy={claim.policy}
            autoFocus
            onSubmit={(corrections) => void analysis.start(corrections)}
          >
            <Button look="quiet" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </Corrections>
        </div>
      ) : (
        <Values header={header} corrected={run.corrections.fields} unverified={result.unverified} />
      )}
    </section>
  )
}

/** The values themselves. Pointing at one shows the line it was read from. */
export function Values({
  header,
  corrected = {},
  unverified = [],
}: {
  header: Header
  corrected?: Header
  unverified?: readonly string[]
}) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {FIELDS.map((field) => (
        <li key={field}>
          <Fact fields={[field]}>
            <span className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-4 text-sm">
              <span className="text-print-soft">{FIELD[field]}</span>
              <span>
                {show(field, header) ?? <span className="text-stop">Not found on the invoice</span>}
                {corrected[field] != null && <span className="text-ink"> Corrected by a person</span>}
                {unverified.includes(field) && (
                  <span className="block text-warn">
                    Could not be confirmed on the invoice, so not used
                  </span>
                )}
              </span>
            </span>
          </Fact>
        </li>
      ))}
    </ul>
  )
}

function show(field: keyof Header, header: Header): string | null {
  const value = header[field]
  if (value == null) return null
  if (field === 'total_cents') return euros(Number(value))
  return field === 'invoice_date' || field === 'service_date' ? day(String(value)) : String(value)
}
