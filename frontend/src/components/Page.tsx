import type { ReactNode } from 'react'
import { Head } from './Head'

/** Title, one sentence of context and optional actions, shared by every page of the product. */
export function Page({
  title,
  lead,
  path,
  actions,
  children,
}: {
  title: string
  lead?: ReactNode
  /** The address of a public page, for search engines. */
  path?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <Head
        title={`${title} | Clausebound`}
        description={typeof lead === 'string' ? lead : undefined}
        path={path}
      />
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-medium">{title}</h1>
          {lead && <p className="mt-2 text-print-soft">{lead}</p>}
        </div>
        {actions}
      </header>
      {children}
    </>
  )
}
