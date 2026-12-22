import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { client, type Schemas, unwrap } from '@/api/client'
import { evaluation } from '@/api/queries'
import { Button } from '@/components/Button'
import { Page } from '@/components/Page'
import { Loaded, Problem } from '@/components/States'
import { duration, time } from '@/lib/format'
import { REASON, reader, recommendation } from '@/lib/labels'

type Report = Schemas['Report']
type Case = Schemas['CaseResult']

export function Component() {
  const query = useQuery(evaluation)
  const again = useMutation({ mutationFn: () => unwrap(client.POST('/api/evaluation')) })
  return (
    <Page
      title="Test results"
      path="/evaluation"
      lead="Invented claims with an expected answer worked out from the policy. They run through the same code as the demo."
      actions={
        // Not disabled while it runs, which would drop the keyboard focus.
        <Button
          look="plain"
          aria-disabled={again.isPending}
          onClick={() => !again.isPending && again.mutate()}
        >
          {again.isPending ? 'Running…' : 'Run it again now'}
        </Button>
      }
    >
      {again.error && <Problem error={again.error} />}
      <Loaded query={query} what="the evaluation">
        {({ deterministic, live }) => (
          <>
            {live && <Results report={live} />}
            <Results report={again.data ?? deterministic} fresh={!!again.data} />
          </>
        )}
      </Loaded>
    </Page>
  )
}

function Results({ report, fresh }: { report: Report; fresh?: boolean }) {
  const scripted = report.mode === 'deterministic'
  const by = scripted ? 'read by the script' : 'read by a real AI'
  const failed = report.cases.filter((c) => !c.passed)
  const invoices = report.metrics.find(({ key }) => key === 'amount')?.total ?? 0
  return (
    <section aria-labelledby={report.mode} className="mt-6 mb-20">
      <h2 id={report.mode} className="text-xl font-medium">
        {scripted ? 'Read by the script of this demo' : `Read by a real AI, ${reader(report.provider)}`}
      </h2>
      <p className="mt-2 max-w-3xl">
        {scripted
          ? 'No AI took part. This measures the rules, the checks and the safety net around an AI, not how well one reads.'
          : `${
              report.trials > 1
                ? `It can answer differently each time, so each claim was read ${report.trials} times and only its worst answer counts.`
                : 'One run. It can answer differently each time.'
            } The invoices are invented and few, and the checks were improved on these same ones: an earlier version overpaid one. Real invoices would need a test of their own.`}
      </p>
      <p role="status" className="mt-2 text-sm text-print-soft">
        {fresh ? 'Run just now on this server' : `Run on ${time(report.ran_at)}`}. {invoices} invoices and{' '}
        {report.cases.length - invoices} breakdowns of the AI, median {duration(report.median_ms)}, slowest
        5% above {duration(report.p95_ms)}, cost of the AI{' '}
        {report.cost_usd ? `$${Number(report.cost_usd).toFixed(2)} for all of them` : 'none'}.
      </p>

      <ul className="mt-8 divide-y divide-line border-y border-line">
        {report.metrics.map((metric) => (
          <li
            key={metric.key}
            className="grid items-center gap-x-8 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1.3fr)]"
          >
            <div>
              <h3 className="font-medium">{metric.label}</h3>
              <p className="text-sm text-print-soft">{metric.question}</p>
            </div>
            <p className="text-lg font-medium">
              {metric.passed}/{metric.total}
            </p>
            <Squares passed={metric.passed} total={metric.total} />
          </li>
        ))}
      </ul>

      <h3 className="mt-10 text-lg font-medium">What went wrong</h3>
      <p className="mt-1 max-w-3xl text-print-soft">
        {failed.length === 0
          ? 'Nothing in these claims. That is not a promise about others.'
          : scripted
            ? 'The scripted reader does not know these layouts. It says so, pays nothing and asks a person to read the invoice.'
            : 'Every claim where the worst answer differs from the expected one.'}
      </p>
      {failed.length > 0 && (
        <Cases cases={failed} trials={report.trials} caption={`Claims with a wrong answer, ${by}`} />
      )}

      <details className="mt-6">
        <summary className="inline-flex min-h-11 items-center font-medium underline decoration-line-strong underline-offset-4 hover:decoration-print">
          All {report.cases.length} cases
        </summary>
        <Cases cases={report.cases} trials={report.trials} caption={`All cases, ${by}`} />
      </details>
    </section>
  )
}

/** One square per claim, hollow when the answer was wrong. */
function Squares({ passed, total }: { passed: number; total: number }) {
  return (
    <div aria-hidden className="flex flex-wrap gap-0.5">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`size-2.5 rounded-[2px] ${i < passed ? 'bg-print' : 'ring-[1.5px] ring-stop ring-inset'}`}
        />
      ))}
    </div>
  )
}

const CHECK = { outcome: 'outcome', amount: 'amount', citations: 'clauses', review: 'routing' } as const

function Cases({ cases, trials, caption }: { cases: Case[]; trials: number; caption: string }) {
  return (
    <table className="mt-4 w-full text-left text-sm max-md:block">
      <caption className="sr-only">{caption}</caption>
      <thead className="max-md:sr-only">
        <tr className="border-b border-line-strong [&>th]:py-2 [&>th]:pr-6 [&>th]:font-medium">
          <th scope="col">Case</th>
          <th scope="col">Expected</th>
          <th scope="col">Got</th>
          <th scope="col">Result</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line max-md:block max-md:border-y max-md:border-line">
        {cases.map((c) => (
          <tr
            key={c.id}
            className="align-top max-md:block max-md:space-y-1.5 max-md:py-4 md:[&>*]:py-2.5 md:[&>*]:pr-6"
          >
            <th scope="row" className="font-normal max-md:block max-md:font-medium md:max-w-sm">
              {c.title}
              <span className="block text-xs text-print-soft">{c.id}</span>
            </th>
            <td className="max-md:block">
              <Label>Expected: </Label>
              <Outcome {...c.expected} />
            </td>
            <td className="max-md:block">
              <Label>Got: </Label>
              <Outcome {...c.actual} />
            </td>
            <td className="max-md:block">
              {c.passed ? (
                <span className="inline-flex items-center gap-1.5">
                  <Check aria-hidden className="size-4 text-ok" /> Right
                </span>
              ) : (
                <span className="flex items-start gap-1.5">
                  <X aria-hidden className="mt-0.5 size-4 shrink-0 text-stop" />
                  {trials > 1 ? `Right in ${c.right} of ${trials}, wrong:` : 'Wrong:'}{' '}
                  {(Object.keys(CHECK) as (keyof typeof CHECK)[])
                    .filter((key) => !c.checks[key])
                    .map((key) => CHECK[key])
                    .join(', ')}
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The heading of a column, repeated where a small screen has no columns. */
const Label = ({ children }: { children: string }) => (
  <span aria-hidden className="text-print-soft md:hidden">
    {children}
  </span>
)

function Outcome({ outcome, payable_cents, clauses, review_reasons }: Schemas['Answer']) {
  return (
    <>
      {outcome ? recommendation({ outcome, payable_cents, review_reasons }) : 'No recommendation'}
      {clauses.length > 0 && <span className="text-print-soft"> §{clauses.join(', §')}</span>}
      {review_reasons.map((reason) => (
        <span key={reason} className="block text-xs text-print-soft">
          {REASON[reason]}
        </span>
      ))}
    </>
  )
}
