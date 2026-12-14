import { Link } from 'react-router'

export function Wordmark() {
  return (
    <Link to="/" className="flex h-14 items-center text-lg font-bold tracking-tight">
      <span className="marked px-1">Clausebound</span>
    </Link>
  )
}
