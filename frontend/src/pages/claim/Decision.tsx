import { useQuery } from '@tanstack/react-query'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import type { Schemas } from '@/api/client'
import { claims, useDecision } from '@/api/queries'
import type { useAnalysis } from '@/api/useAnalysis'
import { Button, ButtonLink } from '@/components/Button'
import { Signature } from '@/components/Signature'
import { Problem } from '@/components/States'
import { euros, parseEuros, time } from '@/lib/format'
import { CATEGORY } from '@/lib/labels'
import { SCENARIOS } from '@/lib/scenarios'
import { Corrections } from './Corrections'

type Props = {
  claim: Schemas['ClaimDetail']
  run: Schemas['RunDetail']
  result: Schemas['Result']
  analysis: ReturnType<typeof useAnalysis>
}

export function Decision(props: Props) {
  const { claim, run, result, analysis } = props
  const [wasOpen] = useState(!claim.decision)
  if (claim.decision) return <Signed claim={claim} decision={claim.decision} justNow={wasOpen} />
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
    const why = result.assessment.review_reasons[0]
    const Question =
      why === 'unverified_extraction'
        ? ReadInvoice
        : why === 'unexplained_content'
          ? CompareItems
          : ChooseBenefit
    return <Question {...props} assessment={result.assessment} />
  }
  return <Sign {...props} assessment={result.assessment} />
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-sheet bg-sheet p-5 ring-1 ring-line sm:p-6">
      <h2 className="text-lg font-medium">{title}</h2>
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
  const [cancelled, setCancelled] = useState<'amend' | 'refuse' | null>(null)
  const { outcome, payable_cents } = assessment
  if (outcome === 'escalate') return null

  const incomplete = outcome === 'request_information'
  const change = (action: 'amend' | 'refuse', label: string) => (
    <Button look="quiet" autoFocus={cancelled === action} onClick={() => setChanging(action)}>
      {label}
    </Button>
  )
  return (
    <Panel title="Your decision">
      {changing ? (
        <Change
          action={changing}
          run={run}
          assessment={assessment}
          decision={decision}
          onCancel={() => {
            setCancelled(changing)
            setChanging(null)
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Button
              look="ink"
              disabled={decision.isPending}
              onClick={() => decision.mutate({ run_id: run.id, action: 'accept', reason: '' })}
            >
              {!decision.isPending
                ? SIGN[outcome](euros(payable_cents))
                : incomplete
                  ? 'Sending…'
                  : 'Signing…'}
            </Button>
            {!incomplete && change('amend', 'Pay another amount')}
            {outcome !== 'reject' && change('refuse', 'Refuse')}
          </div>
          <p className="mt-3 text-sm text-print-soft">
            {incomplete
              ? 'Nothing is really sent in this demo. If the invoice was misread, correct it under “What was read”.'
              : outcome === 'reject'
                ? `Signing refuses the claim of ${claim.member_name}. The recommendation and your decision stay in the history.`
                : `Signing pays ${euros(payable_cents)} to ${claim.member_name}. The recommendation and your decision stay in the history.`}
          </p>
        </>
      )}
      <Refused decision={decision} onAgain={() => void analysis.start(run.corrections)} />
    </Panel>
  )
}

type Mutation = ReturnType<typeof useDecision>

/** Why the server did not accept a signature. An outdated analysis can be run again from here. */
function Refused({ decision, onAgain }: { decision: Mutation; onAgain: () => void }) {
  if (!decision.error) return null
  const stale = 'code' in decision.error && decision.error.code === 'recommendation_stale'
  return (
    <div className="mt-4">
      <Problem error={decision.error} />
      {stale && (
        <Button className="mt-2" onClick={onAgain}>
          Analyse again
        </Button>
      )}
    </div>
  )
}

function Change({
  action,
  run,
  assessment,
  decision,
  onCancel,
}: {
  action: 'amend' | 'refuse'
  run: Schemas['RunDetail']
  assessment: Schemas['Assessment']
  decision: Mutation
  onCancel: () => void
}) {
  const id = useId()
  const { billed_cents, payable_cents } = assessment
  const [typed, setTyped] = useState(payable_cents ? (payable_cents / 100).toFixed(2) : '')
  const [problem, setProblem] = useState<{ field: 'amount' | 'reason'; text: string } | null>(null)
  const amount = action === 'amend' ? parseEuros(typed) : undefined
  const above = Math.min(amount ?? 0, billed_cents) - payable_cents

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = String(new FormData(event.currentTarget).get('reason')).trim()
    const refuse = (field: 'amount' | 'reason', text: string) => {
      setProblem({ field, text })
      document.getElementById(`${id}-${field}`)?.focus()
    }
    if (amount === null || amount === 0 || (amount ?? 0) > billed_cents) {
      return refuse('amount', `Enter an amount between €0.01 and ${euros(billed_cents)}.`)
    }
    if (reason.length < 10) return refuse('reason', 'Explain why in at least 10 characters.')
    setProblem(null)
    decision.mutate({ run_id: run.id, action, reason, amount_cents: amount })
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
        <label className="block text-sm font-medium" htmlFor={`${id}-amount`}>
          Amount to pay, in euros
          <input
            id={`${id}-amount`}
            inputMode="decimal"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onFocus={(e) => e.target.select()}
            // biome-ignore lint/a11y/noAutofocus: the form takes the place of the button that opened it
            autoFocus
            aria-invalid={problem?.field === 'amount'}
            aria-describedby={`${id}-amount-error`}
            className="field mt-1 h-11 max-w-40 font-normal"
          />
          {error('amount')}
        </label>
      )}
      {action === 'amend' && (
        <p role="status" className="text-sm text-warn empty:hidden">
          {above > 0 &&
            `${euros(above)} more than the policy gives. It can be signed, and the history will show both amounts.`}
        </p>
      )}
      <label className="block text-sm font-medium" htmlFor={`${id}-reason`}>
        Reason, kept in the history
        <textarea
          id={`${id}-reason`}
          name="reason"
          rows={2}
          maxLength={500}
          // biome-ignore lint/a11y/noAutofocus: the form takes the place of the button that opened it
          autoFocus={action === 'refuse'}
          aria-invalid={problem?.field === 'reason'}
          aria-describedby={`${id}-reason-error`}
          className="field mt-1 py-2 font-normal"
        />
        {error('reason')}
      </label>
      <div className="flex gap-5">
        <Button look="ink" type="submit" disabled={decision.isPending}>
          {decision.isPending ? 'Signing…' : action === 'amend' ? 'Sign this amount' : 'Sign the refusal'}
        </Button>
        <Button
          look="quiet"
          onClick={() => {
            decision.reset()
            onCancel()
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}

/** Refusing without waiting for a recommendation, in place of an open question. */
function Refusal({ claim, run, analysis, assessment, onCancel }: Assessed & { onCancel: () => void }) {
  const decision = useDecision(claim.reference)
  return (
    <Panel title="Your decision">
      <Change action="refuse" run={run} assessment={assessment} decision={decision} onCancel={onCancel} />
      <Refused decision={decision} onAgain={() => void analysis.start(run.corrections)} />
    </Panel>
  )
}

/** The reader could not make sense of the invoice, or misread it. A person types what it says. */
function ReadInvoice(props: Assessed) {
  const { claim, run, result, analysis } = props
  const [refusing, setRefusing] = useState(false)
  if (refusing) return <Refusal {...props} onCancel={() => setRefusing(false)} />
  return (
    <Panel title="What does the invoice say?">
      <p className="mb-4 text-sm text-print-soft">
        Type or correct what it shows. The policy is then applied to your reading, and you can sign.
      </p>
      <Corrections
        run={run}
        result={result}
        policy={claim.policy}
        onSubmit={(corrections) => void analysis.start(corrections)}
      >
        <Button look="quiet" onClick={() => setRefusing(true)}>
          Refuse
        </Button>
      </Corrections>
    </Panel>
  )
}

/** The invoice says something that the reading does not. Only a person can say what it changes. */
function CompareItems(props: Assessed) {
  const { run, result, analysis, assessment } = props
  const [refusing, setRefusing] = useState(false)
  if (refusing) return <Refusal {...props} onCancel={() => setRefusing(false)} />
  // The answer is about what is shown. Anything found later is asked again.
  const shown = assessment.findings
    .filter(({ rule, status }) => rule === 'document.accounted_for' && status === 'attention')
    .map(({ summary }) => summary)
  const confirm = () =>
    void analysis.start({
      ...run.corrections,
      confirmed: [...new Set([...(run.corrections.confirmed ?? []), ...shown])],
    })
  return (
    <Panel title="Is this what the member should be paid for?">
      <ul aria-label="Items as read" className="divide-y divide-line border-y border-line text-sm">
        {result.extraction?.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-4 py-2.5">
            <span>{item.description}</span>
            <span className="font-medium">{euros(item.amount_cents)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button onClick={confirm}>Yes, these are the items</Button>
        <Button look="quiet" onClick={() => setRefusing(true)}>
          Refuse
        </Button>
      </div>
      <p className="mt-3 text-sm text-print-soft">
        If you say yes, the amount is worked out from these items only. Then you can sign.
      </p>
    </Panel>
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
                <span className="flex justify-between gap-4 font-medium">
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
          <p className="text-sm text-print-soft">The amount is worked out again, then you can sign.</p>
        </div>
      </form>
    </Panel>
  )
}

const DONE = { paid: 'Paid', refused: 'Refused', waiting: 'Information requested' } as const
const OPEN = ['review', 'ready', 'new']

function Signed({
  claim,
  decision,
  justNow,
}: {
  claim: Schemas['ClaimDetail']
  decision: Schemas['DecisionDetail']
  justNow: boolean
}) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (justNow) title.current?.focus()
  }, [justNow])

  const { data: all = [] } = useQuery(claims)
  const waiting = all.filter((c) => c.reference !== claim.reference && OPEN.includes(c.status))
  const scenario = SCENARIOS.find(({ to }) => waiting.some((c) => to.endsWith(c.reference)))
  const oldest = waiting.at(-1)
  const next = scenario ?? (oldest && { to: `/claims/${oldest.reference}`, title: oldest.member_name })
  const status = claim.status as keyof typeof DONE
  return (
    <section className="rounded-sheet bg-sheet p-5 ring-1 ring-line sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <h2 ref={title} tabIndex={-1} className="text-lg font-medium text-ink outline-none">
          {DONE[status]}
          {status === 'paid' && ` ${euros(decision.amount_cents)}`}
        </h2>
        <Signature />
      </div>
      <p className="mt-1 text-sm text-print-soft">
        {justNow ? 'You signed this' : 'A person signed this'} on {time(decision.decided_at)}
        {decision.action === 'accept' ? ', as recommended.' : ', against the recommendation.'}
      </p>
      {decision.reason && <p className="mt-2 text-sm">“{decision.reason}”</p>}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <ButtonLink to="letter">Read the letter to the member</ButtonLink>
        {next && (
          <ButtonLink to={next.to} look="quiet" className="text-left whitespace-normal">
            Next: {next.title}
          </ButtonLink>
        )}
      </div>
    </section>
  )
}
