import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { MongoClient, ObjectId } from 'mongodb'
import { createMessageBox } from '../src/app.js'

const mongoURL = process.env.MONGO_TEST_URL
test('only the configured mailbox can be read or acknowledged', { skip: !mongoURL && 'Set MONGO_TEST_URL to enable MongoDB tests' }, async t => {
  const client = await MongoClient.connect(mongoURL!)
  const db = client.db('medical_messagebox_test_' + randomUUID())
  t.after(async () => {
    await db.dropDatabase()
    await client.close()
  })
  const token = randomUUID()
  const recipient = 'synthetic-recipient'
  await assert.rejects(createMessageBox(db, '', recipient))
  const app = await createMessageBox(db, token, recipient)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port
  const post = async (route: string, body: object, credential = token) => fetch(url + '/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + credential },
    body: JSON.stringify(body),
  })

  const message = { recipient, body: 'Synthetic example', messageBox: 'demo' }
  assert.equal((await post('sendMessage', message, randomUUID())).status, 401)
  assert.equal((await post('sendMessage', message)).status, 200)
  assert.equal((await post('listMessages', { recipient: 'other' })).status, 400)
  const [record] = await (await post('listMessages', { recipient })).json()
  assert.equal(record.read, false)
  for (const messageBox of [{ $ne: 'other' }, ['demo'], null, ' ', 'x'.repeat(101)]) {
    assert.equal((await post('listMessages', { recipient, messageBox })).status, 400)
    assert.equal((await post('sendMessage', { ...message, messageBox })).status, 400)
  }
  assert.deepEqual(await (await post('listMessages', { recipient, messageBox: 'other' })).json(), [])
  assert.deepEqual(await (await post('listMessages', { recipient, messageBox: 'demo' })).json(), [record])
  const acknowledge = (messageIds: string[]) => post('acknowledgeMessage', { messageIds })
  const other = await db.collection('messages').insertOne({ recipient: 'other', read: false })
  assert.equal((await acknowledge(['bad-id'])).status, 400)
  assert.equal((await acknowledge([new ObjectId().toHexString()])).status, 404)
  assert.equal((await acknowledge([record._id, other.insertedId.toHexString()])).status, 404)
  assert.equal(await db.collection('messages').countDocuments({ read: true }), 0)
  assert.equal((await acknowledge([record._id])).status, 200)
  assert.equal((await acknowledge([record._id])).status, 200)
  const [updated] = await (await post('listMessages', { recipient })).json()
  assert.equal(updated.read, true)
})
