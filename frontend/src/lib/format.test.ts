import { expect, test } from 'vitest'
import { duration, euros, parseEuros } from './format'

test.each([
  ['45', 4500],
  ['45.5', 4550],
  ['€45,05', 4505],
  [' 1200.00 ', 120000],
])('reads %s as cents', (text, cents) => expect(parseEuros(text)).toBe(cents))

test.each(['', 'abc', '45.505', '-5', '1e3', '1.200,00'])('refuses %s', (text) =>
  expect(parseEuros(text)).toBeNull(),
)

test('formats amounts and durations', () => {
  expect(euros(120005)).toBe('€1,200.05')
  expect(duration(0.2)).toBe('under 1 ms')
  expect(duration(1530)).toBe('1.5 s')
})
