import type { Schemas } from '@/api/client'
import { euros } from './format'

type Status = Schemas['ClaimSummary']['status']
type Assessment = Schemas['Assessment']

export const STATUS: Record<Status, string> = {
  new: 'To analyse',
  review: 'Needs judgement',
  ready: 'Ready to sign',
  waiting: 'Waiting for member',
  paid: 'Paid',
  refused: 'Refused',
}

export const REASON: Record<Schemas['ReviewReason'], string> = {
  ambiguous_benefit: 'Fits more than one benefit',
  adverse_outcome: 'A refusal needs a second look',
  amount_over_threshold: 'Above the routine limit',
  instructions_in_document: 'The document gives instructions to the AI',
  unverified_extraction: 'A value is not in the document as quoted',
  model_unavailable: 'The model did not answer',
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
  provider_name: 'Provider',
  provider_registration: 'Registration number',
  invoice_number: 'Invoice number',
  invoice_date: 'Invoice date',
  service_date: 'Date of care',
  total_cents: 'Total',
} satisfies Record<keyof Schemas['InvoiceHeader'], string>

export const FIELDS = Object.keys(FIELD) as (keyof typeof FIELD)[]

export function recommendation({ outcome, payable_cents }: Pick<Assessment, 'outcome' | 'payable_cents'>) {
  switch (outcome) {
    case 'approve':
    case 'approve_partial':
      return `Pay ${euros(payable_cents)}`
    case 'reject':
      return 'Refuse'
    case 'request_information':
      return 'Ask the member'
    case 'escalate':
      return 'Choose a benefit'
  }
}
