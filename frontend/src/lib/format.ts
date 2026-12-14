const amount = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })
const calendarDay = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const moment = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

export const euros = (cents: number) => amount.format(cents / 100)
export const day = (iso: string) => calendarDay.format(new Date(iso))
export const time = (iso: string) => moment.format(new Date(iso))

export function duration(ms: number) {
  if (ms < 1) return 'under 1 ms'
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`
}

export const count = (number: number, noun: string) => `${number} ${noun}${number === 1 ? '' : 's'}`

/** Reads "45", "45.5" or "45,50". Returns null for anything that is not an amount. */
export function parseEuros(text: string): number | null {
  const match = /^\s*€?\s*(\d{1,7})(?:[.,](\d{1,2}))?\s*$/.exec(text)
  if (!match) return null
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}
