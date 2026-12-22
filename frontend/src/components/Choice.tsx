import type { ReactNode } from 'react'

/** Choices of which one holds, such as the filter above a list. */
export function Choices({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-[8px] bg-well p-0.5 ring-1 ring-line ring-inset max-sm:flex-wrap">
      <legend className="sr-only">{legend}</legend>
      {children}
    </fieldset>
  )
}

export function Choice({
  chosen,
  onChoose,
  children,
}: {
  chosen: boolean
  onChoose: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      className="min-h-10 rounded-control px-3 text-sm whitespace-nowrap text-print-soft tabular-nums ring-inset hover:text-print aria-pressed:bg-sheet aria-pressed:font-medium aria-pressed:text-print aria-pressed:shadow-[0_1px_2px_rgb(0_0_0/0.06)] aria-pressed:ring-1 aria-pressed:ring-line"
    >
      {children}
    </button>
  )
}
