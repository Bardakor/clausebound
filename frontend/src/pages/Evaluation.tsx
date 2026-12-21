import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { client, type Schemas, unwrap } from '@/api/client'
import { evaluation } from '@/api/queries'
import { Button } from '@/components/Button'
import { Page } from '@/components/Page'
import { Loaded, Problem } from '@/components/States'
import { duration, time } from '@/lib/format'
import { REASON, recommendation } from '@/lib/labels'

type Report = Schemas['Report']
type Case = Schemas['CaseResult']

export function Component() {
  const query = useQuery(evaluation)
  const again = useMutation({ mutationFn: () => unwrap(client.POST('/api/evaluation')) })
  return (
    <Page
      title="Evaluation"
      lead="Invented claims with an expected answer worked out from the policy. They run through the same code as the demo."
      actions={
        <Button look="plain" disabled={again.isPending} onClick={() => again.mutate()}>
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
  const failed = report.cases.filter((c) => !c.passed)
  return (
    <div className="mb-16">
      <p className="max-w-3xl">
        {scripted ? (
          <>
            <strong>No language model took part in these results.</strong> The documents were read by a
            small scripted reader, so this measures the rules, the checks and the safety net around a model.
            It says nothing about how well a model reads.
          </>
        ) : (
          <>
            <strong>Measured with {report.provider}.</strong> One run. A model can answer differently each
            time.
          </>
        )}
      </p>
      <p role="status" className="mt-2 text-sm text-print-soft">
        {fresh ? 'Run just now on this server' : `Run on ${time(report.ran_at)}`}. {report.cases.length}{' '}
        claims, median {duration(report.median_ms)}, slowest 5% above {duration(report.p95_ms)}, model cost{' '}
        {report.cost_usd ? `$${report.cost_usd}` : 'none'}.
      </p>

      <ul className="mt-8 divide-y divide-line border-y border-line">
        {report.metrics.map((metric) => (
          <li
            key={metric.key}
            className="grid items-center gap-x-8 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1.3fr)]"
          >
            <div>
              <h2 className="font-semibold">{metric.label}</h2>
              <p className="text-sm text-print-soft">{metric.question}</p>
            </div>
            <p className="text-lg font-semibold">
              {metric.passed}/{metric.total}
            </p>
            <Squares passed={metric.passed} total={metric.total} />
          </li>
        ))}
      </ul>

      <h2 className="mt-14 font-display text-xl font-bold">What went wrong</h2>
      <p className="mt-2 max-w-3xl text-print-soft">
        {scripted
          ? 'All of these are limits of the scripted reader and of pattern matching, and none of them paid too much. Unfamiliar layouts end in a question to the member. The attacks that went unnoticed changed no amount, because amounts come from the rules.'
          : 'Every case where the answer differs from the expected one.'}
      </p>
      <Cases cases={failed} caption="Cases with a wrong answer" />

      <details className="mt-6">
        <summary className="inline-flex min-h-11 items-center font-semibold underline decoration-line-strong underline-offset-4 hover:decoration-print">
          All {report.cases.length} cases
        </summary>
        <Cases cases={report.cases} caption="All cases" />
      </details>
    </div>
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

function Cases({ cases, caption }: { cases: Case[]; caption: string }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable area has to be reachable by keyboard
    <section aria-label={caption} tabIndex={0} className="relative mt-4 overflow-x-auto">
      <table className="w-full min-w-2xl text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line-strong [&>th]:py-2 [&>th]:pr-6 [&>th]:font-semibold">
            <th scope="col">Case</th>
            <th scope="col">Expected</th>
            <th scope="col">Got</th>
            <th scope="col">Wrong</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {cases.map((c) => (
            <tr key={c.id} className="align-top [&>*]:py-2.5 [&>*]:pr-6">
              <th scope="row" className="max-w-sm font-normal">
                {c.title}
                <span className="block text-xs text-print-soft">{c.id}</span>
              </th>
              <td>
                <Outcome {...c.expected} />
              </td>
              <td>
                <Outcome {...c.actual} />
              </td>
              <td className="whitespace-nowrap">
                {c.passed ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Check aria-hidden className="size-4 text-ok" /> Nothing
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <X aria-hidden className="size-4 text-stop" />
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
    </section>
  )
}

function Outcome({ outcome, payable_cents, clauses, review_reasons }: Schemas['Answer']) {
  return (
    <>
      {outcome ? recommendation({ outcome, payable_cents }) : 'No recommendation'}
      {clauses.length > 0 && <span className="text-print-soft"> §{clauses.join(', §')}</span>}
      {review_reasons.map((reason) => (
        <span key={reason} className="block text-xs text-print-soft">
          {REASON[reason]}
        </span>
      ))}
    </>
  )
}
