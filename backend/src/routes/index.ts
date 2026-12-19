import { Router } from 'express'
import { createIdentityRouter } from './identity.js'
import { createTokenRouter } from './tokens.js'
import { isIdentity } from '../auth.js'
import type { NetworkData, ShareRecord } from './model.js'

export { getShare, setProof, type ShareRecord, type Proof } from './model.js'

export async function createDataRouter(data: NetworkData, verify: (share: ShareRecord) => Promise<void>): Promise<Router> {
  const { profiles, shares, views, content } = data
  await Promise.all([
    profiles.createIndex({ identityKey: 1 }, { unique: true }),
    profiles.createIndex({ role: 1, name: 1, identityKey: 1 }),
    shares.createIndex({ shareId: 1 }, { unique: true }),
    shares.createIndex({ recipientKey: 1, senderKey: 1 }),
    shares.createIndex({ senderKey: 1, recipientKey: 1 }),
    shares.createIndex({ 'proof.txid': 1, 'proof.vout': 1 }, {
      unique: true, partialFilterExpression: { 'proof.txid': { $exists: true } },
    }),
    views.createIndex({ shareId: 1, viewId: 1 }, { unique: true }),
    views.createIndex({ shareId: 1, timestamp: -1, viewId: -1 }),
    content.createIndex({ shareId: 1 }, { unique: true }),
    content.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ])

  const router = Router()
  router.use((_req, res, next) => {
    if (!isIdentity(res.locals.identityKey)) {
      res.status(401).json({ error: 'Connect your wallet to continue.' })
      return
    }
    next()
  })
  router.use('/identity', createIdentityRouter(data))
  router.use('/shares', createTokenRouter(data, verify))
  return router
}
