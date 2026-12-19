import { MongoClient } from 'mongodb'
import { createMessageBox } from './app.js'

async function main() {
  const { MONGO_URL, MESSAGE_BOX_RECIPIENT, SERVICE_TOKEN } = process.env
  if (!MONGO_URL || !MESSAGE_BOX_RECIPIENT || !SERVICE_TOKEN) {
    throw new Error('Set MONGO_URL, MESSAGE_BOX_RECIPIENT and SERVICE_TOKEN')
  }
  const client = new MongoClient(MONGO_URL)
  try {
    const app = await createMessageBox(client.db(process.env.DB_NAME || 'message_box_demo'), SERVICE_TOKEN, MESSAGE_BOX_RECIPIENT)
    app.listen(Number(process.env.PORT || 3003), process.env.HOST || '127.0.0.1')
  } catch (error) {
    await client.close()
    throw error
  }
}

main().catch(() => {
  console.error('MessageBox demo unavailable. Check MONGO_URL, SERVICE_TOKEN and MESSAGE_BOX_RECIPIENT.')
  process.exitCode = 1
})
