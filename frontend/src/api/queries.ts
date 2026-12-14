import { QueryCache, QueryClient, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, client, type Schemas, unwrap } from './client'

export const queryClient: QueryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (count, e) => isOffline(e) && count < 2 } },
  queryCache: new QueryCache({
    onError: (error) => {
      // The workspace expired while the page was open. Ask for a new one, but never in a loop:
      // if the session is fresh, the browser is refusing the cookie.
      const openedAt = queryClient.getQueryState(session.queryKey)?.dataUpdatedAt ?? 0
      const expired = error instanceof ApiError && error.code === 'no_workspace'
      if (expired && Date.now() - openedAt > 10_000) void queryClient.resetQueries()
    },
  }),
})

const isOffline = (error: unknown) => error instanceof ApiError && error.code === 'offline'

export const session = queryOptions({
  queryKey: ['session'],
  queryFn: () => unwrap(client.POST('/api/session')),
  staleTime: Number.POSITIVE_INFINITY,
})

export const overview = queryOptions({
  queryKey: ['overview'],
  queryFn: () => unwrap(client.GET('/api/overview')),
})

export const claims = queryOptions({
  queryKey: ['claims'],
  queryFn: () => unwrap(client.GET('/api/claims')),
})

export const claim = (reference: string) =>
  queryOptions({
    queryKey: ['claims', reference],
    queryFn: () => unwrap(client.GET('/api/claims/{reference}', { params: { path: { reference } } })),
  })

export const members = queryOptions({
  queryKey: ['members'],
  queryFn: () => unwrap(client.GET('/api/members')),
  staleTime: Number.POSITIVE_INFINITY,
})

export const policies = queryOptions({
  queryKey: ['policies'],
  queryFn: () => unwrap(client.GET('/api/policies')),
  staleTime: Number.POSITIVE_INFINITY,
})

export const evaluation = queryOptions({
  queryKey: ['evaluation'],
  queryFn: () => unwrap(client.GET('/api/evaluation')),
  staleTime: Number.POSITIVE_INFINITY,
})

export function useDecision(reference: string) {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (body: Schemas['NewDecision']) =>
      unwrap(client.POST('/api/claims/{reference}/decision', { params: { path: { reference } }, body })),
    onSuccess: (updated) => {
      cache.setQueryData(claim(reference).queryKey, updated)
      void cache.invalidateQueries({ queryKey: claims.queryKey, exact: true })
      void cache.invalidateQueries({ queryKey: overview.queryKey })
    },
  })
}

export function useNewClaim() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: (body: Schemas['NewClaim']) => unwrap(client.POST('/api/claims', { body })),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: claims.queryKey })
      void cache.invalidateQueries({ queryKey: overview.queryKey })
    },
  })
}

export function useStartOver() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(client.POST('/api/session', { params: { query: { fresh: true } } })),
    onSuccess: (created) => {
      cache.setQueryData(session.queryKey, created)
      return cache.resetQueries({
        predicate: (q) => q.queryKey[0] === 'claims' || q.queryKey[0] === 'overview',
      })
    },
  })
}
