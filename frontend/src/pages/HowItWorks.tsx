import { Page } from '@/components/Page'
import { WhoDoesWhat } from '@/components/WhoDoesWhat'
import { REPOSITORY } from '@/lib/links'

const FAILURES = [
  [
    'The model does not answer',
    'Three attempts with a growing pause. Then nothing is decided: the claim stays open, and the analysis can be started again.',
  ],
  [
    'Its answer has the wrong shape',
    'The call is repeated. After three, nothing counts as read and a person is asked to read the invoice.',
  ],
  ['It keeps asking for tools', 'Eight model calls and six look-ups per claim. Then it has to stop.'],
  [
    'It invents a value',
    'Each value must appear in the passage it quotes. Otherwise the rules never see it.',
  ],
  [
    'It leaves something out',
    'An amount, a quantity or a second total that no value explains is shown to a person, who compares before anything is paid.',
  ],
  [
    'The invoice contains orders',
    'They are text. The model has no tool that pays, and the rules do not read it.',
  ],
  [
    'The page is closed halfway',
    'Finished steps are kept, the analysis is marked as interrupted, the claim is free again.',
  ],
  ['The same request arrives twice', 'Same key, same analysis. The second request replays the first one.'],
  [
    'Two claims use the same yearly limit',
    'The amount is worked out again at signing. If it changed, the signature is refused.',
  ],
]

const LIMITS = [
  'A script reads the invoices in this demo. A real AI took the same tests, but 41 invented invoices are few. Real ones need a test of their own.',
  'It does not detect fraud. Care that never took place looks real when the amounts add up, and nobody reads the prescription.',
  'It reads text. Scans, photos and PDFs would need a document step before this one.',
  'There are no accounts and no roles, so “a person” is whoever opened the page.',
  'An analysis runs inside one web request. At scale it belongs in a queue with durable workers.',
  'The policies are short and invented. A real contract has hundreds of clauses, and exceptions to them.',
]

/** The diagram in words, for a screen too narrow to draw it. */
const PARTS = [
  ['Browser', 'Sends the claim and, at the end, the signature.'],
  ['API', 'Keeps claims and steps in a database. A recorded step cannot be edited.'],
  ['Analysis', 'Asks the model, looks things up and checks every answer.'],
  ['Model', 'Reads the invoice. A small script in this demo, or a real one.'],
  ['Rules engine', 'Takes the checked facts and the policy, and works out the amount. No AI.'],
] as const

export function Component() {
  return (
    <Page
      title="How it works"
      path="/how-it-works"
      lead="A language model is good at reading and bad at being accountable. So it reads, code decides what the policy allows, and a person signs."
    >
      <WhoDoesWhat />

      <section className="mt-16">
        <h2 className="text-xl font-medium">The parts</h2>
        <p className="mt-2 max-w-2xl text-print-soft">
          The model sits at the edge. It receives one document and a few facts, and its answers pass a check
          before anything else uses them.
        </p>
        <Diagram />
        <ol className="mt-6 divide-y divide-line border-y border-line lg:hidden">
          {PARTS.map(([name, text]) => (
            <li key={name} className="py-3">
              <strong>{name}.</strong> <span className="text-print-soft">{text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-16">
        <h2 className="text-xl font-medium">When something goes wrong</h2>
        <dl className="mt-4 divide-y divide-line border-y border-line">
          {FAILURES.map(([problem, answer]) => (
            <div key={problem} className="grid gap-x-8 gap-y-1 py-4 md:grid-cols-[20rem_minmax(0,1fr)]">
              <dt className="font-medium">{problem}</dt>
              <dd className="max-w-prose text-print-soft">{answer}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-16 max-w-3xl">
        <h2 className="text-xl font-medium">What it does not do</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 marker:text-print-faint">
          {LIMITS.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
      </section>

      <section className="mt-16 max-w-3xl">
        <h2 className="text-xl font-medium">Read more</h2>
        <ul className="mt-3 space-y-2">
          {[
            [REPOSITORY, 'Source code, with the reasons behind each choice'],
            [`${REPOSITORY}/blob/main/ARCHITECTURE.md`, 'Architecture'],
            [`${REPOSITORY}/blob/main/SECURITY.md`, 'Security'],
            ['/api/openapi.json', 'The API, as an OpenAPI file'],
          ].map(([href, label]) => (
            <li key={href}>
              <a
                href={href}
                className="underline decoration-line-strong underline-offset-4 hover:decoration-print"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </Page>
  )
}

type BoxProps = { x: number; y: number; w: number; title: string; text: string; strong?: boolean }

function Box({ x, y, w, title, text, strong }: BoxProps) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={64}
        rx={8}
        className={strong ? 'fill-print' : 'fill-sheet stroke-line-strong'}
      />
      <text
        x={x + 14}
        y={y + 27}
        className={`${strong ? 'fill-desk' : 'fill-print'} text-[15px] font-medium`}
      >
        {title}
      </text>
      <text
        x={x + 14}
        y={y + 47}
        className={`${strong ? 'fill-line-strong' : 'fill-print-soft'} text-[13px]`}
      >
        {text}
      </text>
    </g>
  )
}

function Diagram() {
  const arrow = 'fill-none stroke-print [marker-end:url(#tip)]'
  return (
    <svg
      viewBox="0 0 960 340"
      className="mt-6 w-full max-lg:hidden"
      role="img"
      aria-labelledby="parts-title"
    >
      <title id="parts-title">
        The browser talks to the API. The API stores claims in Postgres and starts an analysis. The analysis
        calls the model and the tools, checks their answers, and gives verified facts to the rules engine,
        which reads the versioned policies. A person signs through the API.
      </title>
      <defs>
        <marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0 0 8 4 0 8z" className="fill-print" />
        </marker>
      </defs>
      <Box x={1} y={138} w={170} title="Browser" text="React" />
      <Box x={241} y={138} w={190} title="API" text="FastAPI, one service" />
      <Box x={241} y={274} w={190} title="Postgres" text="Steps cannot be edited" />
      <Box x={501} y={138} w={210} title="Analysis" text="Calls, limits and checks" />
      <Box x={501} y={2} w={210} title="Model" text="Scripted, or a real one" />
      <Box x={501} y={274} w={210} title="Tools" text="Read only" />
      <Box x={781} y={138} w={178} title="Rules engine" text="Pure function, no AI" strong />
      <Box x={781} y={2} w={178} title="Policies" text="Versioned data" />
      <path d="M171 162H239" className={arrow} />
      <path d="M241 180H173" className={arrow} />
      <path d="M431 170H499" className={arrow} />
      <path d="M336 202V272" className={arrow} />
      <path d="M590 138V68" className={arrow} />
      <path d="M622 66V136" className={arrow} />
      <path d="M590 202V272" className={arrow} />
      <path d="M622 274V204" className={arrow} />
      <path d="M711 170H779" className={arrow} />
      <path d="M870 66V136" className={arrow} />
      <text x={632} y={106} className="fill-print-soft text-[13px]">
        checked
      </text>
      <text x={716} y={160} className="fill-print-soft text-[13px]">
        facts
      </text>
      <text x={176} y={154} className="fill-ink text-[13px] font-medium">
        signs
      </text>
    </svg>
  )
}
