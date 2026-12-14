import { expect, test } from 'vitest'
import { readLines } from './lines'

function stream(...chunks: string[]) {
  const bytes = chunks.map((c) => new TextEncoder().encode(c))
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of bytes) controller.enqueue(chunk)
      controller.close()
    },
  })
}

test('joins lines that were cut between chunks', async () => {
  const lines = await Array.fromAsync(readLines(stream('{"a":', '1}\n{"b"', ':2}\n')))
  expect(lines).toEqual(['{"a":1}', '{"b":2}'])
})

test('decodes a character split across two chunks', async () => {
  const euro = new TextEncoder().encode('€5\n')
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(euro.slice(0, 1))
      controller.enqueue(euro.slice(1))
      controller.close()
    },
  })
  expect(await Array.fromAsync(readLines(body))).toEqual(['€5'])
})

test('keeps a last line without a line break', async () => {
  expect(await Array.fromAsync(readLines(stream('a\n\nb')))).toEqual(['a', 'b'])
})
