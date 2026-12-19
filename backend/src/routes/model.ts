import type { Binary, Db } from 'mongodb'
import { isIdentity } from '../auth.js'
import type { Network } from '../networks.js'

export interface Profile {
  identityKey: string
  name: string
  role: 'patient' | 'doctor'
}

export interface Proof {
  txid: string
  vout: number
  status: string
}

export interface ShareRecord {
  network?: Network // Existing testnet records predate network selection.
  shareId: string
  senderKey: string
  recipientKey: string
  contentHash: string
  encryptedMetadata: string
  signature: string
  local: boolean
  createdAt: number
  expiresAt: number
  proof?: Proof
}

interface View {
  shareId: string
  viewId: string
  accessedBy: string
  timestamp: number
}

interface Content {
  shareId: string
  senderKey: string
  contentHash: string
  expiresAt: Date
  ciphertext: Binary
}

interface Credential {
  _id: string
  identityKey: string
  expiresAt: Date
}

interface Submission { _id: string, txid: string, vout: number, raw: string }

// Keep existing testnet data in place. Each router gets one fixed set of collections
// so an identity or share ID on one network cannot select a record on the other.
export function collections(db: Db, network: Network) {
  const prefix = network === 'testnet' ? 'demo_' : 'demo_mainnet_'
  return {
    network,
    challenges: db.collection<Credential & { origin: string }>(prefix + 'auth_challenges'),
    sessions: db.collection<Credential>(prefix + 'auth_sessions'),
    profiles: db.collection<Profile>(prefix + 'profiles'),
    shares: db.collection<ShareRecord>(prefix + 'shares'),
    views: db.collection<View>(prefix + 'views'),
    content: db.collection<Content>(prefix + 'content'),
    submissions: db.collection<Submission>('demo_' + network + '_proofs'),
  }
}

export type NetworkData = ReturnType<typeof collections>

export function isId(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
}

export function onlyFields(value: unknown, allowed: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(field => allowed.includes(field))
}

export async function getShare({ shares }: NetworkData, shareId: string, actor: string): Promise<ShareRecord | null> {
  if (!isId(shareId) || !isIdentity(actor)) return null
  return shares.findOne(
    { shareId, $or: [{ senderKey: actor }, { recipientKey: actor }] },
    { projection: { _id: 0 } },
  )
}

export async function setProof({ shares }: NetworkData, shareId: string, proof: Proof): Promise<void> {
  const result = await shares.updateOne({
    shareId,
    $or: [
      { proof: { $exists: false } },
      { 'proof.txid': proof.txid, 'proof.vout': proof.vout, 'proof.status': { $ne: 'confirmed' } },
    ],
  }, { $set: { proof } })
  if (!result.matchedCount) {
    // A slower status poll for the same output must not undo a confirmation.
    const confirmed = await shares.findOne({
      shareId, 'proof.txid': proof.txid, 'proof.vout': proof.vout, 'proof.status': 'confirmed',
    }, { projection: { _id: 1 } })
    if (!confirmed) throw new Error('Proof conflict')
  }
}
