import { Router } from 'express'
import { MongoServerError } from 'mongodb'
import { isIdentity } from '../auth.js'
import { onlyFields, type NetworkData } from './model.js'

function validName(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 2 && value.length <= 80 &&
    value === value.trim() && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)
}

export function createIdentityRouter({ profiles, shares }: NetworkData) {
  const router = Router()
  const projection = { _id: 0, identityKey: 1, name: 1, role: 1 }

  router.post('/register', async (req, res) => {
    const identityKey = res.locals.identityKey as string
    const body: unknown = req.body
    if (!onlyFields(body, ['name', 'role']) || !validName(body.name) ||
        (body.role !== 'patient' && body.role !== 'doctor')) {
      res.status(400).json({ error: 'Choose a role and enter a display name of 2 to 80 characters.' })
      return
    }
    const { name, role } = body
    try {
      // Matching the role in the upsert keeps concurrent registrations on one role.
      await profiles.updateOne(
        { identityKey: { $eq: identityKey }, role: { $eq: role } },
        { $set: { name } },
        { upsert: true },
      )
      res.json({ status: 'ok', identityKey, name, role })
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== 11000) throw error
      res.status(409).json({ error: 'This wallet already has a different role. Reset its profile first.' })
    }
  })

  router.get('/profile', async (req, res) => {
    if (!onlyFields(req.query, [])) {
      res.status(400).json({ error: 'The profile belongs to the connected wallet.' })
      return
    }
    res.json(await profiles.findOne({ identityKey: res.locals.identityKey }, { projection }))
  })

  router.delete('/profile', async (req, res) => {
    if (!onlyFields(req.query, []) || (req.body !== undefined && !onlyFields(req.body, []))) {
      res.status(400).json({ error: 'Only your own profile can be reset.' })
      return
    }
    await profiles.deleteOne({ identityKey: res.locals.identityKey })
    res.json({ status: 'ok' })
  })

  router.get('/search', async (req, res) => {
    const query = req.query.q
    if (!onlyFields(req.query, ['q', 'role']) || !validName(query) ||
        (req.query.role !== undefined && req.query.role !== 'doctor')) {
      res.status(400).json({ error: 'Search for a doctor by name or public key.' })
      return
    }
    const key = query.toLowerCase()
    const self = res.locals.identityKey as string
    const filter = isIdentity(key)
      ? { identityKey: { $eq: key, $ne: self } }
      : { identityKey: { $ne: self }, name: new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }
    const matches = await profiles.find({ role: 'doctor', ...filter }, { projection, maxTimeMS: 2000 })
      .sort({ name: 1, identityKey: 1 }).limit(25).toArray()
    res.json(matches.map(({ identityKey, name, role }) => ({ publicKey: identityKey, name, role })))
  })

  router.post('/resolve', async (req, res) => {
    const body: unknown = req.body
    if (!onlyFields(body, ['keys']) || !Array.isArray(body.keys) ||
        body.keys.length > 100 || !body.keys.every(isIdentity)) {
      res.status(400).json({ error: 'Supply up to 100 public keys.' })
      return
    }
    const keys: string[] = [...new Set(body.keys)]
    const self = res.locals.identityKey as string
    const [senders, recipients] = await Promise.all([
      shares.distinct('senderKey', { recipientKey: self, senderKey: { $in: keys } }),
      shares.distinct('recipientKey', { senderKey: self, recipientKey: { $in: keys } }),
    ])
    const contacts = await profiles.find({
      identityKey: { $in: keys },
      $or: [{ role: 'doctor' }, { identityKey: { $in: [self, ...senders, ...recipients] } }],
    }, { projection }).toArray()
    res.json({ profiles: contacts })
  })

  return router
}
