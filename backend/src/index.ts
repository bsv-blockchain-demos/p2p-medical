import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { MongoClient } from 'mongodb'
import { createApp } from './server.js'

async function start() {
  const mode = process.env.BSV_NETWORK ?? 'both'
  const origin = new URL(process.env.APP_ORIGIN || 'http://localhost:3000')
  if (origin.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) {
    throw new Error('APP_ORIGIN must use HTTPS outside loopback')
  }
  const mongoUrl = process.env.MONGO_URL_FILE
    ? readFileSync(process.env.MONGO_URL_FILE, 'utf8').trim()
    : process.env.MONGO_URL || 'mongodb://127.0.0.1:27017'
  const client = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 8000 })
  try {
    await client.connect()
    const app = await createApp(client.db(process.env.DB_NAME || 'p2p_medical_demo'), origin.origin, mode)
    const server = app.listen(Number(process.env.PORT || 3001), process.env.HOST || '127.0.0.1', () => {
      if (mode !== 'testnet') console.warn('*** MAINNET: real money. BSV_NETWORK=' + mode + ' ***')
      console.log('P2P Medical demo. Synthetic data only. Origin', origin.origin)
    })
    const stop = () => server.close(() => { void client.close() })
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  } catch (error) {
    await client.close()
    throw error
  }
}
start().catch(error => {
  console.error('Demo startup failed. Check network, origin and database configuration.', error.name)
  process.exitCode = 1
})
