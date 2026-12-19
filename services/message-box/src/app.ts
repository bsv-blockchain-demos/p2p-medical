import { timingSafeEqual } from 'node:crypto'
import express, { type ErrorRequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { ObjectId, type Db } from 'mongodb'

function validMailbox(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 100 && value.trim().length > 0
}

// This standalone demo serves one operator and one configured recipient.
export async function createMessageBox(db: Db, token: string, recipient: string) {
  if (!/^\S{32,256}$/.test(token) || !recipient.trim() || recipient.length > 128) {
    throw new Error('Configure SERVICE_TOKEN and MESSAGE_BOX_RECIPIENT for the standalone demo')
  }

  const messages = db.collection('messages')
  await messages.createIndex({ recipient: 1, messageBox: 1, createdAt: -1 })
  await messages.createIndex({ recipient: 1, read: 1 })

  const app = express()
  app.disable('x-powered-by')
  app.get('/health', (_req, res) => { res.json({ status: 'ok', service: 'message-box' }) })
  app.use(rateLimit({ windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false }))
  const expected = Buffer.from('Bearer ' + token)
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const supplied = Buffer.from(req.get('authorization') || '')
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.status(401).json({ error: 'Operator authentication required' })
      return
    }
    next()
  })
  app.use(express.json({ limit: '64kb', inflate: false }))

  app.post('/sendMessage', async (req, res) => {
    const { messageBox, body } = req.body ?? {}
    if (req.body?.recipient !== recipient || !validMailbox(messageBox) || typeof body !== 'string' || !body) {
      res.status(400).json({ error: 'Provide the configured recipient, a message box and a string body' })
      return
    }
    await messages.insertOne({ recipient, messageBox, body, read: false, createdAt: new Date() })
    res.json({ status: 'sent' })
  })

  app.post('/listMessages', async (req, res) => {
    const { messageBox } = req.body ?? {}
    if (req.body?.recipient !== recipient || (messageBox !== undefined && !validMailbox(messageBox))) {
      res.status(400).json({ error: 'Provide the configured recipient and an optional message box' })
      return
    }
    const filter = messageBox === undefined ? { recipient } : { recipient, messageBox: { $eq: messageBox } }
    res.json(await messages.find(filter).sort({ createdAt: -1 }).limit(100).toArray())
  })

  app.post('/acknowledgeMessage', async (req, res) => {
    const ids = req.body?.messageIds
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 ||
        !ids.every(id => typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id))) {
      res.status(400).json({ error: 'Provide 1 to 100 valid message IDs' })
      return
    }
    const uniqueIds = [...new Set(ids.map(id => id.toLowerCase()))].map(id => new ObjectId(id))
    const filter = { recipient, _id: { $in: uniqueIds } }
    if (await messages.countDocuments(filter) !== uniqueIds.length) {
      res.status(404).json({ error: 'Message not found' })
      return
    }
    const result = await messages.updateMany(filter, { $set: { read: true } })
    if (result.matchedCount !== uniqueIds.length) {
      res.status(409).json({ error: 'Messages changed during acknowledgement' })
      return
    }
    res.json({ status: 'acknowledged', count: result.matchedCount })
  })

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error.status >= 400 && error.status < 500) {
      res.status(error.status).json({ error: 'Invalid request body' })
      return
    }
    res.status(500).json({ error: 'Message operation failed' })
  }
  app.use(handleError)
  return app
}
