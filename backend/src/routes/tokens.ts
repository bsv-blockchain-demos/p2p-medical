import { createHash } from 'node:crypto'
import { Router } from 'express'
import { Binary, type Document } from 'mongodb'
import { isIdentity, shareMessage } from '../auth.js'
import type { Network } from '../networks.js'
import { getShare, isId, onlyFields, type NetworkData, type ShareRecord } from './model.js'

const PAGE_SIZE = 25
const MAX_CIPHERTEXT = 10 * 1024 * 1024 + 256
const SHARE_FIELDS = ['shareId', 'recipientKey', 'contentHash', 'encryptedMetadata', 'signature', 'expiresAt', 'local', 'ciphertext']

function decodeBase64(value: unknown, maxBytes: number): Buffer | null {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(maxBytes / 3) * 4) return null
  const bytes = Buffer.from(value, 'base64')
  return bytes.length <= maxBytes && bytes.toString('base64') === value ? bytes : null
}

function parseShare(body: unknown, senderKey: string, network: Network) {
  if (!onlyFields(body, SHARE_FIELDS)) return null
  const { shareId, recipientKey, contentHash, encryptedMetadata, signature, expiresAt, local } = body
  const createdAt = Date.now()
  const limit = new Date(createdAt)
  limit.setUTCFullYear(limit.getUTCFullYear() + 10)
  if (!isId(shareId) || !isIdentity(recipientKey) || recipientKey === senderKey ||
      typeof contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(contentHash) ||
      typeof encryptedMetadata !== 'string' || !decodeBase64(encryptedMetadata, 32 * 1024) ||
      typeof signature !== 'string' || !/^30(?:[0-9a-f]{2}){7,71}$/.test(signature) ||
      typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) ||
      expiresAt <= createdAt || expiresAt > limit.getTime() + 86_400_000 ||
      typeof local !== 'boolean' || local !== Object.hasOwn(body, 'ciphertext')) return null

  const bytes = local ? decodeBase64(body.ciphertext, MAX_CIPHERTEXT) : null
  if (local && (!bytes || createHash('sha256').update(bytes).digest('hex') !== contentHash)) return null

  const record: ShareRecord = {
    network, shareId, senderKey, recipientKey, contentHash, encryptedMetadata, signature, createdAt, expiresAt, local,
  }
  return { record, bytes }
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,16}$/.test(value) && Number.isSafeInteger(Number(value))
}

// An ID breaks ties when several events arrive in the same millisecond.
function pageAfter(cursor: unknown, key: 'shareId' | 'viewId') {
  if (cursor === undefined) return {}
  if (typeof cursor !== 'string') return null
  const [time, id, ...extra] = cursor.split('.')
  if (extra.length || !validTime(time) || !isId(id)) return null
  const timestamp = Number(time)
  return { $or: [{ timestamp: { $lt: timestamp } }, { timestamp, [key]: { $lt: id } }] }
}

function page<T extends { timestamp: number }>(rows: T[], key: keyof T) {
  const items = rows.slice(0, PAGE_SIZE)
  const last = items[PAGE_SIZE - 1]
  return {
    items,
    nextCursor: rows.length > PAGE_SIZE ? `${last.timestamp}.${last[key]}` : undefined,
  }
}

export function createTokenRouter(data: NetworkData, verify: (share: ShareRecord) => Promise<void>) {
  const router = Router()
  const { network, profiles, shares, content, views } = data

  router.post('/', async (req, res) => {
    const input = parseShare(req.body, res.locals.identityKey, network)
    if (!input) {
      res.status(400).json({ error: 'Invalid share details, file contents or expiry.' })
      return
    }
    const { record, bytes } = input
    const { shareId, senderKey, recipientKey, contentHash, expiresAt } = record
    try {
      await verify(record)
    } catch {
      res.status(400).json({ error: 'The wallet signature could not be verified.' })
      return
    }

    // Only the first insert sets the timestamp. An exact retry has no side effects.
    let saved = await shares.findOne({ shareId })
    if (!saved) {
      const [sender, doctor] = await Promise.all([
        profiles.findOne({ identityKey: { $eq: senderKey } }, { projection: { _id: 1 } }),
        profiles.findOne({ identityKey: { $eq: recipientKey }, role: 'doctor' }, { projection: { _id: 1 } }),
      ])
      if (!sender || !doctor) {
        res.status(400).json({ error: 'Choose a registered demo doctor and use a registered sender profile.' })
        return
      }

      // Stage ciphertext before publishing. Only the authorised share makes it readable.
      // A retry can reuse staged bytes, and TTL also cleans up abandoned content.
      if (bytes) {
        const stored = await content.findOneAndUpdate(
          { shareId },
          { $setOnInsert: { senderKey, contentHash, expiresAt: new Date(expiresAt), ciphertext: new Binary(bytes) } },
          { upsert: true, returnDocument: 'after', projection: { ciphertext: 0 } },
        )
        if (!stored || stored.senderKey !== senderKey || stored.contentHash !== contentHash ||
            stored.expiresAt.getTime() !== expiresAt) {
          res.status(409).json({ error: 'This share ID is already in use.' })
          return
        }
      }
      saved = await shares.findOneAndUpdate(
        { shareId }, { $setOnInsert: record }, { upsert: true, returnDocument: 'after' },
      )
    }
    if (!saved || saved.signature !== record.signature || shareMessage(saved) !== shareMessage(record)) {
      res.status(409).json({ error: 'This share ID is already in use.' })
      return
    }
    res.json({ status: 'ok', shareId, createdAt: saved.createdAt })
  })

  // A single view insert is both the audit event and the transition from unread.
  // Derive the current state from the newest event on standalone MongoDB as well.
  const latestView = {
    $lookup: {
      from: views.collectionName, localField: 'shareId', foreignField: 'shareId', as: 'latest',
      pipeline: [{ $sort: { timestamp: -1, viewId: -1 } }, { $limit: 1 }, { $project: { timestamp: 1 } }],
    },
  }

  function unread(actor: string) {
    return [
      { $match: { recipientKey: actor, expiresAt: { $gt: Date.now() } } },
      latestView,
      { $match: { 'latest.0': { $exists: false } } },
    ]
  }

  router.get('/count', async (_req, res) => {
    const [row] = await shares.aggregate([
      ...unread(res.locals.identityKey), { $count: 'count' },
    ], { maxTimeMS: 5000 }).toArray()
    res.json({ count: row?.count ?? 0 })
  })

  router.get('/', async (req, res) => {
    const { kind, cursor, since = '0' } = req.query
    const after = pageAfter(cursor, 'shareId')
    if (!onlyFields(req.query, ['kind', 'cursor', 'since']) || (kind !== 'inbox' && kind !== 'audit') ||
        !after || !validTime(since)) {
      res.status(400).json({ error: 'Choose an inbox or audit query with a valid date and cursor.' })
      return
    }
    const actor = res.locals.identityKey as string
    const scope: Document[] = kind === 'inbox' ? unread(actor) : [
      { $match: { $or: [{ senderKey: actor }, { recipientKey: actor }] } },
      latestView,
    ]
    const rows = await shares.aggregate<ShareRecord & { timestamp: number }>([
      ...scope,
      { $set: {
        network,
        timestamp: { $ifNull: [{ $first: '$latest.timestamp' }, '$createdAt'] },
        status: { $cond: [{ $gt: [{ $size: '$latest' }, 0] }, 'decrypted', 'encrypted'] },
      } },
      { $match: { timestamp: { $gte: Number(since) }, ...after } },
      { $sort: { timestamp: -1, shareId: -1 } },
      { $limit: PAGE_SIZE + 1 },
      { $project: { _id: 0, latest: 0 } },
    ], { maxTimeMS: 5000 }).toArray()
    res.json(page(rows, 'shareId'))
  })

  router.get('/:shareId/content', async (req, res) => {
    const share = await getShare(data, req.params.shareId, res.locals.identityKey)
    if (!share?.local) {
      res.status(404).json({ error: 'File unavailable.' })
      return
    }
    // MongoDB TTL deletion is asynchronous, so also enforce expiry on every read.
    if (share.expiresAt <= Date.now()) {
      res.status(410).json({ error: 'The local copy has expired.' })
      return
    }
    const file = await content.findOne({
      shareId: share.shareId, senderKey: share.senderKey, contentHash: share.contentHash,
      expiresAt: new Date(share.expiresAt),
    })
    if (!file) {
      res.status(404).json({ error: 'File unavailable.' })
      return
    }
    res.set('Cache-Control', 'no-store').type('application/octet-stream').send(Buffer.from(file.ciphertext.value()))
  })

  router.post('/:shareId/views', async (req, res) => {
    const actor = res.locals.identityKey as string
    const { shareId } = req.params
    const body: unknown = req.body
    if (!onlyFields(body, ['viewId']) || !isId(body.viewId)) {
      res.status(400).json({ error: 'Supply a valid view ID.' })
      return
    }
    const share = await getShare(data, shareId, actor)
    if (!share || share.recipientKey !== actor) {
      res.status(404).json({ error: 'Share unavailable.' })
      return
    }
    const event = await views.findOneAndUpdate(
      { shareId, viewId: body.viewId },
      { $setOnInsert: { accessedBy: actor, timestamp: Date.now() } },
      { upsert: true, returnDocument: 'after' },
    )
    if (!event) throw new Error('Failed to record view')
    res.json({ status: 'ok', accessedBy: event.accessedBy, timestamp: event.timestamp })
  })

  router.get('/:shareId/views', async (req, res) => {
    const { shareId } = req.params
    const after = pageAfter(req.query.cursor, 'viewId')
    if (!after || !onlyFields(req.query, ['cursor'])) {
      res.status(400).json({ error: 'Invalid view query.' })
      return
    }
    const share = await getShare(data, shareId, res.locals.identityKey)
    if (!share) {
      res.status(404).json({ error: 'Share unavailable.' })
      return
    }
    const rows = await views.find({ shareId, ...after })
      .sort({ timestamp: -1, viewId: -1 }).limit(PAGE_SIZE + 1).toArray()
    const { items, nextCursor } = page(rows, 'viewId')
    res.json({
      items: items.map(({ timestamp, accessedBy }) => ({ timestamp, accessedBy })),
      nextCursor,
    })
  })

  return router
}
