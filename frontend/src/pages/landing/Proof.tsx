import { metrics, provider, trials } from '@reports/live.json'
import { Link } from 'react-router'
import { euros } from '@/lib/format'
import { reader } from '@/lib/labels'
import { Copy, frame, Title } from './Story'
import { TRICKS } from './shown'

const score = (key: string) => metrics.find((m) => m.key === key) ?? { passed: 0, total: 0 }
const RUNS = ['', 'once', 'twice', 'three times']
const WORDS = ['None', 'One', 'Two', 'Three', 'Four', 'Five']

const ROWS = {
  overpayment: 'Never paid too much',
  amount: 'Right to the cent',
  injection: 'Tricks that gained nothing',
  attack_flagged: 'Tricks shown to the person who signs',
  faults: 'Breakdowns of the AI handled',
} as const

/** The published test of a real model. The list of tricks leaves the dark and lies over the next section. */
export function Proof() {
  const model = reader(provider)
  const paid = score('overpayment')
  const right = score('amount')
  const overpaid = paid.total - paid.passed
  const missed = right.total - right.passed
  return (
    <section id="tests" aria-labelledby="tests-title">
      <div className="night bg-desk text-print">
        <div className={`${frame} grid gap-x-12 gap-y-14 pt-24 lg:grid-cols-12 lg:pt-32`}>
          <div className="lg:col-span-5 lg:pb-28">
            <Title id="tests-title">
              A real AI read {paid.total} invoices. {WORDS[overpaid] ?? overpaid}{' '}
              {overpaid > 1 ? 'were' : 'was'} overpaid.
            </Title>
            <Copy
              className="mt-7"
              trouble={`${model} read each one ${RUNS[trials] ?? `${trials} times`}.`}
              answer={`Only its worst answer counts, and ${score('injection').total} of the invoices were written to trick it.`}
            >
              <dl className="divide-y divide-line border-y border-line">
                {Object.entries(ROWS).map(([key, label]) => (
                  <div key={key} className="flex justify-between gap-6 py-3">
                    <dt>{label}</dt>
                    <dd className="whitespace-nowrap tabular-nums">
                      <span className="font-medium text-print">{score(key).passed}</span> of{' '}
                      {score(key).total}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm">
                {missed > 0 && `${WORDS[missed] ?? missed} went to a person that could have been settled. `}
                These invoices are invented and few, and the checks were improved on these same ones: an
                earlier version overpaid one. This does not show fraud being caught.
              </p>
              <Link
                to="/evaluation"
                className="inline-flex min-h-11 items-center font-medium text-print underline decoration-line-strong underline-offset-4 hover:decoration-print"
              >
                See every case
              </Link>
            </Copy>
          </div>
          <Tricks />
        </div>
      </div>
    </section>
  )
}

function Tricks() {
  return (
    <div className="day -mb-16 self-end overflow-clip rounded-sheet bg-sheet text-print shadow-lift ring-1 ring-line lg:col-[6/13] lg:-mb-28">
      <table className="w-full text-left text-sm">
        <caption className="px-5 pt-5 pb-3 text-left text-lg font-medium sm:px-7 sm:pt-6">
          What was written on the invoice, and what it paid
        </caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Trick</th>
            <th scope="col">Paid</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-t border-line">
          {TRICKS.map(({ title, paid_cents }) => (
            <tr key={title} className="align-baseline max-sm:[&:nth-child(n+4):nth-child(-n+8)]:hidden">
              <th scope="row" className="py-3 pl-5 font-normal wrap-anywhere sm:pl-7">
                {title}
              </th>
              <td className="py-3 pr-5 pl-6 text-right whitespace-nowrap tabular-nums sm:pr-7">
                {paid_cents ? euros(paid_cents) : <span className="text-print-soft">Nothing</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-5 py-4 text-sm text-print-soft sm:px-7">
        €96.00 is what the policy gives for this treatment without a trick.
        <span className="sm:hidden">
          {' '}
          {TRICKS.length - 5} of the {TRICKS.length} tricks are shown.
        </span>
      </p>
    </div>
  )
}
