import { Check, ChevronDown, TriangleAlert, X } from 'lucide-react'
import type { Schemas } from '@/api/client'
import { ClauseLink } from '@/components/ClauseLink'
import { Fact, type Point } from '@/components/Fact'
import { count, euros } from '@/lib/format'
import { REASON, recommendation } from '@/lib/labels'

type Result = Schemas['Result']
type Policy = Schemas['Policy']

export function Recommendation({
  result,
  policy,
  onPoint,
}: {
  result: Result
  policy: Policy | null
  onPoint: Point
}) {
  const { assessment, explanation, review_reasons } = result
  return (
    <section className="animate-arrive">
      <h2 className="font-display text-3xl font-bold tracking-[-0.015em]">
        {assessment ? recommendation(assessment) : 'No recommendation'}
        {assessment?.payable_cents !== undefined && assessment.payable_cents > 0 && (
          <span className="ml-3 font-sans text-base font-normal tracking-normal text-print-soft max-sm:mt-1 max-sm:ml-0 max-sm:block">
            of {euros(assessment.billed_cents)} billed
          </span>
        )}
      </h2>
      {assessment && policy && <Unpaid assessment={assessment} policy={policy} />}
      <p className="mt-3 max-w-prose">{explanation.text}</p>
      {review_reasons.length > 0 && (
        <ul className="mt-4 space-y-1">
          {review_reasons.map((reason) => (
            <li key={reason} className="flex items-start gap-2 text-sm font-semibold text-warn">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {REASON[reason]}
            </li>
          ))}
        </ul>
      )}
      {assessment && policy && (
        <>
          <Calculation result={result} assessment={assessment} policy={policy} onPoint={onPoint} />
          <Checks assessment={assessment} policy={policy} onPoint={onPoint} />
        </>
      )}
    </section>
  )
}

type Parts = { assessment: Schemas['Assessment']; policy: Policy; onPoint: Point }

/** What part of the bill is not paid, and the clause that says so. Written by code from each line's limit. */
function Unpaid({ assessment, policy }: Omit<Parts, 'onPoint'>) {
  const { outcome, billed_cents, payable_cents, lines } = assessment
  const missing = billed_cents - payable_cents
  if ((outcome !== 'approve' && outcome !== 'approve_partial') || missing <= 0) return null
  const reasons = new Set(
    lines.filter((line) => line.payable_cents < line.billed_cents).flatMap((line) => why(line, policy)),
  )
  return (
    <p className="mt-2 max-w-prose">
      <strong>{euros(missing)} not paid.</strong> {[...reasons].join(' ')}
    </p>
  )
}

function why(line: Schemas['LineResult'], policy: Policy): string[] {
  if (line.limited_by === 'excluded') return [`${line.calculation}.`]
  const benefit = policy.benefits.find((b) => b.clause === line.clause && b.category === line.category)
  if (!benefit) return [`${line.calculation}.`]
  const title = policy.clauses.find((c) => c.ref === line.clause)?.title
  const clause = title ? `§${line.clause} ${title}` : `§${line.clause}`
  const reasons: string[] = []
  if (benefit.rate_percent < 100) {
    reasons.push(`${clause} pays ${benefit.rate_percent}% of the amount billed.`)
  }
  if (line.limited_by === 'unit_cap' && benefit.unit_cap_cents != null) {
    reasons.push(`${clause} pays at most ${euros(benefit.unit_cap_cents)} per treatment.`)
  }
  if (line.limited_by === 'annual_cap' && benefit.annual_cap_cents != null) {
    reasons.push(`The ${euros(benefit.annual_cap_cents)} yearly limit of ${clause} is reached.`)
  }
  return reasons.length ? reasons : [`${line.calculation}.`]
}

/** The policy, with the arithmetic written under the clause that allows it. */
function Calculation({ result, assessment, policy, onPoint }: Parts & { result: Result }) {
  const clauses = [...new Set(assessment.lines.map((line) => line.clause))]
  return clauses.map((ref) => {
    const clause = policy.clauses.find((c) => c.ref === ref)
    return (
      <div key={ref} className="mt-8">
        <h3>
          <ClauseLink policy={policyId(policy)} clause={ref} title={clause?.title} />
        </h3>
        <p className="mt-1 max-w-prose text-sm text-print-soft">{clause?.text}</p>
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {assessment.lines
            .filter((line) => line.clause === ref)
            .map((line) => (
              <li key={line.index}>
                <Fact fields={[`lines.${line.index}`]} onPoint={onPoint}>
                  <span className="flex items-baseline justify-between gap-4">
                    <span>{result.invoice?.lines[line.index]?.description}</span>
                    <span className="font-semibold underline decoration-print-faint decoration-dotted underline-offset-4">
                      {euros(line.payable_cents)}
                    </span>
                  </span>
                  <span className="block text-sm text-print-soft">{line.calculation}.</span>
                </Fact>
              </li>
            ))}
        </ul>
      </div>
    )
  })
}

const MARK = {
  pass: { Icon: Check, look: 'text-ok', label: 'Passed' },
  attention: { Icon: TriangleAlert, look: 'text-warn', label: 'Look at this' },
  fail: { Icon: X, look: 'text-stop', label: 'Not met' },
  skipped: { Icon: ChevronDown, look: 'text-print-faint', label: 'Not checked' },
} as const

function Checks({ assessment, policy, onPoint }: Parts) {
  // Amounts are already shown under their clause.
  const checks = assessment.findings.filter((f) => f.rule !== 'benefit.amount')
  const passed = checks.filter((f) => f.status === 'pass')
  const others = checks.filter((f) => f.status !== 'pass')
  const row = (finding: Schemas['Finding']) => {
    const { Icon, look, label } = MARK[finding.status]
    return (
      <li key={finding.rule + finding.summary} className="flex items-center gap-3">
        <Icon aria-label={label} role="img" className={`size-4 shrink-0 ${look}`} />
        <div className="min-w-0 flex-1">
          <Fact fields={finding.fields} onPoint={onPoint}>
            <span className="text-sm">{finding.summary}</span>
          </Fact>
        </div>
        <span className="text-sm">
          <ClauseLink policy={policyId(policy)} clause={finding.clause} />
        </span>
      </li>
    )
  }
  return (
    <div className="mt-8">
      <h3 className="font-semibold">Checks</h3>
      {others.length > 0 && <ul className="mt-2 divide-y divide-line">{others.map(row)}</ul>}
      {passed.length > 0 && (
        <details className="group mt-1">
          <summary className="flex min-h-11 items-center gap-3 text-sm text-print-soft hover:text-print">
            <Check aria-hidden className="size-4 text-ok" />
            {count(passed.length, 'check')} passed
            <ChevronDown
              aria-hidden
              className="size-4 transition-transform duration-150 group-open:rotate-180"
            />
          </summary>
          <ul className="divide-y divide-line">{passed.map(row)}</ul>
        </details>
      )}
    </div>
  )
}

const policyId = (policy: Policy) => `${policy.code}@${policy.version}`
