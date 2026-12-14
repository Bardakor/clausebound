import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

export type Schemas = components['schemas']

/** An answer the interface can explain. `code` comes from the API and is stable. */
export class ApiError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export const client = createClient<paths>({ baseUrl: '/' })

export async function unwrap<T>(request: Promise<{ data?: T; error?: unknown }>): Promise<T> {
  const { data, error } = await reach(request)
  if (data === undefined) throw toApiError(error)
  return data
}

export async function reach<T>(request: Promise<T>): Promise<T> {
  try {
    return await request
  } catch {
    throw new ApiError('offline', 'The server could not be reached. Check your connection and try again.')
  }
}

export function toApiError(body: unknown): ApiError {
  const detail = (body as Partial<Schemas['ErrorResponse']> | undefined)?.error
  return detail
    ? new ApiError(detail.code, detail.message)
    : new ApiError('unexpected', 'The server sent an answer this page does not understand. Try again.')
}
