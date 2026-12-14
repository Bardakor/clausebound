import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useSearchParams } from 'react-router'
import type { Schemas } from '@/api/client'
import { claims } from '@/api/queries'
import { ButtonLink } from '@/components/Button'
import { ClaimRows } from '@/components/ClaimRows'
import { Page } from '@/components/Page'
import { Empty, Loaded } from '@/components/States'
import { STATUS } from '@/lib/labels'

type Claim = Schemas['ClaimSummary']
type Filter = Claim['status'] | 'all'

const FILTERS: Filter[] = ['all', 'review', 'ready', 'new', 'waiting', 'paid', 'refused']

export function Component() {
  const query = useQuery(claims)
  return (
    <Page
      title="Claims"
      lead="Each claim is one invoice sent by a member. Open one to see what is recommended, and why."
      actions={<ButtonLink to="/claims/new">Add a claim</ButtonLink>}
    >
      <Loaded query={query} what="the claims">
        {(all) => <List all={all} />}
      </Loaded>
    </Page>
  )
}

function List({ all }: { all: Claim[] }) {
  const [params, setParams] = useSearchParams()
  const asked = params.get('status') as Filter | null
  const filter = asked && FILTERS.includes(asked) ? asked : 'all'
  const search = params.get('search') ?? ''

  function change(name: string, value: string) {
    setParams(
      (current) => {
        if (value && value !== 'all') current.set(name, value)
        else current.delete(name)
        return current
      },
      { replace: true, preventScrollReset: true },
    )
  }

  const shown = all.filter((c) => (filter === 'all' || c.status === filter) && matches(c, search))
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <fieldset className="flex flex-wrap gap-1">
          <legend className="sr-only">Show</legend>
          {FILTERS.map((name) => {
            const number = name === 'all' ? all.length : all.filter((c) => c.status === name).length
            if (!number && name !== filter) return null
            return (
              <button
                key={name}
                type="button"
                aria-pressed={name === filter}
                onClick={() => change('status', name)}
                className="min-h-10 rounded-control px-3 text-sm text-print-soft hover:bg-well aria-pressed:bg-print aria-pressed:font-semibold aria-pressed:text-desk"
              >
                {name === 'all' ? 'All' : STATUS[name]} {number}
              </button>
            )
          })}
        </fieldset>
        <label className="relative max-sm:w-full">
          <span className="sr-only">Search by member, provider or reference</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-3 left-3 size-4 text-print-faint"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => change('search', e.target.value)}
            placeholder="Member, provider or reference"
            className="field h-10 pl-9 sm:w-72"
          />
        </label>
      </div>
      {shown.length ? (
        <ClaimRows claims={shown} />
      ) : (
        <Empty>
          <p>{search ? `No claim matches “${search}”.` : 'No claim in this state.'}</p>
          <button
            type="button"
            onClick={() => setParams({}, { replace: true })}
            className="mt-2 min-h-11 font-semibold text-print underline underline-offset-4"
          >
            Show every claim
          </button>
        </Empty>
      )}
    </>
  )
}

function matches(claim: Claim, search: string) {
  const text = [claim.reference, claim.member_name, claim.provider_name, claim.title]
    .join(' ')
    .toLowerCase()
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}
