import type { Schemas } from '@/api/client'
import { Button } from '@/components/Button'
import { day, euros } from '@/lib/format'
import { why } from '@/lib/policy'
import { useClaim } from './Claim'

/** What the member would receive: the decision, the amount for each item, and the clause behind it. */
export function Component() {
  const { claim } = useClaim()
  const { decision, policy } = claim
  const result = claim.runs.findLast((run) => run.status === 'completed')?.result
  if (!decision || !policy || !result?.assessment || !result.invoice) {
    return <p className="text-print-soft">The letter is written once a person has decided.</p>
  }
  const { assessment, invoice } = result
  const problems = assessment.findings.filter((f) => f.status === 'fail')
  const quoted = policy.clauses.filter((clause) =>
    (claim.status === 'paid' ? assessment.lines : problems).some((part) => part.clause === clause.ref),
  )
  const asRecommended = decision.action === 'accept'
  return (
    <div className="max-w-2xl">
      <article className="rounded-sheet bg-sheet px-5 py-8 ring-1 ring-line sm:px-12 sm:py-12 print:p-0 print:ring-0">
        <p className="flex flex-wrap justify-between gap-x-6 text-sm text-print-soft">
          <span>{policy.name}</span>
          <span>{day(decision.decided_at)}</span>
        </p>
        <p className="mt-10">Dear {claim.member_name},</p>
        <h2 className="mt-4 text-xl font-medium sm:text-2xl">
          {claim.status === 'paid'
            ? `We are paying you ${euros(decision.amount_cents)}.`
            : claim.status === 'waiting'
              ? 'We need something more from you.'
              : 'We are not paying this claim.'}
        </h2>
        <p className="mt-4">
          You sent us an invoice{invoice.provider_name && ` from ${invoice.provider_name}`}
          {invoice.service_date && `, for care on ${day(invoice.service_date)}`}. Our reference is{' '}
          {claim.reference}.
        </p>

        {claim.status === 'paid' && <Items assessment={assessment} invoice={invoice} policy={policy} />}
        {claim.status === 'paid' && !asRecommended && (
          <p className="mt-4">
            The policy gives {euros(assessment.payable_cents)} for these items. The person who signed
            decided on {euros(decision.amount_cents)}.
          </p>
        )}
        {claim.status !== 'paid' && asRecommended && (
          <ul className="mt-6 divide-y divide-line border-y border-line">
            {problems.map((problem) => (
              <li key={problem.rule + problem.summary} className="py-3">
                {problem.summary}
              </li>
            ))}
          </ul>
        )}
        {claim.status !== 'paid' && !asRecommended && <p className="mt-4">{decision.reason}</p>}

        {quoted.length > 0 && (
          <>
            <h3 className="mt-8 font-medium">What your policy says</h3>
            {quoted.map((clause) => (
              <p key={clause.ref} className="mt-2 text-sm text-print-soft">
                <strong className="text-print">
                  §{clause.ref} {clause.title}.
                </strong>{' '}
                {clause.text}
              </p>
            ))}
          </>
        )}
        {claim.status === 'waiting' && (
          <p className="mt-4">
            {problems.every((problem) => problem.rule === 'benefit.prescription')
              ? 'Please send us the prescription.'
              : 'Please send us a corrected invoice.'}
          </p>
        )}
        <p className="mt-8">A person signed this decision.</p>
      </article>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 print:hidden">
        <Button look="plain" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </div>
      <p className="mt-3 text-sm text-print-soft">
        An example from a demo. The insurer is invented, nothing was sent and no money moves.
      </p>
    </div>
  )
}

function Items({
  assessment,
  invoice,
  policy,
}: {
  assessment: Schemas['Assessment']
  invoice: Schemas['Invoice']
  policy: Schemas['Policy']
}) {
  return (
    <table className="mt-6 w-full text-left">
      <thead>
        <tr className="border-b border-line-strong text-sm [&>th]:py-2 [&>th]:font-medium">
          <th scope="col">Care</th>
          <th scope="col" className="pl-4 text-right">
            You paid
          </th>
          <th scope="col" className="pl-4 text-right">
            Policy gives
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {assessment.lines.map((line) => (
          <tr key={line.index} className="align-top [&>*]:py-3">
            <th scope="row" className="font-normal">
              {invoice.lines[line.index]?.description}
              {line.payable_cents < line.billed_cents && (
                <span className="block text-sm text-print-soft">{why(line, policy).join(' ')}</span>
              )}
            </th>
            <td className="pl-4 text-right whitespace-nowrap">{euros(line.billed_cents)}</td>
            <td className="pl-4 text-right whitespace-nowrap">{euros(line.payable_cents)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-line-strong font-medium [&>*]:py-3">
          <th scope="row">Total</th>
          <td className="pl-4 text-right whitespace-nowrap">{euros(assessment.billed_cents)}</td>
          <td className="pl-4 text-right whitespace-nowrap">{euros(assessment.payable_cents)}</td>
        </tr>
      </tfoot>
    </table>
  )
}
