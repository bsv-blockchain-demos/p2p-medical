import type { Network } from './types'

let session: { token: string, network: Network } | undefined

export function setSession(next?: typeof session) {
  session = next
}

export class RequestError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

export async function request(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', network?: Network) {
  const current = session
  const headers = new Headers()
  // A sign-in challenge selects a network before a session exists.
  if (network) headers.set('X-BSV-Network', network)
  else if (current) {
    headers.set('X-BSV-Network', current.network)
    headers.set('Authorization', 'Bearer ' + current.token)
  }
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api' + path, {
    method, headers, body: JSON.stringify(body), redirect: 'error', keepalive: path === '/auth/logout',
    cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw new RequestError('Cannot reach the demo server. Check your connection and try again.', 0) })
  if (current !== session) throw new RequestError('The wallet session has changed.', 401)
  if (!response.ok) {
    if (response.status === 401 && current && !network) window.dispatchEvent(new Event('session-expired'))
    const data = await response.json().catch(() => null)
    throw new RequestError(response.status === 429 ? 'Too many requests. Wait a minute and retry.'
      : data?.error || 'The demo service is unavailable. Try again.', response.status)
  }
  return response
}

export async function api<T>(path: string, body?: unknown, network?: Network): Promise<T> {
  const current = session
  const response = await request(path, body, undefined, network)
  const data = await response.json()
  if (current !== session) throw new RequestError('The wallet session has changed.', 401)
  return data
}
