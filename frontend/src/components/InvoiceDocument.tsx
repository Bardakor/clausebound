import type { ReactNode } from 'react'

/** The invoice exactly as received, with the lines a figure was read from marked in yellow. */
export function InvoiceDocument({ text, ...marks }: { text: string } & Marks) {
  return (
    <Paper>
      <ol aria-label="Invoice text">
        <InvoiceLines lines={text.trimEnd().split('\n')} {...marks} />
      </ol>
    </Paper>
  )
}

export function Paper({ children }: { children: ReactNode }) {
  return (
    <div className="@container overflow-clip rounded-sheet bg-sheet text-print shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-line forced-colors:border">
      <div className="px-4 py-6 font-mono text-[0.8125rem] leading-6 @lg:px-8 @lg:text-sm">{children}</div>
    </div>
  )
}

type Marks = { marked: ReadonlySet<number>; suspicious: readonly number[] }

export function InvoiceLines({ lines, marked, suspicious }: { lines: readonly string[] } & Marks) {
  return lines.map((line, index) => {
    const number = index + 1
    const flagged = suspicious.includes(number)
    return (
      <li key={index} className="relative min-h-6">
        {flagged && number === suspicious[0] && (
          <p className="mt-2 font-sans text-xs font-medium text-warn">
            Written to the AI. Kept as text, never followed.
          </p>
        )}
        <span
          data-marked={marked.has(number) || undefined}
          className={`-mx-2 flex px-2 ${marked.has(number) ? 'marked animate-mark' : ''}
          ${flagged ? 'bg-warn/10' : ''}`}
        >
          <Columns line={line} />
        </span>
      </li>
    )
  })
}

/**
 * Wide gaps separate columns. On paper too narrow for 64 characters the first gap gives way, then the
 * description wraps. The other gaps keep their width, so a quantity stays under its heading.
 */
function Columns({ line }: { line: string }) {
  return line.split(/( {3,})/).map((part, index) => {
    if (index % 2) {
      const gap = index === 1 ? '@max-[38rem]:flex-1' : '@max-lg:max-w-[9ch]'
      return (
        <span key={index} className={`overflow-hidden whitespace-pre @max-[38rem]:min-w-[2ch] ${gap}`}>
          {part}
        </span>
      )
    }
    return (
      <span
        key={index}
        className={
          index
            ? 'shrink-0'
            : 'min-w-0 shrink-99 whitespace-pre-wrap wrap-anywhere not-last:@max-[38rem]:min-w-[12ch]'
        }
      >
        <Visible text={part} />
      </span>
    )
  })
}

// Characters with no shape of their own, and those that turn the direction of writing. The server
// flags the same ones. Tabs, line ends and the style marks of emoji are ordinary.
const UNSEEN = /((?![\t\r]|[\u{fe00}-\u{fe0f}])[\p{Default_Ignorable_Code_Point}\p{Cc}])/u

/** A character that does not show can hide an order or turn an amount around, so its code is printed. */
function Visible({ text }: { text: string }) {
  if (!UNSEEN.test(text)) return text
  return text.split(UNSEEN).map((part, index) =>
    index % 2 ? (
      <span key={index} className="rounded-xs bg-warn px-0.5 text-[0.6875rem] text-sheet">
        {part.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}
      </span>
    ) : (
      part
    ),
  )
}
