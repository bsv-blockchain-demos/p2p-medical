import { createHash, randomBytes } from 'node:crypto'
import { ProtoWallet, PublicKey } from '@bsv/sdk'
import { Router, json } from 'express'
import { rateLimit } from 'express-rate-limit'
import type { NetworkData, ShareRecord } from './routes/model.js'

const nonce = () => randomBytes(32).toString('hex')
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const verifier = new ProtoWallet('anyone')
const sessionDuration = 30 * 60_000

export function isIdentity(value: unknown): value is string {
  if (typeof value !== 'string' || !/^0[23][a-f0-9]{64}$/.test(value)) return false
  try {
    const key = PublicKey.fromString(value)
    return key.validate() && key.toString() === value
  } catch {
    return false
  }
}

export async function verifySignature(identityKey: string, protocol: string, keyID: string, message: string, signature: string) {
  if (!isIdentity(identityKey) || typeof signature !== 'string' || !/^(?:[a-f0-9]{2}){8,72}$/.test(signature)) {
    throw new Error('Invalid signature format')
  }
  const result = await verifier.verifySignature({
    protocolID: [1, protocol], keyID, counterparty: identityKey,
    data: [...Buffer.from(message)], signature: [...Buffer.from(signature, 'hex')],
  })
  if (!result.valid) throw new Error('Invalid signature')
}

export function shareMessage(s: ShareRecord) {
  const domain = s.network === 'mainnet' ? ['share-v2', 'mainnet'] : ['share-v1']
  return JSON.stringify([...domain, s.shareId, s.senderKey, s.recipientKey, s.contentHash,
    s.encryptedMetadata, s.expiresAt, s.local])
}

export async function verifyShare(s: ShareRecord) {
  await verifySignature(s.senderKey, 'demo file signature', s.shareId, shareMessage(s), s.signature)
}

export async function authRouter({ network, challenges, sessions }: NetworkData, origin: string) {
  await Promise.all([challenges, sessions].map(col => col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })))
  const router = Router()
  const loginLimit = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false })
  const small = json({ limit: '2kb', inflate: false })

  router.post('/auth/challenge', loginLimit, small, async (req, res) => {
    const key = req.body?.identityKey
    if (!isIdentity(key)) return void res.status(400).json({ error: 'Invalid wallet identity' })
    const challenge = nonce()
    const audience = req.get('origin') || origin
    await challenges.insertOne({ _id: challenge, origin: audience, identityKey: key, expiresAt: new Date(Date.now() + 120_000) })
    res.json({ challenge, origin: audience, network })
  })

  router.post('/auth/verify', loginLimit, small, async (req, res) => {
    const { challenge, signature } = req.body ?? {}
    if (typeof challenge !== 'string' || !/^[a-f0-9]{64}$/.test(challenge)) {
      return void res.status(400).json({ error: 'Invalid challenge' })
    }
    // Consume in a single operation, even when signature verification fails.
    const pending = await challenges.findOneAndDelete({ _id: challenge, expiresAt: { $gt: new Date() } })
    if (!pending || pending.origin !== (req.get('origin') || origin)) return void res.status(401).json({ error: 'Sign-in expired. Connect again.' })
    const { identityKey } = pending
    try {
      const message = JSON.stringify(['demo-login-v1', pending.origin, network, identityKey, challenge])
      await verifySignature(identityKey, 'demo wallet login', challenge, message, signature)
    } catch {
      return void res.status(401).json({ error: 'Wallet signature was not accepted.' })
    }
    const token = nonce()
    const expiresAt = new Date(Date.now() + sessionDuration)
    await sessions.insertOne({ _id: digest(token), identityKey, expiresAt })
    res.json({ token, network, expiresAt: expiresAt.getTime() })
  })

  router.use(async (req, res, next) => {
    const match = /^Bearer ([a-f0-9]{64})$/.exec(req.get('authorization') ?? '')
    const session = match && await sessions.findOne({ _id: digest(match[1]), expiresAt: { $gt: new Date() } })
    if (!session) return void res.status(401).json({ error: 'Session expired. Reconnect your wallet.' })
    res.locals.identityKey = session.identityKey
    res.locals.sessionId = session._id
    next()
  })

  router.post('/auth/logout', async (_req, res) => {
    await sessions.deleteOne({ _id: res.locals.sessionId })
    res.sendStatus(204)
  })
  return router
}
