import { Link } from 'react-router'

/** The section sign of a policy clause, in marker yellow. It sits on the green header. */
export function Wordmark() {
  return (
    <Link to="/" className="flex h-14 items-center gap-1.5 font-display">
      <span aria-hidden className="text-[1.75rem] leading-none font-extrabold text-marker">
        §
      </span>
      <span className="text-xl font-bold tracking-tight">Clausebound</span>
    </Link>
  )
}
