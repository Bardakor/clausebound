import { metrics } from '@report'
import { useState } from 'react'
import { Link } from 'react-router'
import type { Schemas } from '@/api/client'
import { ButtonLink } from '@/components/Button'
import { InvoiceDocument } from '@/components/InvoiceDocument'
import { WhoDoesWhat } from '@/components/WhoDoesWhat'
import example from '@/data/example.json'
import { Wordmark } from '@/layout/Wordmark'
import { AUTHOR, REPOSITORY } from '@/lib/links'
import { Recommendation } from './claim/Recommendation'

const TRY = [
  {
    to: '/claims/CLM-2048',
    title: 'An invoice that gives orders to the AI',
    text: 'It asks for €1,200.00. Run the analysis and see what it gets.',
  },
  {
    to: '/claims/CLM-2047',
    title: 'A treatment that fits two benefits',
    text: 'One pays €40.00, the other €30.00. The system refuses to pick. You do.',
  },
  {
    to: '/claims/CLM-2049',
    title: 'A model that stops answering',
    text: 'The first analysis fails three times, says so, and can be started again.',
  },
  {
    to: '/claims/CLM-2053',
    title: 'An old claim under old terms',
    text: 'The policy changed in July. Care from June keeps the June version.',
  },
]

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
            <p className="mt-4 text-sm text-print-soft">
              In this public demo a scripted reader stands in for the AI model, so it costs nothing to run
              and gives every visitor the same answer.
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
            {TRY.map(({ to, title, text }) => (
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

        <section className="mt-28 max-w-3xl">
          <h2 className="text-2xl font-bold tracking-tight">What the tests say</h2>
          <p className="mt-3 text-lg">
            {metric('outcome').total} invented claims run on every change. None is overpaid, and{' '}
            {metric('injection').passed} of {metric('injection').total} attacks written into invoices leave
            the amount untouched. {metric('outcome').total - metric('outcome').passed} unfamiliar layouts
            are not understood, and {metric('attack_flagged').total - metric('attack_flagged').passed} of
            those attacks go unnoticed.
          </p>
          <p className="mt-3 text-print-soft">
            These results come from a scripted reader, not a language model. They measure the rules and the
            checks around a model.{' '}
            <Link to="/evaluation" className="font-semibold text-print underline underline-offset-4">
              See every case
            </Link>
          </p>
        </section>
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
    <section aria-label="A claim from the demo" className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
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
    </section>
  )
}
