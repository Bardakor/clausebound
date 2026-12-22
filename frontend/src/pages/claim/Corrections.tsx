import { type FormEvent, type ReactNode, useRef, useState } from 'react'
import type { Schemas } from '@/api/client'
import { Button } from '@/components/Button'
import { parseEuros } from '@/lib/format'
import { CATEGORY, FIELD, FIELDS } from '@/lib/labels'

type Header = Schemas['InvoiceHeader']

type Category = Schemas['Category']
type Row = {
  id: string
  description: string
  quantity: string
  amount: string
  /** Empty when the match is left to the AI. */
  category: Category | ''
  /** The match nobody chose, which there is no need to send back. */
  matched?: Category
}

const empty = (): Row => ({
  id: crypto.randomUUID(),
  description: '',
  quantity: '1',
  amount: '',
  category: '',
})
const COLUMNS = [
  { name: 'description', label: 'Treatment', mode: 'text' },
  { name: 'quantity', label: 'Qty', mode: 'numeric' },
  { name: 'amount', label: 'Amount', mode: 'decimal' },
] as const

const decimal = (cents: number) => (cents / 100).toFixed(2)

const itemsOf = (rows: Row[]) =>
  rows.map((row) => ({
    description: row.description.trim(),
    quantity: Number(row.quantity),
    amount_cents: parseEuros(row.amount) ?? 0,
  }))

/** What was read, as a form. A person can change every value of it. */
export function Corrections({
  run,
  result,
  policy,
  children,
  autoFocus = false,
  onSubmit,
}: {
  run: Schemas['RunDetail']
  result: Schemas['Result']
  policy: Schemas['Policy'] | null
  children: ReactNode
  autoFocus?: boolean
  onSubmit: (corrections: Schemas['Corrections']) => void
}) {
  const add = useRef<HTMLButtonElement>(null)
  const { corrections } = run
  const header: Header = result.extraction?.header ?? {}
  const [read] = useState<Row[]>(() =>
    (result.extraction?.items ?? []).map((item, i) => {
      const chosen = corrections.categories?.[i]
      const matched = result.invoice?.lines[i]?.category
      return {
        id: crypto.randomUUID(),
        description: item.description,
        quantity: String(item.quantity),
        amount: decimal(item.amount_cents),
        category: chosen ?? (matched && matched !== 'unknown' ? matched : ''),
        matched: chosen ? undefined : matched,
      }
    }),
  )
  const [rows, setRows] = useState<Row[]>(() => (read.length ? read : [empty()]))
  const change = (at: number, values: Partial<Row>) =>
    setRows(rows.map((row, i) => (i === at ? { ...row, ...values } : row)))
  const categories = policy
    ? [...policy.benefits.map((b) => b.category), ...policy.excluded_categories]
    : []

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const { elements } = event.currentTarget
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()
    /** Said by the browser beside the field, which takes the focus, as for a required one left empty. */
    const refuse = (name: string, message: string) => {
      const field = elements.namedItem(name) as HTMLInputElement
      field.setCustomValidity(message)
      field.reportValidity()
    }

    const total = text('total_cents')
    const cents = total ? parseEuros(total) : null
    if (total && cents === null) return refuse('total_cents', 'Write an amount, for example 45.00.')

    const values = Object.fromEntries(
      FIELDS.map((f) => [f, f === 'total_cents' ? cents : text(f) || null]),
    ) as Header
    // What was changed is a correction, and so is a doubtful value a person leaves as it is. The rest
    // keeps its evidence.
    const changed = Object.fromEntries(
      FIELDS.filter(
        (f) => values[f] != null && (values[f] !== (header[f] ?? null) || result.unverified.includes(f)),
      ).map((f) => [f, values[f]]),
    )

    const kept = rows.filter((row) => row.description.trim() || row.amount.trim())
    for (const row of kept.length ? kept : rows) {
      const quantity = Number(row.quantity)
      if (!row.description.trim()) return refuse(`${row.id}.description`, 'Name the treatment.')
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200) {
        return refuse(`${row.id}.quantity`, 'Write a whole number from 1 to 200.')
      }
      if (!parseEuros(row.amount)) return refuse(`${row.id}.amount`, 'Write an amount, for example 45.00.')
    }
    const items = itemsOf(kept)
    // The same goes for the treatments, all of them together.
    const typed =
      (corrections.items ?? []).length > 0 ||
      result.unverified.some((name) => name.startsWith('lines')) ||
      JSON.stringify(items) !== JSON.stringify(itemsOf(read))
    onSubmit({
      fields: { ...corrections.fields, ...changed },
      items: typed ? items : [],
      categories: Object.fromEntries(
        kept.flatMap(({ category, matched }, i) =>
          category && category !== matched ? [[i, category]] : [],
        ),
      ),
      confirmed: corrections.confirmed ?? [],
    })
  }

  const kind = (field: keyof Header) =>
    field === 'invoice_date' || field === 'service_date' ? 'date' : 'text'
  return (
    <form
      onSubmit={submit}
      onInput={(event) => (event.target as HTMLInputElement).setCustomValidity('')}
      className="space-y-3"
    >
      {FIELDS.map((field, i) => (
        <label key={field} className="grid items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
          {FIELD[field]}
          <input
            name={field}
            type={kind(field)}
            maxLength={200}
            // A value that was read can be corrected, not taken away.
            required={header[field] != null}
            inputMode={field === 'total_cents' ? 'decimal' : undefined}
            // biome-ignore lint/a11y/noAutofocus: the form replaces the table the person was reading
            autoFocus={autoFocus && i === 0}
            defaultValue={
              field === 'total_cents'
                ? header.total_cents == null
                  ? ''
                  : decimal(header.total_cents)
                : (header[field] ?? '')
            }
            className="field h-11"
          />
        </label>
      ))}
      <fieldset className="border-t border-line pt-4 text-sm">
        <legend className="float-left mb-3 w-full font-medium">Treatments on the invoice</legend>
        <div className="clear-both space-y-5">
          {rows.map((row, i) => (
            <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_3.5rem_5.5rem] gap-2">
              {COLUMNS.map(({ name, label, mode }) => (
                <label key={name}>
                  <span className="mb-1 block text-xs text-print-soft">
                    {label}
                    <span className="sr-only">, treatment {i + 1}</span>
                  </span>
                  <input
                    name={`${row.id}.${name}`}
                    inputMode={mode}
                    maxLength={200}
                    value={row[name]}
                    onChange={({ target: { value } }) =>
                      // Another treatment needs another match.
                      change(
                        i,
                        name === 'description'
                          ? { description: value, category: '', matched: undefined }
                          : { [name]: value },
                      )
                    }
                    className="field h-11"
                  />
                </label>
              ))}
              <label className="col-span-full grid items-center gap-x-3 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)]">
                <span className="text-xs text-print-soft">
                  Benefit<span className="sr-only">, treatment {i + 1}</span>
                </span>
                <select
                  value={row.category}
                  onChange={(event) => change(i, { category: event.target.value as Category | '' })}
                  className="field h-11"
                >
                  <option value="">Match it for me</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {CATEGORY[category]}
                    </option>
                  ))}
                </select>
              </label>
              {rows.length > 1 && (
                <Button
                  look="quiet"
                  className="col-span-full justify-self-start"
                  onClick={() => {
                    setRows(rows.filter(({ id }) => id !== row.id))
                    add.current?.focus()
                  }}
                >
                  Remove<span className="sr-only"> treatment {i + 1}</span>
                </Button>
              )}
            </div>
          ))}
        </div>
        <Button
          ref={add}
          look="quiet"
          className="mt-1"
          disabled={rows.length >= 30}
          onClick={() => setRows([...rows, empty()])}
        >
          Add a treatment
        </Button>
      </fieldset>
      <div className="flex gap-4 pt-1">
        <Button type="submit">Apply and analyse again</Button>
        {children}
      </div>
    </form>
  )
}
