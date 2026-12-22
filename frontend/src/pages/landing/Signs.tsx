import { useEffect, useRef, useState } from 'react'
import type { Schemas } from '@/api/client'
import { Button } from '@/components/Button'
import { ClaimRows } from '@/components/ClaimRows'
import { InvoiceDocument } from '@/components/InvoiceDocument'
import { Plane, Scene } from '@/components/Scene'
import { Signature } from '@/components/Signature'
import { euros } from '@/lib/format'
import { CATEGORY } from '@/lib/labels'
import { QUEUE, TWO_BENEFITS } from './shown'

const { invoice_text: invoice, result, policy } = TWO_BENEFITS
const READINGS = result.assessment?.readings ?? []
const TREATMENT = result.invoice?.lines[0]
const UNCLEAR = new Set([result.extraction?.evidence?.['lines.0']?.line ?? 0])
const CLAIM = 'CLM-2047'
const MEMBER = QUEUE.find((claim) => claim.reference === CLAIM)?.member_name

/** The claim a machine cannot settle: two benefits fit. A person picks one and signs. */
export function Signs() {
  const [chosen, setChosen] = useState<Schemas['Reading'] | null>(null)
  // Null until the visitor has signed once. After that, each change takes the focus to the new title.
  const [signed, setSigned] = useState<boolean | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (signed !== null) title.current?.focus()
  }, [signed])
  const pays = chosen?.payable_cents ?? 0
  const queue = QUEUE.map((claim) =>
    signed && claim.reference === CLAIM
      ? { ...claim, status: 'paid' as const, decided_cents: pays, review_reasons: [] }
      : claim,
  )
  return (
    <Scene>
      <Plane
        depth="back"
        className="mask-b-from-60% p-5 max-lg:h-96 sm:p-7 lg:col-[1/13] lg:mt-20 lg:h-165"
      >
        <p className="mb-4 text-lg font-medium">Claims</p>
        <ClaimRows claims={queue} />
      </Plane>

      <Plane depth="middle" className="max-lg:hidden lg:col-[2/7] lg:mt-52">
        <InvoiceDocument text={invoice} marked={UNCLEAR} suspicious={[]} />
      </Plane>

      <Plane depth="front" className="p-5 max-lg:-mt-65 max-lg:ml-5 sm:p-7 sm:max-lg:ml-16 lg:col-[6/11]">
        {signed && chosen ? (
          <div className="animate-arrive">
            <div className="flex items-start justify-between gap-4">
              <h3
                ref={title}
                tabIndex={-1}
                className="scroll-mt-24 text-2xl font-medium whitespace-nowrap text-ink outline-none"
              >
                Paid {euros(pays)}
              </h3>
              <Signature />
            </div>
            <p className="mt-1.5 text-print-soft">You signed this. {MEMBER} gets a letter that says why.</p>
            <div className="mt-6 border-y border-line py-3.5">
              <Benefit reading={chosen} />
            </div>
            <Button
              look="plain"
              className="mt-6"
              onClick={() => {
                setSigned(false)
                setChosen(null)
              }}
            >
              Start again
            </Button>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setSigned(true)
            }}
          >
            <h3 ref={title} tabIndex={-1} className="scroll-mt-24 text-xl font-medium outline-none">
              What is “{TREATMENT?.description}”?
            </h3>
            <p className="mt-2 text-sm text-print-soft">
              {MEMBER} paid {euros(TREATMENT?.amount_cents ?? 0)}. Two benefits fit, and the policy does not
              say which.
            </p>
            <fieldset className="mt-6 divide-y divide-line border-y border-line">
              <legend className="sr-only">Benefit</legend>
              {READINGS.map((reading) => (
                <label
                  key={reading.category}
                  className="-mx-2 flex cursor-pointer items-start gap-3 rounded-control px-2 py-3.5 hover:bg-well"
                >
                  <input
                    type="radio"
                    name="benefit"
                    checked={chosen === reading}
                    onChange={() => setChosen(reading)}
                    className="mt-1 size-4 accent-ink"
                  />
                  <Benefit reading={reading} />
                </label>
              ))}
            </fieldset>
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button type="submit" look="ink" disabled={!chosen}>
                {chosen ? `Sign ${euros(pays)}` : 'Choose, then sign'}
              </Button>
              {!chosen && <p className="text-sm text-print-soft">Nothing is proposed until you choose.</p>}
            </div>
          </form>
        )}
      </Plane>

      {signed && chosen && (
        <Plane
          depth="float"
          className="max-lg:-mt-3 max-lg:mr-5 sm:max-lg:mr-16 lg:col-[9/13] lg:mt-60 lg:mr-6"
        >
          <article className="animate-arrive p-6 text-sm">
            <p className="text-print-soft">{policy.name}</p>
            <p className="mt-5">Dear {MEMBER},</p>
            <p className="mt-2 text-lg font-medium">We are paying you {euros(pays)}.</p>
            <p className="mt-3 text-print-soft">
              Your policy, §{chosen.clause}: {policy.clauses.find(({ ref }) => ref === chosen.clause)?.text}
            </p>
            <p className="mt-4">A person signed this decision.</p>
          </article>
        </Plane>
      )}
    </Scene>
  )
}

const Benefit = ({ reading }: { reading: Schemas['Reading'] }) => (
  <span className="block flex-1">
    <span className="flex justify-between gap-4 font-medium">
      <span>{CATEGORY[reading.category]}</span>
      <span className="tabular-nums">Pays {euros(reading.payable_cents)}</span>
    </span>
    <span className="block text-sm text-print-soft">
      §{reading.clause}. {reading.calculation}.
    </span>
  </span>
)
