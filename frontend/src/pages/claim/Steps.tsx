import { useState } from 'react'
import type { Schemas } from '@/api/client'
import { ButtonLink } from '@/components/Button'
import { StepList } from '@/components/StepList'
import { count, duration, time } from '@/lib/format'
import { reader } from '@/lib/labels'
import { useClaim } from './Claim'

export function Component() {
  const { claim, analysis } = useClaim()
  const [chosen, setChosen] = useState<string | null>(null)
  if (analysis.phase === 'running') return <Steps steps={analysis.steps} />

  const run = claim.runs.find((r) => r.id === chosen) ?? claim.runs.at(-1)
  if (!run) {
    return (
      <div className="max-w-md">
        <p className="text-print-soft">
          This claim has not been analysed, so there is nothing to show yet.
        </p>
        <ButtonLink to=".." relative="path" className="mt-4">
          Go to the claim
        </ButtonLink>
      </div>
    )
  }
  return (
    <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <Steps key={run.id} steps={run.steps} />
      <aside className="space-y-4 max-lg:order-first lg:sticky lg:top-20">
        {claim.runs.length > 1 && (
          <label className="block text-sm font-medium">
            Analysis
            <select
              value={run.id}
              onChange={(e) => setChosen(e.target.value)}
              className="field mt-1 h-11 font-normal"
            >
              {claim.runs.toReversed().map((r) => (
                <option key={r.id} value={r.id}>
                  {r.number}, {time(r.started_at)}
                </option>
              ))}
            </select>
          </label>
        )}
        <Facts run={run} policy={claim.policy} />
        {run.provider.startsWith('scripted') && (
          <p className="text-sm text-print-soft">
            No AI was called. A small script did every step marked Reader, in its place.
          </p>
        )}
      </aside>
    </div>
  )
}

function Steps({ steps }: { steps: Schemas['Step'][] }) {
  return (
    <section>
      <h2 className="sr-only">Steps of the analysis</h2>
      <StepList steps={steps} />
    </section>
  )
}

function Facts({ run, policy }: { run: Schemas['RunDetail']; policy: Schemas['Policy'] | null }) {
  const { steps, result, provider, status, started_at } = run
  const cost = result?.usage.cost_usd
  const facts = [
    ['State', status[0]?.toUpperCase() + status.slice(1)],
    ['Started', time(started_at)],
    ['Read by', reader(provider)],
    ['Policy', policy ? `${policy.name.replace('Meridian ', '')} ${policy.version}` : 'None'],
    ['Time in steps', duration(steps.reduce((sum, s) => sum + s.duration_ms, 0))],
    ['Reader', count(result?.model_calls ?? 0, 'call')],
    ['Look-ups', String(result?.tool_calls ?? 0)],
    ['Cost of the AI', cost ? `$${cost}` : 'None'],
  ]
  return (
    <dl className="divide-y divide-line border-y border-line text-sm">
      {facts.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 py-2">
          <dt className="text-print-soft">{name}</dt>
          <dd className="text-right">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
