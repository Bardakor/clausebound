import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Button } from './Button'

/** One way to wait, fail and retry for every page that reads data. */
export function Loaded<T>({
  query,
  what,
  children,
}: {
  query: UseQueryResult<T>
  what: string
  children: (data: T) => ReactNode
}) {
  if (query.data !== undefined) return children(query.data)
  if (query.error) return <Problem error={query.error} onRetry={() => void query.refetch()} />
  return <Loading what={what} />
}

function Loading({ what }: { what: string }) {
  return (
    <div role="status" className="py-16 text-print-soft">
      <p className="animate-arrive [animation-delay:300ms]">Loading {what}…</p>
      <p className="mt-1 animate-arrive text-sm [animation-delay:3s]">
        The first visit of the day can take a few seconds.
      </p>
    </div>
  )
}

export function Problem({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sheet bg-sheet p-4">
      <p className="text-stop">{error.message}</p>
      {onRetry && (
        <Button look="plain" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-sheet bg-sheet px-6 py-12 text-center text-print-soft">{children}</div>
}
