import { type FormEvent, useState } from 'react'
import type { Schemas } from '@/api/client'
import type { useAnalysis } from '@/api/useAnalysis'
import { Button } from '@/components/Button'
import { Fact, type Point } from '@/components/Fact'
import { day, euros, parseEuros } from '@/lib/format'
import { CATEGORY, FIELD, FIELDS } from '@/lib/labels'

type Props = {
  claim: Schemas['ClaimDetail']
  run: Schemas['RunDetail']
  result: Schemas['Result']
  analysis: ReturnType<typeof useAnalysis>
  onPoint: Point
}

type Header = Schemas['InvoiceHeader']

/** Every value taken from the invoice. A person can correct any of them, and the rules run again. */
export function Readings({ claim, run, result, analysis, onPoint }: Props) {
  const [editing, setEditing] = useState(false)
  const header = result.extraction?.header ?? {}
  const unverified = new Set(result.unverified)
  return (
    <section>
      <div className="mb-2 flex min-h-11 items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">What was read</h2>
        {!claim.decision && !editing && (
          <Button look="quiet" disabled={analysis.phase === 'running'} onClick={() => setEditing(true)}>
            Correct
          </Button>
        )}
      </div>
      {editing ? (
        <Corrections
          run={run}
          result={result}
          policy={claim.policy}
          onCancel={() => setEditing(false)}
          onSubmit={(corrections) => void analysis.start(corrections)}
        />
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {FIELDS.map((field) => (
            <li key={field}>
              <Fact fields={[field]} onPoint={onPoint}>
                <span className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 text-sm">
                  <span className="text-print-soft">{FIELD[field]}</span>
                  <span>
                    {show(field, header) ?? <span className="text-stop">Not on the invoice</span>}
                    {run.corrections.fields[field] != null && (
                      <span className="text-ink"> Corrected by a person</span>
                    )}
                    {unverified.has(field) && (
                      <span className="block text-warn">Not in the document as quoted, so not used</span>
                    )}
                  </span>
                </span>
              </Fact>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function show(field: keyof Header, header: Header): string | null {
  const value = header[field]
  if (value == null) return null
  if (field === 'total_cents') return euros(Number(value))
  return field === 'invoice_date' || field === 'service_date' ? day(String(value)) : String(value)
}

function Corrections({
  run,
  result,
  policy,
  onCancel,
  onSubmit,
}: {
  run: Schemas['RunDetail']
  result: Schemas['Result']
  policy: Schemas['Policy'] | null
  onCancel: () => void
  onSubmit: (corrections: Schemas['Corrections']) => void
}) {
  const [problem, setProblem] = useState<string | null>(null)
  const header = result.extraction?.header ?? {}
  const lines = result.invoice?.lines ?? []
  const doubtful = result.unverified.some((name) => name.startsWith('lines.'))
  const categories = policy
    ? [...policy.benefits.map((b) => b.category), ...policy.excluded_categories]
    : []

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()

    const total = text('total_cents')
    const cents = total ? parseEuros(total) : null
    if (total && cents === null) return setProblem('Write the total as an amount, for example 45.00.')

    const read: Header = { ...header }
    const typed = Object.fromEntries(
      FIELDS.map((f) => [f, f === 'total_cents' ? cents : text(f) || null]),
    ) as Header
    // Only what was changed is a correction. Everything else keeps its evidence.
    const changed = Object.fromEntries(
      FIELDS.filter((f) => typed[f] != null && typed[f] !== (read[f] ?? null)).map((f) => [f, typed[f]]),
    )
    const chosen = Object.fromEntries(
      lines.flatMap((line, i) => {
        const category = text(`line-${i}`) as Schemas['Category'] | ''
        return category && category !== line.category ? [[i, category]] : []
      }),
    )
    onSubmit({
      fields: { ...run.corrections.fields, ...changed },
      categories: { ...run.corrections.categories, ...chosen },
      lines_checked: run.corrections.lines_checked || form.get('lines_checked') === 'on',
    })
  }

  const kind = (field: keyof Header) =>
    field === 'invoice_date' || field === 'service_date' ? 'date' : 'text'
  return (
    <form onSubmit={submit} className="space-y-3 rounded-sheet bg-sheet p-5 ring-1 ring-line">
      {FIELDS.map((field, i) => (
        <label key={field} className="grid items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
          {FIELD[field]}
          <input
            name={field}
            type={kind(field)}
            maxLength={200}
            inputMode={field === 'total_cents' ? 'decimal' : undefined}
            // biome-ignore lint/a11y/noAutofocus: the form replaces the table the person was reading
            autoFocus={i === 0}
            defaultValue={
              field === 'total_cents'
                ? header.total_cents == null
                  ? ''
                  : (header.total_cents / 100).toFixed(2)
                : (header[field] ?? '')
            }
            className="field h-10"
          />
        </label>
      ))}
      {lines.map((line, i) => (
        <label key={i} className="grid items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
          {line.description}
          <select name={`line-${i}`} defaultValue={line.category} className="field h-10">
            {line.category === 'unknown' && <option value="unknown">Not matched</option>}
            {categories.map((category) => (
              <option key={category} value={category}>
                {CATEGORY[category]}
              </option>
            ))}
          </select>
        </label>
      ))}
      {doubtful && (
        <div className="space-y-3 border-t border-line pt-3 text-sm">
          <ul aria-label="Items as read" className="space-y-1">
            {result.extraction?.items.map((item, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span>
                  {item.description} <span className="text-print-soft">× {item.quantity}</span>
                </span>
                <span>{euros(item.amount_cents)}</span>
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="lines_checked" className="mt-1 accent-ink" />I compared these items
            with the invoice and they are right
          </label>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-stop">
          {problem}
        </p>
      )}
      <div className="flex gap-4 pt-1">
        <Button type="submit">Apply and analyse again</Button>
        <Button look="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
