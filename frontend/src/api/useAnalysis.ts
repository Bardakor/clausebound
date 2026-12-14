import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ApiError, reach, type Schemas, toApiError } from './client'
import { readLines } from './lines'
import { claims, overview } from './queries'

const STEP_PACE_MS = 130

type State =
  | { phase: 'idle'; steps: Schemas['Step'][] }
  | { phase: 'running'; steps: Schemas['Step'][] }
  | { phase: 'failed'; steps: Schemas['Step'][]; error: ApiError }

/**
 * Starts an analysis and shows its steps as they arrive.
 *
 * The key is kept after a failure, so trying again never creates a second run
 * if the first one reached the server.
 */
export function useAnalysis(reference: string) {
  const cache = useQueryClient()
  const key = useRef<string | null>(null)
  const [state, setState] = useState<State>({ phase: 'idle', steps: [] })

  async function start(corrections: Schemas['Corrections']) {
    key.current ??= crypto.randomUUID()
    const steps: Schemas['Step'][] = []
    setState({ phase: 'running', steps })
    try {
      for await (const event of events(reference, key.current, corrections)) {
        if (event.type === 'failed') throw new ApiError(event.error.code, event.error.message)
        if (event.type === 'finished') break
        steps.push(event.step)
        setState({ phase: 'running', steps: [...steps] })
        await pace()
      }
      key.current = null
      await cache.invalidateQueries({ queryKey: claims.queryKey })
      void cache.invalidateQueries({ queryKey: overview.queryKey })
      setState({ phase: 'idle', steps: [] })
    } catch (error) {
      const known =
        error instanceof ApiError ? error : new ApiError('cut_off', 'The connection was cut off.')
      // Only an unanswered request may be repeated with the same key.
      if (known.code !== 'offline' && known.code !== 'cut_off') key.current = null
      setState({ phase: 'failed', steps, error: known })
    }
  }

  return { ...state, start }
}

async function* events(reference: string, key: string, corrections: Schemas['Corrections']) {
  const response = await reach(
    fetch(`/api/claims/${encodeURIComponent(reference)}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(corrections),
    }),
  )
  if (!response.ok || !response.body) throw toApiError(await response.json().catch(() => undefined))
  for await (const line of readLines(response.body)) yield JSON.parse(line) as Schemas['RunEvent']
}

/** The scripted reader finishes in milliseconds. Steps are shown one by one so they can be read. */
function pace() {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return still ? undefined : new Promise((resolve) => setTimeout(resolve, STEP_PACE_MS))
}
