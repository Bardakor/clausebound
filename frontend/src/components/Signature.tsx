/** Drawn once, when a person signs. The only decorative motion in the product. */
export function Signature() {
  return (
    <svg viewBox="0 0 120 40" aria-hidden="true" className="h-10 w-30 text-ink">
      <path
        d="M4 27c8-18 17-24 19-18 3 8-14 22-9 23 6 1 14-17 18-16 4 1-4 13 1 13 6 0 9-13 13-12 3 1-3 11 2 11 7 0 8-12 13-11 4 1-3 11 3 11 8 0 14-16 18-23M60 34c16-5 36-7 54-5"
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={1}
        className="animate-write"
      />
    </svg>
  )
}
