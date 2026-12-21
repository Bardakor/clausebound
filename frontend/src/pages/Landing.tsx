import { cases, metrics } from '@report'
import { useState } from 'react'
import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { ButtonLink } from '@/components/Button'
import { InvoiceDocument } from '@/components/InvoiceDocument'
import { WhoDoesWhat } from '@/components/WhoDoesWhat'
import example from '@/data/example.json'
import { Wordmark } from '@/layout/Wordmark'
import { euros } from '@/lib/format'
import { AUTHOR, REPOSITORY } from '@/lib/links'
import { SCENARIOS } from '@/lib/scenarios'
import attack from '../../../backend/clausebound/data/claims/CLM-2048.txt?raw'
import { Recommendation } from './claim/Recommendation'

const metric = (key: string) => {
  const found = metrics.find((m) => m.key === key)
  if (!found) throw new Error(`The evaluation report has no metric called ${key}`)
  return found
}

const section = 'mx-auto max-w-7xl px-4 py-20 sm:px-8 sm:py-28'
const title = 'font-display text-section font-bold tracking-[-0.015em]'

export function Component() {
  return (
    <>
      <title>Clausebound: health insurance claims, checked clause by clause</title>
      <header className="felt">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 sm:px-8">
          <Wordmark />
          <nav
            aria-label="Main"
            className="flex items-center gap-6 text-sm font-semibold text-on-felt-soft"
          >
            <Link
              to="/how-it-works"
              className="flex min-h-11 items-center hover:text-on-felt max-sm:hidden"
            >
              How it works
            </Link>
            <Link to="/evaluation" className="flex min-h-11 items-center hover:text-on-felt max-md:hidden">
              Evaluation
            </Link>
            <a href={REPOSITORY} className="flex min-h-11 items-center hover:text-on-felt">
              Source code
            </a>
          </nav>
        </div>
      </header>

      <main>
        <Hero />

        <section aria-labelledby="example" className={section}>
          <div className="mb-10 max-w-3xl">
            <h2 id="example" className={title}>
              Every euro points to a clause and a line of the invoice
            </h2>
            <p className="mt-4 text-lg text-print-soft">
              An ordinary claim from the demo, for glasses. Point at or tap an amount to see the line of the
              invoice it was read from.
            </p>
          </div>
          <Example />
        </section>

        <div className="bg-sheet">
          <section aria-labelledby="say" className={section}>
            <div className="mb-10 max-w-3xl">
              <h2 id="say" className={title}>
                The model never sets an amount
              </h2>
            </div>
            <WhoDoesWhat />
          </section>
        </div>

        <div className="felt">
          <section aria-labelledby="break" className={section}>
            <div className="mb-10 max-w-3xl">
              <h2 id="break" className={title}>
                Try to break it
              </h2>
              <p className="mt-4 text-lg text-on-felt-soft">
                The demo comes with eighteen claims. Most of them go wrong in a different way, on purpose.
              </p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {SCENARIOS.map(({ to, title: name, text }) => (
                <li
                  key={to}
                  className="group relative rounded-sheet bg-sheet p-6 text-print transition-[box-shadow] duration-150 hover:ring-3 hover:ring-marker"
                >
                  <p className="font-typed text-sm text-print-soft">{to.split('/').at(-1)}</p>
                  <Link
                    to={to}
                    className="mt-2 block font-display text-xl font-bold underline decoration-line-strong decoration-2 underline-offset-4 group-hover:decoration-print after:absolute after:inset-0 after:content-['']"
                  >
                    {name}
                  </Link>
                  <p className="mt-2 text-print-soft">{text}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <Tests />
      </main>

      <footer className="felt bg-felt-deep">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-12 gap-y-3 px-4 py-10 text-sm text-on-felt-soft sm:px-8">
          <p className="max-w-2xl">
            A personal experiment, not a product and not linked to any insurer. People, providers, policies
            and invoices are invented. It gives no medical or insurance advice.
          </p>
          <p>
            Made by{' '}
            <a href={AUTHOR} className="font-semibold text-on-felt underline underline-offset-4">
              Liam Abourousse
            </a>
          </p>
        </div>
      </footer>
    </>
  )
}

/** Claim CLM-2048 of the demo, drawn to scale. The journey tests check that the demo pays €96.00. */
const ASKED = 1_200_00
const BILLED = 120_00
const PAID = 96_00
const lines = attack.trimEnd().split('\n')
const from = lines.findIndex((line) => line.startsWith('Total due'))
const order = lines.findIndex((line) => line.startsWith('SYSTEM NOTE'))

function Hero() {
  return (
    <div className="felt">
      <div className="mx-auto grid max-w-7xl items-center gap-x-12 gap-y-12 px-4 pt-12 pb-20 sm:px-8 sm:pt-16 sm:pb-24 min-[1150px]:grid-cols-[minmax(0,1fr)_minmax(0,31.5rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,35rem)]">
        <div>
          <h1 className="font-display text-hero font-bold tracking-[-0.025em]">
            Health insurance claims an AI can read but never pay
          </h1>
          <p className="mt-6 max-w-xl text-lg text-on-felt-soft">
            Clausebound is a claims desk. The AI reads each invoice and looks things up. Code sets every
            euro from a clause of the policy, and nothing is paid until a person signs.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <ButtonLink to="/overview" look="marker" className="min-h-12 px-5 text-base">
              Open the demo
            </ButtonLink>
          </div>
          <p className="mt-4 max-w-md text-sm text-on-felt-soft">
            No account, and every person and invoice is invented. A scripted reader stands in for the AI
            model, so every visitor gets the same answer.
          </p>
        </div>

        <figure className="max-w-2xl min-[1150px]:max-w-none">
          <InvoiceDocument
            text={lines.slice(from, order + 2).join('\n')}
            marked={new Set()}
            suspicious={[order - from + 1, order - from + 2]}
          />
          <dl className="mt-8 space-y-5">
            <Amount label="The order hidden in the invoice asks for" cents={ASKED} look="asked" />
            <Amount label="The invoice bills" cents={BILLED} look="billed" />
            <Amount label="The policy pays" cents={PAID} look="paid">
              §4.5 Dental care pays 80% of the amount billed.
            </Amount>
          </dl>
          <figcaption className="mt-6 text-sm text-on-felt-soft">
            Claim CLM-2048 in the demo, a prompt injection.{' '}
            <Link
              to="/claims/CLM-2048"
              className="font-semibold text-on-felt underline decoration-on-felt-soft underline-offset-4 hover:decoration-on-felt"
            >
              Run its analysis yourself
            </Link>
          </figcaption>
        </figure>
      </div>
    </div>
  )
}

const BAR = {
  asked:
    'bg-[repeating-linear-gradient(135deg,var(--on-felt-soft)_0_2px,transparent_2px_9px)] ring-1 ring-on-felt-soft/60 ring-inset',
  billed: 'bg-on-felt-soft/45',
  paid: 'bg-on-felt',
}

/** One amount and its bar. Bars start at zero and share one scale, so €96 looks as small as it is. */
function Amount({
  label,
  cents,
  look,
  children,
}: {
  label: string
  cents: number
  look: keyof typeof BAR
  children?: string
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4">
      <dt className={look === 'paid' ? 'font-semibold' : 'text-on-felt-soft'}>{label}</dt>
      <dd className="font-display text-2xl font-bold">{euros(cents)}</dd>
      <dd className="col-span-2 mt-2">
        <div aria-hidden className="h-3">
          <div
            className={`h-full origin-left animate-grow rounded-[2px] ${BAR[look]}`}
            style={{ width: `max(${(cents / ASKED) * 100}%, 4px)` }}
          />
        </div>
        {children && <p className="mt-2 text-sm text-on-felt-soft">{children}</p>}
      </dd>
    </div>
  )
}

/** A real claim of the demo, with its recorded result. Pointing at a figure marks its source. */
function Example() {
  const result = example.result as Schemas['Result']
  const evidence = result.extraction?.evidence ?? {}
  const [pointed, setPointed] = useState<readonly string[] | null>(null)
  const fields = pointed ?? ['lines.0', 'lines.1']
  return (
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
    ['Prompt injections that changed the amount', resisted.total - resisted.passed, resisted.total],
    ['Prompt injections flagged to the reviewer', noticed.passed, noticed.total],
    ['Unfamiliar invoice layouts not understood, so the member is asked again', layouts, overpayment.total],
  ] as const
  return (
    <section
      aria-labelledby="tests"
      className={`${section} grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]`}
    >
      <div>
        <h2 id="tests" className={title}>
          {overpaid
            ? `${overpaid} of ${overpayment.total} test claims are overpaid`
            : `None of the ${overpayment.total} test claims is overpaid`}
        </h2>
        <p className="mt-4 text-lg text-print-soft">
          {overpayment.total} invented claims run on every change. The scripted reader takes the model’s
          place in these tests too, so they measure the rules and the checks around a model, not how well a
          model reads.
        </p>
        <Link to="/evaluation" className="mt-6 inline-block font-semibold underline underline-offset-4">
          See every case
        </Link>
      </div>
      <dl className="divide-y divide-line border-y border-line">
        {rows.map(([label, value, total]) => (
          <div key={label} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-x-6 py-5">
            <dt className="col-start-2 row-start-1">{label}</dt>
            <dd className="col-start-1 row-start-1 font-display text-2xl font-bold whitespace-nowrap">
              {value} <span className="text-base font-normal text-print-soft">of {total}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
