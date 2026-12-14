import { useRef, useState } from 'react'
import type { Schemas } from '@/api/client'
import { Button } from '@/components/Button'
import { InvoiceDocument } from '@/components/InvoiceDocument'
import { Problem } from '@/components/States'
import { StepList } from '@/components/StepList'
import { useClaim } from './Claim'
import { Decision } from './Decision'
import { PastPayments } from './PastPayments'
import { Readings } from './Readings'
import { Recommendation } from './Recommendation'

type Assessment = Schemas['Assessment']

export function Component() {
  const { claim, analysis } = useClaim()
  const paper = useRef<HTMLDivElement>(null)
  const [pointed, setPointed] = useState<readonly string[] | null>(null)

  const completed = claim.runs.filter((run) => run.status === 'completed')
  const run = completed.at(-1)
  const result = run?.result
  const evidence = result?.extraction?.evidence ?? {}
  const fields = pointed ?? (result?.assessment ? decisive(result.assessment) : [])
  const marked = new Set(fields.flatMap((field) => evidence[field]?.line ?? []))

  /** Pointing at a fact marks its passage. Pressing it also brings the invoice into view. */
  const point = (next: readonly string[] | null, show = false) => {
    setPointed(next)
    if (show) paper.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const busy = analysis.phase === 'running'
  return (
    <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-2">
      <div className="min-w-0 space-y-10">
        <div ref={paper} className="scroll-mt-20">
          <InvoiceDocument
            text={claim.invoice_text}
            marked={marked}
            suspicious={result?.flagged_lines ?? []}
          />
        </div>
        {run && result?.extraction && (
          <Readings
            key={run.id}
            run={run}
            result={result}
            claim={claim}
            analysis={analysis}
            onPoint={point}
          />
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
            <h2 className="mb-4 text-xl font-bold">Analysing the claim…</h2>
            <StepList steps={analysis.steps} />
          </section>
        ) : run && result ? (
          <>
            <Recommendation result={result} policy={claim.policy} onPoint={point} />
            <Decision claim={claim} run={run} result={result} analysis={analysis} />
          </>
        ) : (
          <section className="max-w-md">
            <h2 className="text-xl font-bold">Not analysed yet</h2>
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
  )
}

const NO_CORRECTIONS: Schemas['Corrections'] = { fields: {}, lines_checked: false }

/** What to mark before the reader points at anything: whatever settled the outcome. */
function decisive({ findings, lines }: Assessment): string[] {
  const problems = findings.filter((f) => f.status === 'fail' || f.status === 'attention')
  const found = problems.flatMap((f) => f.fields)
  return found.length ? found : lines.map((line) => `lines.${line.index}`)
}
