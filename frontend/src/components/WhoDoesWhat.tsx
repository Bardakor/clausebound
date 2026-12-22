/** The contract between the AI, the code and the person. Empty means: has no say. */
const ROWS = [
  [
    'Read the invoice',
    'Suggests each value, and the line it comes from',
    'Drops a value that is not on that line',
    'Can correct any value',
  ],
  [
    'Look things up',
    'May search the policy, six times at most',
    'Always checks the policy, past payments and attachments',
    null,
  ],
  [
    'Match a benefit',
    'Suggests one benefit for each treatment',
    'Compares it with the policy’s wording',
    'Chooses when two benefits fit',
  ],
  ['Set the amount', null, 'Applies the policy, to the cent', 'Can sign another, with a reason'],
  [
    'Give the reasons',
    'Writes them',
    'Rejects them if they name an amount or a clause the rules did not produce',
    null,
  ],
  ['Sign', null, 'Works the amount out again first', 'Signs or refuses'],
] as const

const WHO = ['AI', 'Code', 'Person'] as const

export function WhoDoesWhat() {
  return (
    <table className="w-full text-left max-md:block">
      <caption className="sr-only">What the AI, the code and the person may do at each step</caption>
      <thead className="max-md:sr-only">
        <tr className="[&>th]:pb-3 [&>th]:text-lg [&>th]:font-medium [&>th+th]:pl-6">
          <th scope="col">
            <span className="sr-only">Step</span>
          </th>
          {WHO.map((who) => (
            <th key={who} scope="col" className={who === 'Person' ? 'text-ink' : ''}>
              {who}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="max-md:block">
        {ROWS.map(([step, ...cells]) => (
          <tr key={step} className="border-t border-line align-top max-md:block max-md:py-4">
            <th scope="row" className="py-4 font-medium max-md:block max-md:py-0 md:w-1/4">
              {step}
            </th>
            {cells.map((cell, i) => (
              <td key={WHO[i]} className="py-4 pl-6 max-md:mt-1.5 max-md:block max-md:p-0 md:w-1/4">
                <span aria-hidden className={`font-medium md:hidden ${i === 2 ? 'text-ink' : ''}`}>
                  {WHO[i]}:{' '}
                </span>
                {cell ?? <span className="text-print-faint">No say</span>}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
