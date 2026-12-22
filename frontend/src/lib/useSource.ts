import { useMemo, useRef, useState } from 'react'
import type { Schemas } from '@/api/client'
import type { Passage, Source } from '@/components/Fact'

type Evidence = NonNullable<Schemas['Result']['extraction']>['evidence']

/** Ties facts to an invoice: which lines are marked, and what a fact shows when it is pressed. */
export function useSource(text: string, evidence: Evidence, settled: readonly Passage[]) {
  const paper = useRef<HTMLDivElement>(null)
  const [pointed, setPointed] = useState<Passage | null>(null)
  const source = useMemo<Source>(() => {
    const lines = text.split('\n')
    return {
      point: setPointed,
      // Side by side, the page follows. One under the other, the fact quotes its own passage.
      show: () => {
        if (window.matchMedia('(min-width: 64rem)').matches) {
          paper.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }
      },
      quote: (passage) =>
        [...linesOf([passage], evidence)].map((n) => (lines[n - 1] ?? '').trim().replace(/\s{3,}/g, '   ')),
    }
  }, [text, evidence])
  return { paper, source, marked: linesOf(pointed ? [pointed] : settled, evidence) }
}

const linesOf = (passages: readonly Passage[], evidence: Evidence) =>
  new Set(
    passages.flatMap(({ fields, line }) => [
      ...fields.flatMap((field) => evidence?.[field]?.line ?? []),
      ...(line == null ? [] : [line]),
    ]),
  )
