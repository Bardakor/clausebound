/** The contract between the model, the code and the person. Empty means: has no say. */
const ROWS = [
  [
    'Read the invoice',
    'Proposes each value, with the line it read it from',
    'Drops a value that is not on that line',
    'Can correct any value',
  ],
  [
    'Gather the facts',
    'Chooses what to look up, six times at most',
    'Always adds past payments and attachments',
    null,
  ],
  [
    'Match a benefit',
    'Proposes one benefit for each item',
    'Compares it with the wording of the policy',
    'Chooses when two benefits fit',
  ],
  ['Set the amount', null, 'Applies the policy, to the cent', null],
  [
    'Write the summary',
    'Writes it',
    'Rejects it if it names an amount or a clause the rules did not produce',
    null,
  ],
  ['Sign', null, 'Works the amount out again first', 'Signs, changes the amount or refuses'],
] as const

const WHO = ['Model', 'Code', 'Person'] as const

export function WhoDoesWhat() {
  return (
    <table className="w-full text-left max-md:block">
      <caption className="sr-only">What the model, the code and the person may do at each step</caption>
      <thead className="max-md:sr-only">
        <tr className="[&>th]:pr-8 [&>th]:pb-3 [&>th]:text-lg [&>th]:font-bold">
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
            <th scope="row" className="py-4 pr-8 font-semibold max-md:block max-md:py-0 md:w-44">
              {step}
            </th>
            {cells.map((cell, i) => (
              <td
                key={WHO[i]}
                className={`py-4 pr-8 max-md:mt-1.5 max-md:block max-md:p-0 md:w-1/4 ${cell ? '' : 'max-md:hidden'}`}
              >
                {cell ? (
                  <>
                    <span aria-hidden className={`font-semibold md:hidden ${i === 2 ? 'text-ink' : ''}`}>
                      {WHO[i]}:{' '}
                    </span>
                    {cell}
                  </>
                ) : (
                  <span className="text-print-faint">No say</span>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
