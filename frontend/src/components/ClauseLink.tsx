import { Link } from 'react-router'

/** A clause number that opens the exact policy version it was read from. */
export function ClauseLink({ policy, clause, title }: { policy: string; clause: string; title?: string }) {
  return (
    <Link
      to={`/policies/${policy}#${clause}`}
      className="font-semibold whitespace-nowrap underline decoration-line-strong underline-offset-4 hover:decoration-print"
    >
      §{clause}
      {title && ` ${title}`}
    </Link>
  )
}
