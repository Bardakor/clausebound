import { createContext, type ReactNode, useContext, useState } from 'react'

/** Where to look in the invoice: at the lines some fields were read from, or at a line by its number. */
export type Passage = { fields: readonly string[]; line?: number | null }

export type Source = {
  /** Marks a passage. Null marks what settled the outcome. */
  point: (passage: Passage | null) => void
  /** Brings the marked passage into view, where the invoice stands next to the facts. */
  show: () => void
  /** The passage itself. */
  quote: (passage: Passage) => string[]
}

export const SourceContext = createContext<Source>({ point: () => {}, show: () => {}, quote: () => [] })

/**
 * A statement tied to the passage it comes from. Pointing at it marks the invoice. On a narrow
 * screen the invoice is out of sight, so pressing it quotes the passage right there.
 */
export function Fact({ children, ...passage }: Passage & { children: ReactNode }) {
  const { point, show, quote } = useContext(SourceContext)
  const [open, setOpen] = useState(false)
  const lines = quote(passage)
  return (
    <button
      type="button"
      onPointerEnter={(e) => e.pointerType === 'mouse' && point(passage)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && point(null)}
      onFocus={() => point(passage)}
      onBlur={() => point(null)}
      onClick={() => {
        point(passage)
        show()
        setOpen(!open)
      }}
      className="-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-control px-2 py-2.5 text-left transition-colors duration-100 hover:bg-well focus-visible:bg-well"
    >
      {children}
      {open && lines.length > 0 && (
        <span className="mt-1 block font-mono text-[0.8125rem] leading-6 lg:hidden">
          {lines.map((line) => (
            <span key={line} className="marked block w-fit animate-mark px-1">
              {line}
            </span>
          ))}
        </span>
      )}
      <span className="sr-only"> Show in the invoice.</span>
    </button>
  )
}
