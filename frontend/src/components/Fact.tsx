import type { ReactNode } from 'react'

export type Point = (fields: readonly string[] | null, show?: boolean) => void

/** A statement tied to the passage it comes from. Pointing at it marks the invoice. */
export function Fact({
  fields,
  onPoint,
  children,
}: {
  fields: readonly string[]
  onPoint: Point
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onPointerEnter={(e) => e.pointerType === 'mouse' && onPoint(fields)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onPoint(null)}
      onFocus={() => onPoint(fields)}
      onBlur={() => onPoint(null)}
      onClick={() => onPoint(fields, true)}
      className="-mx-2 block w-[calc(100%+1rem)] rounded-control px-2 py-2 text-left transition-colors duration-100 hover:bg-well focus-visible:bg-well"
    >
      {children}
      <span className="sr-only"> Show in the invoice.</span>
    </button>
  )
}
