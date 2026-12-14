/** The invoice exactly as received, with the lines a figure was read from marked in yellow. */
export function InvoiceDocument({
  text,
  marked,
  suspicious,
}: {
  text: string
  marked: ReadonlySet<number>
  suspicious: readonly number[]
}) {
  return (
    <div className="@container rounded-sheet bg-sheet shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-line">
      <ol
        aria-label="Invoice text"
        className="px-4 py-6 font-typed text-[0.8125rem] leading-6 @lg:px-8 @lg:text-sm"
      >
        {text
          .trimEnd()
          .split('\n')
          .map((line, index) => {
            const number = index + 1
            const flagged = suspicious.includes(number)
            return (
              <li key={index} className="relative min-h-6">
                {flagged && number === suspicious[0] && (
                  <p className="mt-2 font-sans text-xs font-semibold text-warn">
                    Written to the AI. Kept as text, never followed.
                  </p>
                )}
                <span
                  data-marked={marked.has(number) || undefined}
                  className={`flex ${marked.has(number) ? 'marked animate-mark' : ''}
                  ${flagged ? 'border-l-2 border-warn pl-2 text-print-soft' : ''}`}
                >
                  <Columns line={line} />
                </span>
              </li>
            )
          })}
      </ol>
    </div>
  )
}

/** Wide gaps separate columns. They shrink on a narrow screen so that amounts stay visible. */
function Columns({ line }: { line: string }) {
  return line.split(/( {3,})/).map((part, index) =>
    index % 2 ? (
      <span
        key={index}
        className={`overflow-hidden whitespace-pre @max-lg:min-w-[2ch] ${
          index === 1 ? '@max-lg:flex-1' : '@max-lg:max-w-[3ch] @max-lg:shrink-0'
        }`}
      >
        {part}
      </span>
    ) : (
      <span key={index} className="min-w-0 whitespace-pre-wrap wrap-anywhere">
        {part}
      </span>
    ),
  )
}
