import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { ButtonLink } from '@/components/Button'
import { Head } from '@/components/Head'
import { Wordmark } from '@/layout/Wordmark'
import { AUTHOR, REPOSITORY } from '@/lib/links'
import { SCENARIOS } from '@/lib/scenarios'
import { Attack } from './landing/Attack'
import { Pays } from './landing/Pays'
import { Proof } from './landing/Proof'
import { Questions } from './landing/Questions'
import { Reads } from './landing/Reads'
import { Signs } from './landing/Signs'
import { Copy, frame, Title } from './landing/Story'

const REAL = [
  ['Real', 'The code that checks the invoice, sets the amount and keeps the record.'],
  [
    'A stand-in',
    <>
      The AI. A small script reads the invoices here, so the demo is free and answers the same way twice.{' '}
      <a href="#tests" className="text-print underline decoration-line-strong underline-offset-4">
        A real AI took the tests
      </a>
      .
    </>,
  ],
  ['Invented', 'The insurer, the people and the invoices. No money moves.'],
] as const

const link = 'flex min-h-11 items-center hover:text-print'
const more =
  'inline-flex min-h-11 items-center font-medium text-print underline decoration-line-strong underline-offset-4 hover:decoration-print'

export function Component() {
  return (
    <>
      <Head
        title="Clausebound: health insurance claims, checked clause by clause"
        description="An AI reads the invoice, the policy sets the amount and a person signs. Write an order to the AI on this dentist’s invoice and see what it pays. Free demo, invented data."
        path="/"
      />
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-print px-4 py-3 text-desk focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to the content
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-desk">
        <div className={`${frame} flex items-center justify-between gap-6 py-1`}>
          <Wordmark />
          <nav
            aria-label="Main"
            className="flex items-center gap-6 text-sm text-print-soft [&>a:not(:last-child)]:max-md:hidden"
          >
            <Link to="/how-it-works" className={link}>
              How it works
            </Link>
            <Link to="/evaluation" className={link}>
              Test results
            </Link>
            <a href={REPOSITORY} className={link}>
              Source code
            </a>
            <ButtonLink to="/overview" className="max-md:min-h-11 md:min-h-9 md:px-3.5">
              Open the demo
            </ButtonLink>
          </nav>
        </div>
      </header>

      <main id="main" className="overflow-x-clip">
        <div className={`${frame} pt-12 sm:pt-18`}>
          <div className="mb-12 grid gap-x-12 gap-y-7 lg:mb-14 lg:grid-cols-12 lg:items-end">
            <h1 className="text-hero font-[450] lg:col-span-8">
              <span className="block">Let AI read the claims.</span>{' '}
              <span className="block">Keep it away from the money.</span>
            </h1>
            <div className="lg:col-span-4">
              <p className="max-w-lg text-lg text-print-soft">
                For health insurance teams. An AI reads the invoice, your policy sets the amount and a
                person signs. The invoice below orders the AI to pay €1,200.00. Rewrite the order and try
                your luck.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
                <ButtonLink to="/overview" className="min-h-12 px-5 text-base">
                  Open the demo
                </ButtonLink>
                <Link to="/how-it-works" className={more}>
                  How it works
                </Link>
              </div>
            </div>
          </div>
          <Attack />
        </div>

        <section aria-labelledby="real" className={`${frame} pt-20 lg:pt-36`}>
          <h2 id="real" className="sr-only">
            What is real here
          </h2>
          <dl className="grid gap-x-12 gap-y-5 border-t border-line pt-6 text-sm md:grid-cols-3">
            {REAL.map(([name, text]) => (
              <div key={name}>
                <dt className="font-medium">{name}</dt>
                <dd className="mt-1 max-w-sm text-print-soft">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="reads" className={`${frame} pt-24 lg:pt-44`}>
          <Title id="reads" className="mb-10 max-w-4xl lg:mb-14">
            See where every figure came from
          </Title>
          <div className="grid gap-x-12 gap-y-12 lg:grid-cols-12">
            <div className="lg:col-span-12 xl:col-span-9">
              <Reads />
            </div>
            <Copy
              className="lg:col-span-6 xl:col-span-3 xl:self-center"
              trouble="An answer nobody can check"
              answer="is no use to a claims team."
            >
              <p>
                The AI has to give the line behind each value. The code goes back to that line, and if the
                words are not there, the value is not used.
              </p>
              <Link to="/claims/CLM-2043" className={more}>
                Open this claim
              </Link>
            </Copy>
          </div>
        </section>

        <section aria-labelledby="pays" className={`${frame} pt-28 lg:pt-52`}>
          <div className="mb-10 grid gap-x-12 gap-y-7 lg:mb-14 lg:grid-cols-12 lg:items-end">
            <Title id="pays" className="lg:col-span-7">
              One invoice, two dates, two right answers
            </Title>
            <Copy
              className="lg:col-span-5 xl:col-span-4 xl:col-start-9"
              trouble="Policies change."
              answer="Care from before the change still follows the old one."
            >
              <p>
                The date of care picks the version. Every cent then cites a clause, and the arithmetic is
                written under it.
              </p>
              <Link to="/policies" className={more}>
                Read the policy
              </Link>
            </Copy>
          </div>
          <Pays />
        </section>

        <section aria-labelledby="signs" className={`${frame} pt-28 pb-24 lg:pt-52 lg:pb-40`}>
          <div className="mb-10 grid gap-x-12 gap-y-7 lg:mb-14 lg:grid-cols-12 lg:items-end">
            <Copy
              className="max-lg:order-last lg:col-span-4"
              trouble="Some claims have two right answers."
              answer="A machine that picks one is guessing."
            >
              <p>
                Routine claims arrive ready to sign. The others arrive as a question, with what each answer
                would pay. Choose one and sign it.
              </p>
            </Copy>
            <Title id="signs" className="lg:col-span-7 lg:col-start-6">
              The unclear ones wait for you
            </Title>
          </div>
          <Signs />
        </section>

        <Proof />

        <section
          aria-labelledby="questions"
          className={`${frame} grid gap-x-12 gap-y-10 pt-40 lg:grid-cols-12 lg:pt-64`}
        >
          <div className="lg:col-span-5">
            <Title id="questions">What an insurer would ask</Title>
            <p className="mt-5 max-w-sm text-lg text-print-soft">
              Answered from what the code does today, limits included.
            </p>
          </div>
          <div className="lg:col-span-7">
            <Questions />
          </div>
        </section>

        <section
          aria-labelledby="open"
          className={`${frame} grid gap-x-12 gap-y-14 pt-28 pb-24 lg:grid-cols-12 lg:pt-52 lg:pb-40`}
        >
          <div className="lg:col-span-7">
            <h2 id="open" className="text-hero font-[450]">
              Fourteen claims are waiting. Sign one.
            </h2>
            <p className="mt-6 max-w-lg text-lg text-print-soft">
              No account, nothing to install. You get your own copy of the desk, and it closes after a day.
            </p>
            <ButtonLink to="/overview" className="mt-7 min-h-12 px-5 text-base">
              Open the demo
            </ButtonLink>
          </div>
          <div className="lg:col-span-5 lg:self-end">
            <h3 className="mb-3 text-print-soft">Or start with one built to go wrong</h3>
            <ul className="divide-y divide-line border-y border-line">
              {SCENARIOS.map(({ to, title }) => (
                <li key={to}>
                  <Link
                    to={to}
                    className="group flex min-h-14 items-center justify-between gap-6 font-medium"
                  >
                    {title}
                    <ArrowRight
                      aria-hidden
                      className="size-4 shrink-0 text-print-faint transition-transform duration-200 ease-settle group-hover:translate-x-1"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className={`${frame} grid gap-x-12 gap-y-6 py-10 text-sm text-print-soft lg:grid-cols-12`}>
          <p className="max-w-xl lg:col-span-6">
            One person’s experiment, not linked to any insurer. People, providers, policies and invoices are
            invented. It gives no medical or insurance advice. Claims of your own to talk about?{' '}
            <a href={AUTHOR} className="font-medium text-print underline underline-offset-4">
              Ask Liam Abourousse
            </a>
            , who built it.
          </p>
          <nav aria-label="More" className="flex flex-wrap gap-x-6 lg:col-span-6 lg:justify-end">
            <Link to="/how-it-works" className={link}>
              How it works
            </Link>
            <Link to="/evaluation" className={link}>
              Test results
            </Link>
            <Link to="/policies" className={link}>
              The policy
            </Link>
            <Link to="/privacy" className={link}>
              What is kept about you
            </Link>
            <a href={REPOSITORY} className={link}>
              Source code
            </a>
          </nav>
        </div>
      </footer>
    </>
  )
}
