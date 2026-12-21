import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import type { Schemas } from '@/api/client'
import { policies } from '@/api/queries'
import { Page } from '@/components/Page'
import { Loaded } from '@/components/States'
import { count, day, euros } from '@/lib/format'

type Policy = Schemas['Policy']
const id = (policy: Policy) => `${policy.code}@${policy.version}`

export function Component() {
  const query = useQuery(policies)
  return (
    <Page
      title="Policies"
      lead="Each clause is written twice: as text for people, and as values for the rules. The date of care decides which version applies, so an old claim keeps its old terms."
    >
      <Loaded query={query} what="the policies">
        {(all) => <Policies all={all} />}
      </Loaded>
    </Page>
  )
}

function Policies({ all }: { all: Policy[] }) {
  const navigate = useNavigate()
  const asked = useParams().policy
  const policy = all.find((p) => id(p) === asked) ?? all.find((p) => !p.effective_to)
  const target = useLocation().hash.slice(1)

  // The clause in the address exists only once the policies are loaded, so scroll to it here.
  useEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'center' })
  }, [target])

  if (!policy) return null
  const previous = all.find(
    (p) => p.code === policy.code && p.effective_to && p.effective_to < policy.effective_from,
  )
  return (
    <>
      <fieldset className="flex flex-wrap gap-1">
        <legend className="sr-only">Policy version</legend>
        {all.map((p) => (
          <button
            key={id(p)}
            type="button"
            aria-pressed={p === policy}
            onClick={() => void navigate(`/policies/${id(p)}`, { preventScrollReset: true })}
            className="min-h-11 rounded-control px-3 text-sm text-print-soft hover:bg-well aria-pressed:bg-print aria-pressed:font-semibold aria-pressed:text-desk"
          >
            {p.name.replace('Meridian ', '')} {p.version}
          </button>
        ))}
      </fieldset>
      <p className="mt-4 text-sm text-print-soft">
        {policy.name} {policy.version}, for care from {day(policy.effective_from)}
        {policy.effective_to ? ` to ${day(policy.effective_to)}` : ''}. An invented insurer and an invented
        contract.
      </p>
      <ol className="mt-6 divide-y divide-line border-y border-line">
        {policy.clauses.map((clause) => {
          const before = previous?.clauses.find((c) => c.ref === clause.ref)
          const changed = previous && before?.text !== clause.text
          return (
            <li
              key={clause.ref}
              id={clause.ref}
              className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[3rem_minmax(0,1fr)_16rem]"
            >
              <span className="font-display text-lg leading-6 font-bold">§{clause.ref}</span>
              <div className="max-w-prose">
                <h2 className="font-semibold">
                  <span className={clause.ref === target ? 'marked' : ''}>{clause.title}</span>
                </h2>
                <p className="mt-1">{clause.text}</p>
                {changed && (
                  <p className="mt-2 text-sm text-print-soft">
                    {before
                      ? `Changed. Version ${previous.version} said: ${before.text}`
                      : `New in ${policy.version}.`}
                  </p>
                )}
              </div>
              <Values policy={policy} clause={clause.ref} />
            </li>
          )
        })}
      </ol>
    </>
  )
}

/** The values the rules engine really uses, next to the sentence they come from. */
function Values({ policy, clause }: { policy: Policy; clause: string }) {
  const benefit = policy.benefits.find((b) => b.clause === clause)
  const values = benefit
    ? [
        `${benefit.rate_percent}% of the amount billed`,
        benefit.unit_cap_cents && `${euros(benefit.unit_cap_cents)} at most per unit`,
        benefit.annual_cap_cents && `${euros(benefit.annual_cap_cents)} at most per year`,
        benefit.waiting_period_days && `after ${count(benefit.waiting_period_days, 'day')} of cover`,
        benefit.prescription_required && 'prescription required',
      ].filter(Boolean)
    : clause === '2.2'
      ? [`${count(policy.submission_deadline_days, 'day')} after care`]
      : clause === '6.1'
        ? [`above ${euros(policy.review_threshold_cents)}`]
        : []
  if (!values.length) return null
  return (
    <ul aria-label="Values used by the rules" className="text-sm text-print-soft md:text-right">
      {values.map((value) => (
        <li key={String(value)}>{value}</li>
      ))}
    </ul>
  )
}
