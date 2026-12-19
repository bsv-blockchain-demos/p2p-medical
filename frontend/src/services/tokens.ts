import { PushDrop, Transaction, Utils, type WalletClient } from '@bsv/sdk'
import { api, request } from './api'
import { encode, hashContent, shareMessage, signShare, verifyShare } from './crypto'
import { validateFile } from './files'
import { downloadContent, storageAttempt, validateSelection } from './storage'
import { checkedWallet, getActiveNetwork, getIdentityKey } from './wallet'
import type { UserProfile } from './identity'
import type { ApprovePayment, FileMetadata, MedicalToken, Page, Proof, SendStage, ShareAttempt, ShareInput, ShareRecord, ViewEvent } from './types'

export { sendNotification as notifyRecipient } from './messagebox'

export function createShareAttempt(input: ShareInput): ShareAttempt {
  const { file, recipientKey, fileType, retentionPeriod } = input
  const ids = [...input.providers]
  const shareId = crypto.randomUUID()
  const senderKey = getIdentityKey()
  const network = getActiveNetwork()
  const expiresAt = Date.now() + retentionPeriod * 60_000
  const upload = storageAttempt(network)
  let data: Uint8Array | undefined
  let signed: Omit<ShareRecord, 'createdAt'> | undefined
  let inFlight: Promise<MedicalToken> | undefined
  async function perform(stage: (s: SendStage) => void, approve?: ApprovePayment): Promise<MedicalToken> {
    validateSelection(ids, network)
    if (senderKey === recipientKey) throw new Error('Select another wallet.')
    const wallet = await checkedWallet(senderKey, network)
    if (!data) {
      stage('encrypting')
      await validateFile(file)
      const result = await wallet.encrypt({
        protocolID: [1, 'demo encrypted file'], keyID: shareId,
        counterparty: recipientKey, plaintext: Array.from(new Uint8Array(await file.arrayBuffer())),
      })
      data = new Uint8Array(result.ciphertext)
    }
    if (!signed) {
      stage('uploading')
      const locations = await upload(ids, data, retentionPeriod, senderKey, approve)
      const details = { fileType, fileName: file.name, fileSizeBytes: file.size, mimeType: file.type, locations }
      const { ciphertext } = await wallet.encrypt({
        protocolID: [1, 'demo encrypted details'], keyID: shareId, counterparty: recipientKey,
        plaintext: Array.from(new TextEncoder().encode(JSON.stringify(details))),
      })
      const envelope = {
        network, shareId, senderKey, recipientKey, contentHash: await hashContent(data),
        encryptedMetadata: encode(new Uint8Array(ciphertext)), expiresAt, local: ids.includes('local'),
      }
      signed = { ...envelope, signature: await signShare(wallet, envelope) }
    }
    stage('saving')
    await checkedWallet(senderKey, network)
    const { senderKey: _actor, network: _network, ...payload } = signed
    const { createdAt } = await api<{createdAt:number}>('/shares', {
      ...payload, ciphertext: signed.local ? encode(data) : undefined,
    })
    return { ...signed, createdAt, timestamp: createdAt, status: 'encrypted' }
  }
  return {
    send(stage, approve) {
      return inFlight ??= perform(stage, approve).catch(error => {
        inFlight = undefined
        throw error
      })
    },
  }
}

export async function openFile(token: MedicalToken): Promise<{blob: Blob, metadata: FileMetadata}> {
  if (Date.now() >= token.expiresAt) throw new Error('The requested retention period has ended.')
  await verifyShare(token)
  const wallet = await checkedWallet(token.recipientKey, token.network ?? 'testnet')
  const details = await wallet.decrypt({
    protocolID: [1, 'demo encrypted details'], keyID: token.shareId, counterparty: token.senderKey,
    ciphertext: Utils.toArray(token.encryptedMetadata, 'base64'),
  })
  const metadata = JSON.parse(new TextDecoder().decode(new Uint8Array(details.plaintext)))
  if (!metadata || !Array.isArray(metadata.locations) || metadata.locations.length > 16 ||
      !metadata.locations.every((location: unknown) => typeof location === 'string') ||
      typeof metadata.fileName !== 'string' || !['xray', 'scan', 'report', 'other'].includes(metadata.fileType) ||
      typeof metadata.mimeType !== 'string') throw new Error('Invalid file details.')
  const data = await downloadContent(token, metadata.locations)
  const { plaintext } = await wallet.decrypt({
    protocolID: [1, 'demo encrypted file'], keyID: token.shareId, counterparty: token.senderKey, ciphertext: Array.from(data),
  })
  if (plaintext.length !== metadata.fileSizeBytes) throw new Error('Unexpected file size.')
  const file = new File([new Uint8Array(plaintext)], metadata.fileName, { type: metadata.mimeType })
  await validateFile(file)
  await checkedWallet(token.recipientKey, token.network ?? 'testnet')
  return { blob: file, metadata }
}

export function queryShares(kind: 'inbox' | 'audit', cursor?: string, since?: number) {
  const params = new URLSearchParams({ kind })
  if (cursor) params.set('cursor', cursor)
  if (since !== undefined) params.set('since', String(since))
  return api<Page<MedicalToken>>('/shares?' + params)
}

export function queryFileViews(shareId: string, cursor?: string) {
  return api<Page<ViewEvent>>('/shares/' + encodeURIComponent(shareId) + '/views' +
    (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''))
}

export async function recordView(shareId: string, viewId: string) {
  await request('/shares/' + encodeURIComponent(shareId) + '/views', { viewId })
}

export async function resolveNames(keys: string[]) {
  const unique = [...new Set(keys.filter(Boolean))]
  const names = new Map<string,string>()
  for (let i = 0; i < unique.length; i += 100) {
    const { profiles } = await api<{ profiles: UserProfile[] }>('/identity/resolve', { keys: unique.slice(i, i + 100) })
    for (const profile of profiles) names.set(profile.identityKey, profile.name)
  }
  return names
}

export async function getInboxCount() {
  return (await api<{count:number}>('/shares/count')).count
}

// A refreshed Audit row is a new object for the same share. Cache the signing
// request by wallet session and share ID, even while the wallet prompt is open.
const pending = new WeakMap<WalletClient, Map<string, Promise<string>>>()

async function signProof(wallet: WalletClient, token: MedicalToken) {
  const commitment = await hashContent(new Uint8Array(shareMessage(token)))
  const script = await new PushDrop(wallet).lock(
    [Utils.toArray(commitment, 'utf8')], [1, 'demo file proof'], commitment, 'anyone', true,
  )
  const network = token.network ?? 'testnet'
  if (wallet !== await checkedWallet(token.senderKey, network)) throw new Error('The wallet session has changed.')
  const result = await wallet.createAction({
    description: 'Publish demo commitment on ' + network,
    outputs: [{ lockingScript: script.toHex(), satoshis: 1, outputDescription: 'Demo commitment', basket: 'demo proofs' }],
    options: { returnTXIDOnly: false },
  })
  if (!result.tx) throw new Error('Wallet returned no transaction bytes. Check wallet activity before trying again.')
  return Transaction.fromAtomicBEEF(result.tx).toHex()
}

export async function publishProof(token: MedicalToken): Promise<Proof> {
  const network = token.network ?? 'testnet'
  const wallet = await checkedWallet(token.senderKey, network)
  await verifyShare(token)
  const path = '/shares/' + encodeURIComponent(token.shareId) + '/proof'
  const saved = await api<Proof>(path, {})
  const requests = pending.get(wallet) ?? new Map<string, Promise<string>>()
  if (saved.status !== 'missing') {
    requests.delete(token.shareId)
    return saved
  }
  if (token.proof) throw new Error('The saved proof is unavailable. Check the existing transaction before retrying.')
  pending.set(wallet, requests)
  if (!requests.has(token.shareId)) {
    requests.set(token.shareId, signProof(wallet, token).catch(error => {
      requests.delete(token.shareId)
      throw error
    }))
  }
  const raw = await requests.get(token.shareId)!
  if (wallet !== await checkedWallet(token.senderKey, network)) throw new Error('The wallet session has changed.')
  const proof = await api<Proof>(path, { raw })
  requests.delete(token.shareId)
  return proof
}
