import { ChevronDown, TriangleAlert, X } from 'lucide-react'
import type { Schemas } from '@/api/client'
import { duration } from '@/lib/format'

type Step = Schemas['Step']

const STAGE: Record<Step['stage'], string> = {
  read: 'Read the invoice',
  investigate: 'Gather the facts',
  assess: 'Apply the policy',
  explain: 'Write it down',
  route: 'Decide who looks at it',
}

const WHO: Record<Step['kind'], string> = {
  model: 'Reader',
  tool: 'Look-up',
  check: 'Code',
  rules: 'Policy rules',
}

/** What each part of the system did, in order. Only recorded facts, never a reconstructed reasoning. */
export function StepList({ steps }: { steps: Step[] }) {
  const stages = [...new Set(steps.map((s) => s.stage))]
  return (
    <ol className="space-y-6">
      {stages.map((stage) => (
        <li key={stage}>
          <h3 className="mb-1 font-medium">{STAGE[stage]}</h3>
          <ol className="divide-y divide-line border-y border-line">
            {steps
              .filter((s) => s.stage === stage)
              .map((step, i) => (
                <li key={i} className="animate-arrive">
                  <StepRow {...step} />
                </li>
              ))}
          </ol>
        </li>
      ))}
    </ol>
  )
}

function StepRow({ kind, name, status, summary, data, duration_ms, attempt, usage }: Step) {
  const who = kind === 'tool' && data?.requested_by === 'agent' ? 'Look-up, asked by the reader' : WHO[kind]
  return (
    <details className="group">
      <summary className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 py-2.5 text-sm hover:bg-well sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]">
        <span className={`max-sm:col-span-2 ${kind === 'model' ? 'font-medium' : 'text-print-soft'}`}>
          {who}
          {attempt > 1 && `, attempt ${attempt}`}
        </span>
        <span className="flex items-start gap-2">
          {status === 'warning' && (
            <TriangleAlert aria-label="Warning" role="img" className="mt-0.5 size-4 shrink-0 text-warn" />
          )}
          {status === 'error' && (
            <X aria-label="Failed" role="img" className="mt-0.5 size-4 shrink-0 text-stop" />
          )}
          {summary}
        </span>
        <ChevronDown
          aria-hidden
          className="mt-0.5 size-4 text-print-faint transition-transform duration-150 group-open:rotate-180"
        />
      </summary>
      <div className="pb-4 sm:pl-38">
        <p className="text-xs text-print-soft">
          {name}, {duration(duration_ms)}
          {usage && usage.input_tokens + usage.output_tokens > 0
            ? `, ${usage.input_tokens} tokens in and ${usage.output_tokens} out`
            : ''}
          {usage?.cost_usd ? `, $${usage.cost_usd}` : ''}
        </p>
        {data && Object.keys(data).length > 0 && (
          <pre
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable area has to be reachable by keyboard
            tabIndex={0}
            className="mt-2 max-h-80 overflow-auto rounded-control bg-well p-3 font-mono text-xs"
          >
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </div>
    </details>
  )
}
