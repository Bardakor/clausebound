import type { Schemas } from '@/api/client'
import { STATUS } from '@/lib/labels'

type Name = Schemas['ClaimSummary']['status']

const DOT: Record<Name, string> = {
  new: 'ring-[1.5px] ring-inset ring-print-faint',
  review: 'bg-warn',
  ready: 'bg-print',
  waiting: 'ring-[1.5px] ring-inset ring-warn',
  paid: 'bg-ink',
  refused: 'bg-ink',
}

export function Status({ name }: { name: Name }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-sm whitespace-nowrap">
      <span aria-hidden className={`size-2 rounded-full ${DOT[name]}`} />
      {STATUS[name]}
    </span>
  )
}
