import { useState } from 'react'
import type { Schemas } from '@/api/client'
import { Choice, Choices } from '@/components/Choice'
import { Plane, Scene } from '@/components/Scene'
import { day, euros } from '@/lib/format'
import { why } from '@/lib/policy'
import { JULY, JUNE } from './shown'

const VERSIONS = [
  { ...JUNE, label: 'Care on 18 June' },
  { ...JULY, label: 'Care on 18 July' },
] as const

/** One invoice, two dates of care. The version of the policy that applies comes to the front. */
export function Pays() {
  const [applies, setApplies] = useState<(typeof VERSIONS)[number]>(VERSIONS[0])
  const { assessment, invoice } = applies.result
  const line = assessment?.lines[0]
  if (!assessment || !line) return null
  return (
    <Scene>
      {VERSIONS.map((version) => (
        <Plane
          key={version.label}
          depth={version === applies ? 'middle' : 'back'}
          className={`max-lg:col-start-1 max-lg:row-start-1 lg:col-[4/13] lg:mr-14 ${
            version === applies ? 'mt-14' : 'translate-x-6 max-lg:-ml-6 lg:translate-x-14'
          }`}
        >
          <PolicyPage policy={version.policy} clause={line.clause} />
        </Plane>
      ))}
      <Plane
        depth="front"
        className="p-5 max-lg:row-start-2 max-lg:-mt-24 max-lg:mr-5 sm:p-7 sm:max-lg:mr-16 lg:col-[1/7] lg:mt-36 lg:mr-6"
      >
        <Choices legend="Date of care">
          {VERSIONS.map((version) => (
            <Choice key={version.label} chosen={version === applies} onChoose={() => setApplies(version)}>
              {version.label}
            </Choice>
          ))}
        </Choices>
        <div role="status">
          <div key={applies.label} className="mt-7 animate-arrive">
            <p className="text-2xl font-medium">Pay {euros(assessment.payable_cents)}</p>
            <p className="mt-1.5 text-print-soft">of {euros(assessment.billed_cents)} billed</p>
            <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
              <div className="py-3">
                <dt className="flex justify-between gap-4 font-medium">
                  <span>
                    {invoice?.lines[line.index]?.description}, {invoice?.lines[line.index]?.quantity} times
                  </span>
                  <span className="tabular-nums">{euros(line.payable_cents)}</span>
                </dt>
                <dd className="mt-1 text-print-soft">{line.calculation}.</dd>
              </div>
              {why(line, applies.policy).map((reason) => (
                <div key={reason} className="py-3">
                  <dt className="sr-only">Reason</dt>
                  <dd>{reason}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Plane>
    </Scene>
  )
}

/** The clauses about care, as the policy prints them, with what the amount depends on marked. */
function PolicyPage({ policy, clause }: { policy: Schemas['Policy']; clause: string }) {
  return (
    <div className="p-5 sm:p-7 lg:pl-[calc(100%/3+1.75rem)]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h3 className="text-lg font-medium">
          {policy.name} {policy.version}
        </h3>
        <p className="text-sm text-print-soft">
          For care from {day(policy.effective_from)}
          {policy.effective_to && ` to ${day(policy.effective_to)}`}
        </p>
      </div>
      <ol className="mt-5 divide-y divide-line border-t border-line text-sm max-lg:[&>li:nth-child(n+4)]:hidden">
        {policy.clauses
          .filter(({ ref }) => ref.startsWith('4.'))
          .map(({ ref, title, text }) => (
            <li key={ref} className="grid grid-cols-[2.25rem_minmax(0,1fr)] py-3.5">
              <span className="text-print-soft">§{ref}</span>
              <p className={ref === clause ? '' : 'text-print-soft'}>
                <strong className="font-medium text-print">{title}.</strong>{' '}
                {ref === clause ? <Limit text={text} /> : text}
              </p>
            </li>
          ))}
      </ol>
    </div>
  )
}

const YEARLY = /(€\d+ per calendar year)/

const Limit = ({ text }: { text: string }) =>
  text.split(YEARLY).map((part) =>
    YEARLY.test(part) ? (
      <mark key={part} className="marked text-print">
        {part}
      </mark>
    ) : (
      part
    ),
  )
