import type { Schemas } from '@/api/client'
import { euros } from './format'

type Status = Schemas['ClaimSummary']['status']
type Assessment = Schemas['Assessment']

export const STATUS: Record<Status, string> = {
  new: 'To analyse',
  review: 'Needs your decision',
  ready: 'Ready to sign',
  waiting: 'Waiting for the member',
  paid: 'Paid',
  refused: 'Refused',
}

export const REASON: Record<Schemas['ReviewReason'], string> = {
  ambiguous_benefit: 'Fits more than one benefit',
  adverse_outcome: 'A refusal needs a second look',
  amount_over_threshold: 'Above the routine limit',
  instructions_in_document: 'The invoice gives orders to the AI',
  hidden_characters: 'Some characters do not show on a screen',
  unverified_extraction: 'The AI could not confirm what it read',
  unexplained_content: 'The invoice says more than what was read',
  model_unavailable: 'The AI did not answer',
}

export const CATEGORY: Record<Schemas['Category'], string> = {
  consultation: 'Consultation',
  physiotherapy: 'Physiotherapy',
  osteopathy: 'Osteopathy',
  optical: 'Optical',
  dental_care: 'Dental care',
  dental_prosthetics: 'Dental prosthetics',
  cosmetic: 'Cosmetic treatment',
  sunglasses: 'Sunglasses',
  fitness: 'Fitness',
  unknown: 'Not matched',
}

export const FIELD = {
  patient_name: 'Patient',
  provider_name: 'Doctor or clinic',
  provider_registration: 'Registration number',
  invoice_number: 'Invoice number',
  invoice_date: 'Invoice date',
  service_date: 'Date of care',
  total_cents: 'Total',
} satisfies Record<keyof Schemas['InvoiceHeader'], string>

export const FIELDS = Object.keys(FIELD) as (keyof typeof FIELD)[]

/** What a person is asked when the rules cannot conclude. The first reason is the rules' own. */
const QUESTION: Partial<Record<Schemas['ReviewReason'], string>> = {
  unverified_extraction: 'Read the invoice',
  unexplained_content: 'Compare with the invoice',
  ambiguous_benefit: 'Choose a benefit',
}

type Answer = Pick<Assessment, 'outcome' | 'payable_cents' | 'review_reasons'>

export function recommendation({ outcome, payable_cents, review_reasons }: Answer) {
  switch (outcome) {
    case 'approve':
    case 'approve_partial':
      return `Pay ${euros(payable_cents)}`
    case 'reject':
      return 'Refuse'
    case 'request_information':
      return 'Ask the member'
    case 'escalate':
      return (review_reasons[0] && QUESTION[review_reasons[0]]) ?? 'Needs your decision'
  }
}

export const isProblem = ({ status }: Schemas['Finding']) => status === 'fail' || status === 'attention'

/** Who read the document, in words: "claude-haiku-5-5 (prompts …)" is Claude Haiku 5.5. */
export function reader(provider: string) {
  if (provider.startsWith('scripted')) return 'Scripted reader, no AI'
  const [, family, major, minor] = /claude-([a-z]+)-(\d+)[-.](\d+)/.exec(provider) ?? []
  return family ? `Claude ${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}.${minor}` : provider
}
