import { Page } from '@/components/Page'
import { AUTHOR, REPOSITORY } from '@/lib/links'

const KEPT = [
  ['What you type on the first page', 'It is read once to give you an answer, and it is not stored.'],
  [
    'What you do in the demo',
    'The claims you add and the decisions you sign go into a desk that only your browser can open. It closes after 24 hours and is erased when a later visitor opens the demo.',
  ],
  [
    'One cookie',
    'It is called clausebound_workspace and tells the server which desk is yours. It lasts 24 hours. Without it the demo cannot work, so there is no banner to accept.',
  ],
  [
    'Your address on the internet',
    'It is turned into a code that cannot be turned back, to limit how many requests one visitor can send. The code is erased by the first visit after two days. Like any host, Vercel may also keep the address in its own technical logs.',
  ],
  ['Where it is', 'Vercel runs the site and Neon the database, both in the United States.'],
] as const

export function Component() {
  return (
    <Page
      title="What is kept about you"
      path="/privacy"
      lead="No account, no analytics, no advertising and no tracker. Please use invented invoices only."
    >
      <dl className="max-w-4xl divide-y divide-line border-y border-line">
        {KEPT.map(([what, how]) => (
          <div key={what} className="grid gap-x-8 gap-y-1 py-4 md:grid-cols-[18rem_minmax(0,1fr)]">
            <dt className="font-medium">{what}</dt>
            <dd className="max-w-prose text-print-soft">{how}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 max-w-prose">
        “Reset the demo”, at the bottom of every page of the demo, gives you a new desk at once. For a
        question, write to{' '}
        <a href={AUTHOR} className="underline underline-offset-4">
          Liam Abourousse
        </a>
        , who built it. The{' '}
        <a href={REPOSITORY} className="underline underline-offset-4">
          source code
        </a>{' '}
        shows all of this at work.
      </p>
    </Page>
  )
}
