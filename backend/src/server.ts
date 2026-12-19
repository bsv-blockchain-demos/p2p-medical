import express, { type ErrorRequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import type { Db } from 'mongodb'
import { authRouter, verifyShare } from './auth.js'
import { createDataRouter } from './routes/index.js'
import { proofRouter } from './proof.js'
import { collections } from './routes/model.js'
import { networkConfig } from './networks.js'

export async function createApp(db: Db, origin: string, mode = process.env.BSV_NETWORK ?? 'both') {
  const app = express()
  const config = networkConfig(mode)
  const networks = config.map(item => item.network)
  const allowed = new Set([origin])
  const local = new URL(origin)
  if (['localhost', '127.0.0.1'].includes(local.hostname)) {
    local.hostname = local.hostname === 'localhost' ? '127.0.0.1' : 'localhost'
    allowed.add(local.origin)
  }
  app.disable('x-powered-by')
  app.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    next()
  })
  app.get('/api/health', async (_req, res) => {
    await db.command({ ping: 1 }, { timeoutMS: 2500 })
    res.json({ status: 'ok', demo: true, network: mode, networks })
  })
  app.use('/api', (req, res, next) => {
    const from = req.get('origin')
    if ((from && !allowed.has(from)) || req.get('sec-fetch-site') === 'cross-site') {
      return void res.status(403).json({ error: 'Use the configured demo origin.' })
    }
    next()
  })
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false }))
  app.use('/api', (req, res, next) => {
    const requested = req.get('X-BSV-Network') ?? 'testnet'
    const selected = networks.find(network => network === requested)
    if (!selected) {
      return void res.status(400).json({ error: 'Choose an available network. This demo supports ' + networks.join(' and ') + '.' })
    }
    res.locals.network = selected
    next()
  })
  for (const { network, broadcaster } of config) {
    const router = express.Router()
    const data = collections(db, network)
    // Skip other networks before reading credentials or parsing request bodies.
    router.use((_req, res, next) => {
      if (res.locals.network !== network) return next('router')
      next()
    })
    router.use(await authRouter(data, origin))
    // Parse large payloads only on authenticated upload routes.
    router.post('/shares', rateLimit({ windowMs: 60_000, limit: 12 }), express.json({ limit: '15mb', inflate: false }))
    router.use(proofRouter(data, broadcaster))
    router.use(express.json({ limit: '64kb', inflate: false }), await createDataRouter(data, verifyShare))
    app.use('/api', router)
  }
  app.use((_req, res) => res.status(404).json({ error: 'Unknown route' }))
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = [400, 413, 415].includes(err.status) ? err.status : 500
    if (status === 500) console.error('Demo API request failed', err.name)
    res.status(status).json({ error: status === 500 ? 'Service unavailable. Try again.' : 'Invalid request or size limit exceeded.' })
  }
  app.use(errors)
  return app
}
