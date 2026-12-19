import { StorageUploader } from '@bsv/sdk'
import { request } from './api'
import { hashContent } from './crypto'
import { MAX_FILE_SIZE } from './files'
import { checkedWallet, getActiveNetwork, serviceWallet } from './wallet'
import type { ApprovePayment, ShareRecord } from './types'

export function providerList(config = '') {
  const ids = new Set(config.split(',').map(s => s.trim()).filter(Boolean))
  if (ids.size > 16) throw new Error('Configure up to 16 storage providers.')
  const result = [{ id: 'local', label: 'Demo server' }]
  for (const id of ids) {
    const url = new URL(id)
    if (url.protocol !== 'https:' || url.origin !== id) throw new Error('Expected an HTTPS storage origin.')
    result.push({ id, label: url.host })
  }
  return result
}
export const providers = providerList(import.meta.env?.VITE_UHRP_PROVIDERS)
const mainnetProviders = providerList(import.meta.env?.VITE_MAINNET_UHRP_PROVIDERS)

export function getProviders(network = getActiveNetwork()) {
  return network === 'mainnet' ? mainnetProviders : providers
}

export function validateSelection(ids: string[], network = getActiveNetwork()) {
  const available = getProviders(network)
  if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !available.some(p => p.id === id))) {
    throw new Error('Choose one or more available storage providers.')
  }
}

// Preserve completed uploads if a later provider or lookup fails.
export function storageAttempt(network = getActiveNetwork()) {
  const published = new Map<string, string>()
  const locations = new Map<string, string>()
  return async (ids: string[], data: Uint8Array, retentionPeriod: number, sender: string, approve?: ApprovePayment) => {
    validateSelection(ids, network)
    for (const id of ids) {
      if (id === 'local' || locations.has(id)) continue
      const provider = new URL(id).host
      let declined = false
      const wallet = serviceWallet(await checkedWallet(sender, network), async satoshis => {
        const allowed = await approve?.({ provider, network, satoshis })
        declined = !allowed
        return !!allowed
      })
      const uploader = new StorageUploader({ wallet, storageURL: id })
      try {
        if (!published.has(id)) {
          const result = await uploader.publishFile({
            file: { data, type: 'application/octet-stream' }, retentionPeriod,
          })
          if (!result.published || !result.hostedBy.includes(id)) throw new Error()
          published.set(id, result.uhrpURL)
        }
        const { name } = await uploader.findFile(published.get(id)!)
        const objectId = name.replace(/^cdn\//, '')
        if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,512}$/.test(objectId)) throw new Error()
        locations.set(id, id + '/cdn/' + objectId)
      } catch {
        const done = [...published.keys()].map(host => new URL(host).host)
        throw new Error((declined ? 'Payment cancelled for ' : 'Storage failed at ') + provider + '. ' +
          (done.length ? 'Already uploaded to ' + done.join(', ') + '. ' : '') +
          'Retry to resume the selected providers.')
      }
    }
    return [...locations.values()]
  }
}

async function readBounded(response: Response) {
  const max = MAX_FILE_SIZE + 256
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > max) throw new Error()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) {
      await reader.cancel()
      throw new Error()
    }
    chunks.push(value)
  }
  const data = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.length
  }
  return data
}

export async function downloadContent(share: ShareRecord, locations: string[]) {
  const available = getProviders(share.network ?? 'testnet')
  const sources: (() => Promise<Response>)[] = []
  if (share.local) sources.push(() => request('/shares/' + encodeURIComponent(share.shareId) + '/content'))
  for (const value of locations) {
    const url = new URL(value)
    if (!available.some(p => p.id === url.origin) || !/^\/cdn\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,512}$/.test(url.pathname) ||
        url.href !== url.origin + url.pathname) continue
    sources.push(() => fetch(url, {
      redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20_000), cache: 'no-store',
    }))
  }
  let mismatch = false
  for (const load of sources) {
    try {
      const data = await readBounded(await load())
      if (await hashContent(data) === share.contentHash) return data
      mismatch = true
    } catch { /* Only try another location recorded by the sender. */ }
  }
  throw new Error(mismatch ? 'File integrity check failed. The bytes did not match the signed hash.'
    : 'No selected storage provider could return this file. Check the connection and retention period.')
}
