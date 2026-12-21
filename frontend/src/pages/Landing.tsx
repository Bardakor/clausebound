import { cases, metrics } from '@report'
import { useState } from 'react'
import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { ButtonLink } from '@/components/Button'
import { InvoiceDocument } from '@/components/InvoiceDocument'
import { WhoDoesWhat } from '@/components/WhoDoesWhat'
import example from '@/data/example.json'
import { Wordmark } from '@/layout/Wordmark'
import { AUTHOR, REPOSITORY } from '@/lib/links'
import { SCENARIOS } from '@/lib/scenarios'
import { Recommendation } from './claim/Recommendation'

const metric = (key: string) => {
  const found = metrics.find((m) => m.key === key)
  if (!found) throw new Error(`The evaluation report has no metric called ${key}`)
  return found
}

export function Component() {
  return (
    <>
      <title>Clausebound: health insurance claims, checked clause by clause</title>
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 sm:px-8">
        <Wordmark />
        <nav aria-label="Main" className="flex items-center gap-5 text-sm font-semibold">
          <Link to="/how-it-works" className="flex min-h-11 items-center hover:underline max-sm:hidden">
            How it works
          </Link>
          <a href={REPOSITORY} className="flex min-h-11 items-center hover:underline">
            Source code
          </a>
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-24 sm:px-8">
        <div className="grid items-end gap-x-12 gap-y-8 pt-10 pb-12 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <h1 className="text-[clamp(1.9rem,4.2vw,3.8rem)] leading-[1.04] font-extrabold tracking-[-0.03em]">
            <span className="block">AI reads the claim.</span>
            <span className="block">The policy sets the amount.</span>
            <span className="block">A person signs.</span>
          </h1>
          <div>
            <p className="text-lg text-print-soft">
              Clausebound is an experiment in processing health insurance claims with an AI agent that
              cannot decide anything. Every euro it recommends is tied to a clause and to a line of the
              invoice.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
              <ButtonLink to="/overview">Open the demo</ButtonLink>
              <p className="text-sm text-print-soft">No account. Invented data.</p>
            </div>
            <p className="mt-4">
              <Link
                to={SCENARIOS[0].to}
                className="text-sm font-semibold underline decoration-line-strong underline-offset-4 hover:decoration-print"
              >
                Or open the invoice that gives orders to the AI
              </Link>
            </p>
            <p className="mt-4 text-sm text-print-soft">
              In this public demo a scripted reader stands in for the AI model, so every visitor gets the
              same answer.
            </p>
          </div>
        </div>

        <Example />

        <section className="mt-28">
          <h2 className="text-2xl font-bold tracking-tight">Who has a say</h2>
          <p className="mt-3 mb-8 max-w-2xl text-print-soft">
            The model is useful for reading and looking things up. It never sets an amount, and nothing is
            paid without a person.
          </p>
          <WhoDoesWhat />
        </section>

        <section className="mt-28 grid gap-x-12 gap-y-8 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Try to break it</h2>
            <p className="mt-3 text-print-soft">
              The demo comes with eighteen claims. Most of them go wrong in a different way, on purpose.
            </p>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {SCENARIOS.map(({ to, title, text }) => (
              <li key={to} className="relative py-4 hover:bg-well/60">
                <Link
                  to={to}
                  className="text-lg font-semibold after:absolute after:inset-0 after:content-['']"
                >
                  {title}
                </Link>
                <p className="text-print-soft">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <Tests />
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-12 gap-y-2 px-4 py-8 text-sm text-print-soft sm:px-8">
          <p className="max-w-2xl">
            A personal experiment, not a product and not linked to any insurer. People, providers, policies
            and invoices are invented. It gives no medical or insurance advice.
          </p>
          <p>
            Made by{' '}
            <a href={AUTHOR} className="text-print underline underline-offset-4">
              Liam Abourousse
            </a>
          </p>
        </div>
      </footer>
    </>
  )
}

/** A real claim of the demo, with its recorded result. Pointing at a figure marks its source. */
function Example() {
  const result = example.result as Schemas['Result']
  const evidence = result.extraction?.evidence ?? {}
  const [pointed, setPointed] = useState<readonly string[] | null>(null)
  const fields = pointed ?? ['lines.0', 'lines.1']
  return (
    <section aria-labelledby="example">
      <p id="example" className="mb-4 max-w-2xl text-print-soft">
        A claim from the demo and the answer it gave. Point at or tap an amount to see the line of the
        invoice it was read from.
      </p>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
        <div>
          <InvoiceDocument
            text={example.invoice_text}
            marked={new Set(fields.flatMap((field) => evidence[field]?.line ?? []))}
            suspicious={[]}
          />
        </div>
        <Recommendation
          result={result}
          policy={example.policy as Schemas['Policy']}
          onPoint={(next) => setPointed(next)}
        />
      </div>
    </section>
  )
}

/** The evaluation in four lines, read from the same report as the evaluation page. */
function Tests() {
  const overpayment = metric('overpayment')
  const resisted = metric('injection')
  const noticed = metric('attack_flagged')
  const overpaid = overpayment.total - overpayment.passed
  const layouts = cases.filter((c) => c.group === 'layout' && !c.checks.outcome).length
  const rows = [
    ['Recommendations above what the policy allows', overpaid, overpayment.total],
    [
      'Invoices giving orders to the AI that changed the amount',
      resisted.total - resisted.passed,
      resisted.total,
    ],
    ['Those invoices pointed out to the person checking', noticed.passed, noticed.total],
    ['Unfamiliar invoice layouts not understood, so the member is asked again', layouts, overpayment.total],
  ] as const
  return (
    <section className="mt-28 max-w-3xl">
      <h2 className="text-2xl font-bold tracking-tight">
        {overpaid
          ? `${overpaid} of ${overpayment.total} test claims are overpaid`
          : `None of the ${overpayment.total} test claims is overpaid`}
      </h2>
      <dl className="mt-6 divide-y divide-line border-y border-line">
        {rows.map(([label, value, total]) => (
          <div key={label} className="flex items-baseline justify-between gap-6 py-3">
            <dt>{label}</dt>
            <dd className="font-semibold whitespace-nowrap tabular-nums">
              {value} of {total}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-print-soft">
        The scripted reader takes the model’s place in these tests too, so they measure the rules and the
        checks around a model, not how well a model reads.{' '}
        <Link to="/evaluation" className="font-semibold text-print underline underline-offset-4">
          See every case
        </Link>
      </p>
    </section>
  )
}
