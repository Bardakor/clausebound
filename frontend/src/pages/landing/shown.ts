import type { Schemas } from '@/api/client'
import shown from '@/data/shown.json'

/** Claims of the demo with the answers of its own code, written by `pnpm api`. */
type Shown = { invoice_text: string; policy: Schemas['Policy']; result: Schemas['Result'] }

export const QUEUE = shown.queue as Schemas['ClaimSummary'][]
export const GLASSES = shown.glasses as Shown
export const TWO_BENEFITS = shown.two_benefits as Shown
export const JUNE = shown.june as Shown
export const JULY = shown.july as Shown
export const TRICKS = shown.tricks
