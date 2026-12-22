import type { ReactNode } from 'react'

/** Every section of the first page starts and ends at the same edges. */
export const frame = 'mx-auto max-w-[87.5rem] px-5 sm:px-8'

export function Title({
  id,
  children,
  className = '',
}: {
  id: string
  children: ReactNode
  className?: string
}) {
  return (
    <h2 id={id} className={`text-section font-[450] ${className}`}>
      {children}
    </h2>
  )
}

/** What the scene next to it is for: the trouble first, then the answer. */
export function Copy({
  trouble,
  answer,
  children,
  className = '',
}: {
  trouble: string
  answer: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <p className="text-xl text-balance text-print-soft">
        <span className="text-print">{trouble}</span> {answer}
      </p>
      <div className="mt-5 space-y-4 text-print-soft">{children}</div>
    </div>
  )
}
