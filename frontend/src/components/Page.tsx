import type { ReactNode } from 'react'

/** Title, one sentence of context and optional actions, shared by every page of the product. */
export function Page({
  title,
  lead,
  actions,
  children,
}: {
  title: string
  lead?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <title>{`${title} | Clausebound`}</title>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl font-bold tracking-[-0.01em]">{title}</h1>
          {lead && <p className="mt-2 text-print-soft">{lead}</p>}
        </div>
        {actions}
      </header>
      {children}
    </>
  )
}
