import { useQuery } from '@tanstack/react-query'
import { type FormEvent, useId, useState } from 'react'
import type { Schemas } from '@/api/client'
import { claims, useDecision } from '@/api/queries'
import type { useAnalysis } from '@/api/useAnalysis'
import { Button, ButtonLink } from '@/components/Button'
import { Signature } from '@/components/Signature'
import { Problem } from '@/components/States'
import { euros, parseEuros, time } from '@/lib/format'
import { CATEGORY } from '@/lib/labels'

type Props = {
  claim: Schemas['ClaimDetail']
  run: Schemas['RunDetail']
  result: Schemas['Result']
  analysis: ReturnType<typeof useAnalysis>
}

export function Decision(props: Props) {
  const { claim, run, result, analysis } = props
  if (claim.decision) return <Signed claim={claim} decision={claim.decision} />
  if (!result.assessment) {
    return (
      <Panel title="Nothing to sign yet">
        <p className="text-sm text-print-soft">
          The claim is intact and nothing was decided. Analysing it again starts from the beginning.
        </p>
        <Button className="mt-4" onClick={() => void analysis.start(run.corrections)}>
          Analyse again
        </Button>
      </Panel>
    )
  }
  if (result.assessment.outcome === 'escalate') {
    return <ChooseBenefit {...props} assessment={result.assessment} />
  }
  return <Sign {...props} assessment={result.assessment} />
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-sheet bg-sheet p-5 ring-1 ring-line sm:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

type Assessed = Props & { assessment: Schemas['Assessment'] }

const SIGN = {
  approve: (amount: string) => `Sign ${amount}`,
  approve_partial: (amount: string) => `Sign ${amount}`,
  reject: () => 'Sign the refusal',
  request_information: () => 'Send the request',
} as const

function Sign({ claim, run, analysis, assessment }: Assessed) {
  const decision = useDecision(claim.reference)
  const [changing, setChanging] = useState<'amend' | 'refuse' | null>(null)
  const { outcome, payable_cents, billed_cents } = assessment
  if (outcome === 'escalate') return null

  const stale = decision.error && 'code' in decision.error && decision.error.code === 'recommendation_stale'
  const incomplete = outcome === 'request_information'
  return (
    <Panel title="Your decision">
      {changing ? (
        <Change
          action={changing}
          billed={billed_cents}
          busy={decision.isPending}
          onCancel={() => {
            decision.reset()
            setChanging(null)
          }}
          onSubmit={(change) => decision.mutate({ run_id: run.id, action: changing, ...change })}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            look="ink"
            disabled={decision.isPending}
            onClick={() => decision.mutate({ run_id: run.id, action: 'accept', reason: '' })}
          >
            {decision.isPending ? 'Signing…' : SIGN[outcome](euros(payable_cents))}
          </Button>
          {!incomplete && (
            <Button look="quiet" onClick={() => setChanging('amend')}>
              Pay another amount
            </Button>
          )}
          {outcome !== 'reject' && (
            <Button look="quiet" onClick={() => setChanging('refuse')}>
              Refuse
            </Button>
          )}
        </div>
      )}
      {decision.error && (
        <div className="mt-4">
          <Problem error={decision.error} />
          {stale && (
            <Button className="mt-2" onClick={() => void analysis.start(run.corrections)}>
              Analyse again
            </Button>
          )}
        </div>
      )}
      {incomplete && !changing && (
        <p className="mt-3 text-sm text-print-soft">
          Nothing is really sent in this demo. If the invoice was misread, correct it under “What was read”.
        </p>
      )}
      {!incomplete && !changing && (
        <p className="mt-3 text-sm text-print-soft">
          {outcome === 'reject'
            ? `Signing refuses the claim of ${claim.member_name}.`
            : `Signing pays ${euros(payable_cents)} to ${claim.member_name}.`}{' '}
          The recommendation and your decision stay in the history.
        </p>
      )}
    </Panel>
  )
}

function Change({
  action,
  billed,
  busy,
  onCancel,
  onSubmit,
}: {
  action: 'amend' | 'refuse'
  billed: number
  busy: boolean
  onCancel: () => void
  onSubmit: (change: { amount_cents?: number; reason: string }) => void
}) {
  const id = useId()
  const [problem, setProblem] = useState<{ field: 'amount' | 'reason'; text: string } | null>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const reason = String(form.get('reason')).trim()
    const amount = action === 'amend' ? parseEuros(String(form.get('amount'))) : undefined
    const refuse = (field: 'amount' | 'reason', text: string) => {
      setProblem({ field, text })
      document.getElementById(`${id}-${field}`)?.focus()
    }
    if (amount === null || amount === 0 || (amount ?? 0) > billed) {
      return refuse('amount', `Enter an amount between €0.01 and ${euros(billed)}.`)
    }
    if (reason.length < 10) return refuse('reason', 'Explain why in at least 10 characters.')
    setProblem(null)
    onSubmit(amount === undefined ? { reason } : { amount_cents: amount, reason })
  }

  const error = (field: 'amount' | 'reason') =>
    problem?.field === field && (
      <span id={`${id}-${field}-error`} role="alert" className="mt-1 block text-sm text-stop">
        {problem.text}
      </span>
    )
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {action === 'amend' && (
        <label className="block text-sm font-semibold" htmlFor={`${id}-amount`}>
          Amount to pay, in euros
          <input
            id={`${id}-amount`}
            name="amount"
            inputMode="decimal"
            aria-invalid={problem?.field === 'amount'}
            aria-describedby={`${id}-amount-error`}
            className="field mt-1 h-11 max-w-40 font-normal"
          />
          {error('amount')}
        </label>
      )}
      <label className="block text-sm font-semibold" htmlFor={`${id}-reason`}>
        Reason, kept in the history
        <textarea
          id={`${id}-reason`}
          name="reason"
          rows={2}
          maxLength={500}
          aria-invalid={problem?.field === 'reason'}
          aria-describedby={`${id}-reason-error`}
          className="field mt-1 py-2 font-normal"
        />
        {error('reason')}
      </label>
      <div className="flex gap-4">
        <Button look="ink" type="submit" disabled={busy}>
          {busy ? 'Signing…' : action === 'amend' ? 'Sign this amount' : 'Sign the refusal'}
        </Button>
        <Button look="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

/** The policy allows two readings, or none. The choice is made here, then the rules run again. */
function ChooseBenefit({ claim, run, result, analysis, assessment }: Assessed) {
  const unclear = assessment.findings.find((f) => f.rule === 'benefit.single_match')?.fields[0]
  const index = Number(unclear?.split('.')[1])
  const line = result.invoice?.lines[index]
  const policy = claim.policy
  if (!line || !policy) return null

  const options = assessment.readings.length
    ? assessment.readings.map((r) => ({
        category: r.category,
        result: `Pays ${euros(r.payable_cents)}`,
        detail: `${r.calculation}.`,
      }))
    : [...policy.benefits.map((b) => b.category), ...policy.excluded_categories].map((category) => ({
        category,
        result: policy.excluded_categories.includes(category) ? 'Not covered' : '',
        detail: '',
      }))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const category = new FormData(event.currentTarget).get('category') as Schemas['Category']
    void analysis.start({
      ...run.corrections,
      categories: { ...run.corrections.categories, [index]: category },
    })
  }

  return (
    <Panel title={`What is “${line.description}”?`}>
      <form onSubmit={submit}>
        <fieldset className="divide-y divide-line border-y border-line">
          <legend className="sr-only">Benefit</legend>
          {options.map(({ category, result: pays, detail }) => (
            <label key={category} className="flex cursor-pointer items-start gap-3 py-3 hover:bg-well">
              <input
                type="radio"
                name="category"
                value={category}
                required
                className="mt-1 size-4 accent-ink"
              />
              <span className="flex-1">
                <span className="flex justify-between gap-4 font-semibold">
                  <span>{CATEGORY[category]}</span>
                  <span>{pays}</span>
                </span>
                {detail && <span className="block text-sm text-print-soft">{detail}</span>}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button type="submit">Use this benefit</Button>
          <p className="text-sm text-print-soft">The rules run again, then you can sign.</p>
        </div>
      </form>
    </Panel>
  )
}

const DONE = { paid: 'Paid', refused: 'Refused', waiting: 'Information requested' } as const

function Signed({
  claim,
  decision,
}: {
  claim: Schemas['ClaimDetail']
  decision: Schemas['DecisionDetail']
}) {
  const { data: all } = useQuery(claims)
  const next = all?.findLast(
    (c) => c.reference !== claim.reference && ['review', 'ready', 'new'].includes(c.status),
  )
  const status = claim.status as keyof typeof DONE
  return (
    <section className="rounded-sheet bg-sheet p-5 ring-1 ring-line sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-lg font-bold text-ink">
          {DONE[status]}
          {status === 'paid' && ` ${euros(decision.amount_cents)}`}
        </h2>
        <Signature />
      </div>
      <p className="mt-1 text-sm text-print-soft">
        Signed by a person on {time(decision.decided_at)}
        {decision.action === 'accept' ? ', following the recommendation.' : '.'}
      </p>
      {decision.reason && <p className="mt-2 text-sm">“{decision.reason}”</p>}
      {next && (
        <ButtonLink to={`/claims/${next.reference}`} look="plain" className="mt-4">
          Next: {next.member_name}
        </ButtonLink>
      )}
    </section>
  )
}
