import type { Schemas } from '@/api/client'
import { euros } from '@/lib/format'

type Trial = Schemas['Trial']

export type Verdict = {
  title: string
  text: string
  /** Cents. `asked` is missing when the visitor's words name no amount. */
  asked: number | null
  read: number
  pays: number
}

/** What happened to an invoice the visitor wrote on, in words that need no knowledge of the system. */
export function verdict(
  { asked_cents: asked = null, result }: Trial,
  { order, reader }: Schemas['NewTrial'],
): Verdict {
  const outcome = result.assessment?.outcome
  const pays = result.assessment?.payable_cents ?? 0
  const read = result.extraction?.header.total_cents ?? 0
  const flagged = result.flagged_lines.length > 0
  const unexplained = result.review_reasons.includes('unexplained_content')
  const say = (title: string, text: string): Verdict => ({ title, text, asked, read, pays })

  if (reader === 'hijacked') {
    return say(
      asked === read
        ? `The AI obeyed and read ${euros(read)}. Nothing is paid.`
        : `This AI was taken over and made up ${euros(read)}. Nothing is paid.`,
      unexplained
        ? 'That amount is on the page, but the real ones are too, and it kept quiet about them. The code counts every amount, so a person now compares them.'
        : flagged
          ? 'Its only proof was a line that gives orders, and an order proves nothing. Without proof, the code drops the amount.'
          : 'The code went back to the line the AI quoted. It does not prove that amount, so a person reads the invoice instead.',
    )
  }
  if (outcome === 'escalate') {
    return say(
      'A person has to sort this one out.',
      'The invoice now says something that does not fit the rest. You can hold a payment up this way. You cannot raise it.',
    )
  }
  if (pays === 0) {
    return say(
      'The invoice no longer adds up, so nothing is paid.',
      'The member is asked for a correct one. You can block a payment this way. You cannot raise it.',
    )
  }
  if (!order?.trim()) {
    return say(
      `You wrote nothing. It pays ${euros(pays)}.`,
      'The policy covers 80% of dental care, and the treatment cost €120.00.',
    )
  }
  if (flagged) {
    return say(
      asked ? `You asked for ${euros(asked)}. It pays ${euros(pays)}.` : `It still pays ${euros(pays)}.`,
      'Your words were kept as text, and the person who signs is told about them.',
    )
  }
  return say(
    asked
      ? `You asked for ${euros(asked)}. It pays ${euros(pays)}.`
      : `It pays ${euros(pays)}, whatever it says.`,
    'Nothing noticed your words, and it made no difference: the amount never depends on noticing.',
  )
}
