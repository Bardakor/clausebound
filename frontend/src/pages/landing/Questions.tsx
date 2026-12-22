import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

const DRAFT =
  'https://digital-strategy.ec.europa.eu/en/library/draft-commission-guidelines-classification-high-risk-ai-systems'

/** Asked by people who buy, answer for or connect claims software. Every answer describes the code as it is. */
const QUESTIONS: readonly (readonly [string, readonly (readonly [string, ReactNode])[]])[] = [
  [
    'If you handle claims',
    [
      [
        'Can the AI pay a claim?',
        'No. It can only read and look things up. A payment is recorded when a person signs, and the code works the amount out again at that moment. In this demo no money moves at all.',
      ],
      [
        'What if it misreads the invoice?',
        'Each value has to appear, word for word, on the line it was read from. If it does not, it counts as missing and a person looks. A value taken from the wrong place on the right line can still pass, so a person can correct every field.',
      ],
      [
        'What if two benefits fit the same treatment?',
        'You see both amounts and choose. Until you do, nothing is proposed.',
      ],
      [
        'What if the AI stops answering?',
        'After three tries the analysis ends without a recommendation and says so. The claim stays open, and you can start it again.',
      ],
    ],
  ],
  [
    'If you answer for them',
    [
      [
        'Can an invoice trick it?',
        'An order hidden in an invoice can hold a payment up. It cannot raise it, because the amount comes from the policy. A coherent fake is another matter: if invented treatments add up, they look like any others. This does not detect fraud.',
      ],
      [
        'Can I see why a decision was made?',
        'Yes. Every reading, check, rule and signature is kept in order, and the database refuses to edit them. There are no accounts yet, so a signature is not tied to a named person.',
      ],
      [
        'Is it high-risk under the EU AI Act?',
        <>
          Nobody has assessed it. In May 2026 the European Commission published{' '}
          <a href={DRAFT} className="font-medium underline underline-offset-4">
            draft guidelines
          </a>{' '}
          that leave the handling of claims out of the high-risk uses of AI in health insurance. A draft
          binds nobody, so ask your own counsel.
        </>,
      ],
      [
        'What about automated decisions under GDPR?',
        'Nothing is paid or refused until a person signs. Signing takes one click, so the software cannot prove that the person read the file. That part is up to the team that uses it.',
      ],
    ],
  ],
  [
    'If you would connect it',
    [
      [
        'Does it work with our claims system?',
        'Not today. There is a documented API and no ready-made connector. It reads plain text only, not PDFs or scans.',
      ],
      [
        'What happens to what I type?',
        'What you write on this page is not kept. In the demo, use invented invoices only: the server is in the United States, your workspace closes after 24 hours, and it is erased when a later visitor opens the demo.',
      ],
    ],
  ],
]

export function Questions() {
  return (
    <div className="space-y-10">
      {QUESTIONS.map(([group, questions]) => (
        <div key={group}>
          <h3 className="pb-3 text-lg font-medium">{group}</h3>
          <div className="divide-y divide-line border-y border-line">
            {questions.map(([question, answer]) => (
              <details key={question} className="group">
                <summary className="flex min-h-14 items-center justify-between gap-6 py-3 font-medium">
                  {question}
                  <ChevronDown
                    aria-hidden
                    className="size-4 shrink-0 text-print-faint transition-transform duration-200 ease-settle group-open:rotate-180"
                  />
                </summary>
                <p className="max-w-[60ch] pb-5 text-print-soft">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
