import { Link } from 'react-router'

/** The sign of a policy clause, marked as evidence. */
export function Wordmark() {
  return (
    <Link
      to="/"
      className="flex h-14 items-center gap-2.5 text-[1.0625rem] font-medium tracking-[-0.025em]"
    >
      <span
        aria-hidden
        className="marked grid size-6 place-items-center text-base leading-none text-[#171717]"
      >
        §
      </span>
      Clausebound
    </Link>
  )
}
