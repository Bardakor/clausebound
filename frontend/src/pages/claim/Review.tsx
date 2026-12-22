import { useEffect, useRef } from 'react'
import type { Schemas } from '@/api/client'
import { Button } from '@/components/Button'
import { type Passage, SourceContext } from '@/components/Fact'
import { InvoiceDocument } from '@/components/InvoiceDocument'
import { Problem } from '@/components/States'
import { StepList } from '@/components/StepList'
import { count } from '@/lib/format'
import { isProblem } from '@/lib/labels'
import { useSource } from '@/lib/useSource'
import { useClaim } from './Claim'
import { Decision } from './Decision'
import { PastPayments } from './PastPayments'
import { Readings } from './Readings'
import { Recommendation } from './Recommendation'

type Assessment = Schemas['Assessment']

export function Component() {
  const { claim, analysis } = useClaim()
  const completed = claim.runs.filter((run) => run.status === 'completed')
  const run = completed.at(-1)
  const result = run?.result
  const settled = result?.assessment ? decisive(result.assessment) : []
  const { paper, source, marked } = useSource(
    claim.invoice_text,
    result?.extraction?.evidence ?? NOTHING,
    settled,
  )

  // The button that started the analysis is gone by the time it ends.
  const outcome = useRef<HTMLDivElement>(null)
  const wasBusy = useRef(false)
  useEffect(() => {
    if (wasBusy.current && analysis.phase === 'idle') outcome.current?.focus()
    wasBusy.current = analysis.phase === 'running'
  }, [analysis.phase])

  const busy = analysis.phase === 'running'
  return (
    <SourceContext value={source}>
      <div className="grid items-start gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <div className="min-w-0 space-y-10">
          <div ref={paper} className="scroll-mt-16">
            <InvoiceDocument
              text={claim.invoice_text}
              marked={marked}
              suspicious={result?.flagged_lines ?? []}
            />
          </div>
          {run && result?.extraction && (
            <Readings key={run.id} run={run} result={result} claim={claim} analysis={analysis} />
          )}
          <PastPayments payments={claim.past_payments} />
        </div>

        <div className="min-w-0 space-y-10 max-lg:order-first">
          <p role="status" className="sr-only">
            {busy ? 'Analysing the claim' : analysis.phase === 'idle' && run ? 'Analysis finished' : ''}
          </p>
          {analysis.phase === 'failed' && <Problem error={analysis.error} />}
          {busy ? (
            <section>
              <h2 className="mb-4 text-xl font-medium">Analysing the claim…</h2>
              {/* On a phone the invoice sits below, so a growing list would push it down step after step. */}
              <p className="flex min-h-12 justify-between gap-4 border-y border-line py-2.5 text-sm lg:hidden">
                <span className="truncate">{analysis.steps.at(-1)?.summary}</span>
                <span className="shrink-0 text-print-soft">{count(analysis.steps.length, 'step')}</span>
              </p>
              <div className="max-lg:hidden">
                <StepList steps={analysis.steps} />
              </div>
            </section>
          ) : run && result ? (
            <>
              <div ref={outcome} tabIndex={-1} className="scroll-mt-16 outline-none">
                <Recommendation
                  result={result}
                  corrections={run.corrections}
                  policy={claim.policy}
                  invoice={claim.invoice_text}
                />
              </div>
              <Decision claim={claim} run={run} result={result} analysis={analysis} />
            </>
          ) : (
            <section className="max-w-md">
              <h2 className="text-xl font-medium">Not analysed yet</h2>
              <p className="mt-2 text-print-soft">
                The analysis reads the invoice, finds the clauses that apply and works out the amount. It
                recommends. You decide.
              </p>
              <Button className="mt-5" onClick={() => void analysis.start(NO_CORRECTIONS)}>
                {analysis.phase === 'failed' ? 'Try again' : 'Analyse this claim'}
              </Button>
            </section>
          )}
        </div>
      </div>
    </SourceContext>
  )
}

const NOTHING = {}
const NO_CORRECTIONS: Schemas['Corrections'] = { fields: {}, items: [], confirmed: [] }

/** What to mark before the reader points at anything: whatever settled the outcome. */
function decisive({ findings, lines }: Assessment): Passage[] {
  const problems = findings.filter((f) => isProblem(f) && (f.fields.length || f.line))
  return problems.length ? problems : lines.map((line) => ({ fields: [`lines.${line.index}`] }))
}
