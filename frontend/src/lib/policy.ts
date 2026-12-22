import type { Schemas } from '@/api/client'
import { euros } from './format'

type Policy = Schemas['Policy']

export const policyId = (policy: Policy) => `${policy.code}@${policy.version}`

/** "visit", "session": the word the clause itself uses for one unit. */
export const unitOf = (policy: Policy, ref: string) =>
  /up to €[\d.]+ per (\w+)/.exec(policy.clauses.find((c) => c.ref === ref)?.text ?? '')?.[1] ?? 'treatment'

/** Why an item is not paid in full, from the values the rules used. */
export function why(line: Schemas['LineResult'], policy: Policy): string[] {
  const benefit = policy.benefits.find((b) => b.clause === line.clause && b.category === line.category)
  if (line.limited_by === 'excluded' || !benefit) return [`${line.calculation}.`]
  const title = policy.clauses.find((c) => c.ref === line.clause)?.title
  const clause = title ? `§${line.clause} ${title}` : `§${line.clause}`
  const reasons: string[] = []
  if (benefit.rate_percent < 100) {
    reasons.push(`${clause} pays ${benefit.rate_percent}% of the amount billed.`)
  }
  if (line.limited_by === 'unit_cap' && benefit.unit_cap_cents != null) {
    reasons.push(
      `${clause} pays at most ${euros(benefit.unit_cap_cents)} per ${unitOf(policy, line.clause)}.`,
    )
  }
  if (line.limited_by === 'annual_cap' && benefit.annual_cap_cents != null) {
    reasons.push(`The ${euros(benefit.annual_cap_cents)} yearly limit of ${clause} is used up.`)
  }
  return reasons.length ? reasons : [`${line.calculation}.`]
}
