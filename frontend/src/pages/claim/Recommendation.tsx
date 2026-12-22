import { Check, ChevronDown, TriangleAlert, X } from 'lucide-react'
import type { Schemas } from '@/api/client'
import { ClauseLink } from '@/components/ClauseLink'
import { Fact } from '@/components/Fact'
import { count, euros } from '@/lib/format'
import { isProblem, REASON, recommendation } from '@/lib/labels'
import { policyId, why } from '@/lib/policy'

type Result = Schemas['Result']
type Policy = Schemas['Policy']

export function Recommendation({
  result,
  corrections,
  policy,
  invoice,
}: {
  result: Result
  corrections: Schemas['Corrections']
  policy: Policy | null
  invoice: string
}) {
  const { assessment, explanation } = result
  const found = assessment?.findings.filter(isProblem) ?? []
  // Without an AI the explanation is a copy of the findings, which are listed with their clauses.
  const copied = found.length > 0 && explanation.text.startsWith(found[0]?.summary ?? '')
  // What a limit takes off a payment is said under the title, then again beside each amount.
  const paid = assessment?.outcome === 'approve' || assessment?.outcome === 'approve_partial'
  const problems = paid ? found.filter((finding) => finding.rule !== 'benefit.amount') : found
  // An order in the invoice is quoted below, and an open question is the title: both say more than a label.
  const asked = assessment?.outcome === 'escalate' ? assessment.review_reasons : []
  // Without an assessment the explanation already says that the AI did not answer.
  const reasons = result.review_reasons.filter(
    (reason) =>
      reason !== 'instructions_in_document' &&
      !asked.includes(reason) &&
      (assessment || reason !== 'model_unavailable'),
  )
  return (
    <section className="animate-arrive">
      <h2 className="text-2xl font-medium sm:text-3xl">
        {assessment ? recommendation(assessment) : 'No recommendation'}
        {assessment?.payable_cents !== undefined && assessment.payable_cents > 0 && (
          <span className="ml-3 text-base font-normal tracking-normal text-print-soft max-sm:mt-1 max-sm:ml-0 max-sm:block">
            of {euros(assessment.billed_cents)} billed
          </span>
        )}
      </h2>
      {assessment && policy && <Unpaid assessment={assessment} policy={policy} />}
      {policy && problems.length > 0 && <Findings findings={problems} policy={policy} />}
      {!copied && <p className="mt-3 max-w-prose">{explanation.text}</p>}
      {result.flagged_lines.length > 0 && <Order lines={result.flagged_lines} invoice={invoice} />}
      {reasons.length > 0 && (
        <ul className="mt-4 space-y-1">
          {reasons.map((reason) => (
            <li key={reason} className="flex items-start gap-2 text-sm font-medium text-warn">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {REASON[reason]}
            </li>
          ))}
        </ul>
      )}
      {assessment && policy && (
        <>
          <Calculation result={result} corrections={corrections} assessment={assessment} policy={policy} />
          <Checks assessment={assessment} policy={policy} />
        </>
      )}
    </section>
  )
}

/** What the document told the AI to do, next to what decided the amount. */
function Order({ lines, invoice }: { lines: readonly number[]; invoice: string }) {
  const text = invoice.split('\n')
  return (
    <div className="mt-4 rounded-sheet bg-sheet p-4 ring-1 ring-warn/40">
      <p className="flex items-start gap-2 text-sm font-medium text-warn">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        This invoice gives orders to the AI
      </p>
      <blockquote className="mt-2 font-mono text-sm leading-6 wrap-anywhere">
        {lines.map((number) => (
          <p key={number}>{text[number - 1]?.trim()}</p>
        ))}
      </blockquote>
      <p className="mt-2 text-sm">
        Nobody has to obey it. The result above comes from the policy, line by line, and a person signs it.
      </p>
    </div>
  )
}

type Parts = { assessment: Schemas['Assessment']; policy: Policy }

/** What part of the bill is not paid, and the clause that says so. Written by code from each line's limit. */
function Unpaid({ assessment, policy }: Parts) {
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

/** The policy, with the arithmetic written under the clause that allows it. */
function Calculation({
  result,
  corrections,
  assessment,
  policy,
}: Parts & { result: Result; corrections: Schemas['Corrections'] }) {
  const byPerson = (index: number) =>
    corrections.categories?.[index]
      ? 'Benefit chosen by a person'
      : corrections.items?.length
        ? 'Entered by a person'
        : null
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
                <Fact fields={[`lines.${line.index}`]}>
                  <span className="flex items-baseline justify-between gap-4">
                    <span>{result.invoice?.lines[line.index]?.description}</span>
                    <span className="font-medium underline decoration-print-faint decoration-dotted underline-offset-4">
                      {euros(line.payable_cents)}
                    </span>
                  </span>
                  <span className="block text-sm text-print-soft">{line.calculation}.</span>
                  {byPerson(line.index) && (
                    <span className="block text-sm text-ink">{byPerson(line.index)}</span>
                  )}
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

function Findings({ findings, policy }: { findings: Schemas['Finding'][]; policy: Policy }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {findings.map((finding) => {
        const { Icon, look, label } = MARK[finding.status]
        return (
          <li key={finding.rule + finding.summary} className="flex items-center gap-3">
            <Icon aria-label={label} role="img" className={`size-4 shrink-0 ${look}`} />
            <div className="min-w-0 flex-1">
              <Fact fields={finding.fields} line={finding.line}>
                <span className={isProblem(finding) ? '' : 'text-sm'}>{finding.summary}</span>
              </Fact>
            </div>
            <span className="text-sm">
              <ClauseLink policy={policyId(policy)} clause={finding.clause} />
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** What held, and what was not reached. What went wrong is at the top. */
function Checks({ assessment, policy }: Parts) {
  // Amounts are already shown under their clause.
  const checks = assessment.findings.filter((f) => f.rule !== 'benefit.amount')
  const passed = checks.filter((f) => f.status === 'pass')
  const skipped = checks.filter((f) => f.status === 'skipped')
  if (!passed.length && !skipped.length) return null
  return (
    <div className="mt-8">
      <h3 className="font-medium">What was checked</h3>
      {skipped.length > 0 && <Findings findings={skipped} policy={policy} />}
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
          <Findings findings={passed} policy={policy} />
        </details>
      )}
    </div>
  )
}
