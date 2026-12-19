import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { test } from 'node:test'
import express from 'express'
import { MongoClient } from 'mongodb'
import { createDataRouter, getShare, setProof, type ShareRecord } from '../src/routes/index.js'
import { collections } from '../src/routes/model.js'

// Public fixture identities. Authentication and signatures are tested separately.
const patient = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'
const doctor = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5'
const other = '0379be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'
const signature = '3006020101020101'
const bytes = Buffer.from('Synthetic ciphertext')
function fixture(local = true) {
  return {
    shareId: randomUUID(), recipientKey: doctor, signature, local,
    expiresAt: Date.now() + 86_400_000,
    encryptedMetadata: Buffer.from('Synthetic envelope').toString('base64'),
    contentHash: createHash('sha256').update(bytes).digest('hex'),
    ...(local ? { ciphertext: bytes.toString('base64') } : {}),
  }
}

const url = process.env.MONGO_TEST_URL
test('Authenticated data API on standalone MongoDB', {
  skip: url ? false : 'Set MONGO_TEST_URL to run the MongoDB integration tests.',
}, async t => {
  const client = await MongoClient.connect(url!, { serverSelectionTimeoutMS: 5000 })
  const db = client.db(`demo_test_${randomUUID()}`)
  t.after(async () => {
    try { await db.dropDatabase() } finally { await client.close() }
  })
  const data = collections(db, 'testnet')
  const app = express()
  app.use(express.json({ limit: '15mb' }))
  app.use((req, res, next) => {
    res.locals.identityKey = req.get('x-test-actor')
    next()
  })
  app.use(await createDataRouter(data, async record => {
    if (record.signature !== signature) throw new Error('Invalid signature')
  }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close() })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = `http://127.0.0.1:${address.port}`

  async function request(actor: string, path: string, body?: object, expected = 200, method = body ? 'POST' : 'GET') {
    const response = await fetch(base + path, {
      method, headers: { 'x-test-actor': actor, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    assert.equal(response.status, expected, `${method} ${path}`)
    if (response.headers.get('content-type') === 'application/octet-stream') {
      return Buffer.from(await response.arrayBuffer())
    }
    const data = await response.json()
    if (expected >= 400) assert.equal(typeof data.error, 'string')
    return data
  }
  const registered = { role: 'doctor', name: 'Demo Doctor' }
  await request(patient, '/identity/register', { name: 'Demo Patient', role: 'patient' })
  await request(doctor, '/identity/register', registered)
  await request(other, '/identity/register', { name: 'Demo Other', role: 'patient' })

  await t.test('only the authenticated wallet can read, change and reset its own profile', async () => {
    await request('', '/identity/profile', undefined, 401)
    await request('02' + 'f'.repeat(64), '/identity/register', registered, 401)
    await request(patient, '/identity/register', { ...registered, identityKey: doctor }, 400)
    for (const role of [{ $ne: 'doctor' }, ['patient'], null]) {
      await request(patient, '/identity/register', { name: 'Other name', role }, 400)
    }
    assert.deepEqual(await request(patient, '/identity/profile'), { identityKey: patient, name: 'Demo Patient', role: 'patient' })
    await request(patient, '/identity/register', registered, 409)
    await request(patient, '/identity/profile?key=' + doctor, undefined, 400)
    await request(patient, '/identity/profile', { identityKey: doctor }, 400, 'DELETE')
    assert.deepEqual(await request(doctor, '/identity/profile'), { ...registered, identityKey: doctor })
    await request(other, '/identity/profile', undefined, 200, 'DELETE')
    assert.equal(await request(other, '/identity/profile'), null)
    await request(other, '/identity/register', { name: 'Demo Other', role: 'patient' })
  })

  await t.test('the directory only returns doctors and limits name resolution to contacts', async () => {
    const result = [{ publicKey: doctor, ...registered }]
    assert.deepEqual(await request(patient, '/identity/search?q=Demo'), result)
    assert.deepEqual(await request(patient, '/identity/search?q=' + doctor), result)
    assert.deepEqual(await request(patient, '/identity/search?q=..'), [])
    assert.deepEqual(await request(doctor, '/identity/search?q=Demo'), [])
    assert.deepEqual(await request(doctor, '/identity/resolve', { keys: [patient, other] }), { profiles: [] })
    await request(patient, '/identity/search?q=Demo&role=patient', undefined, 400)
    await request(patient, '/identity/resolve', { keys: Array(101).fill(doctor) }, 400)
  })

  await t.test('rejects invalid destinations and malformed, unsigned or inconsistent envelopes', async () => {
    for (const change of [
      { network: 'mainnet' }, { recipientKey: patient }, { recipientKey: other }, { senderKey: other }, { shareId: 'bad' },
      { recipientKey: { $eq: doctor } }, { recipientKey: [doctor] }, { recipientKey: null },
      { signature: '3006020101020102' }, { encryptedMetadata: 'broken' }, { metadata: { name: 'Demo' } },
      { contentHash: 'f'.repeat(64) }, { ciphertext: '' }, { ciphertext: 'not base64' },
      { expiresAt: Date.now() - 1 }, { expiresAt: Number.MAX_SAFE_INTEGER }, { local: false },
      { encryptedMetadata: Buffer.alloc(32 * 1024 + 1).toString('base64') },
    ]) await request(patient, '/shares', { ...fixture(), ...change }, 400)
    await request(doctor, '/shares', fixture(), 400)
    await request(patient, '/shares', { ...fixture(false), local: true }, 400)
    await request(patient, '/shares', undefined, 400)
    await request(patient, '/shares?kind=inbox&recipientKey=' + doctor, undefined, 400)
    await request(patient, '/shares?kind=audit&cursor=invalid', undefined, 400)
    assert.deepEqual(await request(doctor, '/shares/count'), { count: 0 })
    assert.equal(await data.content.countDocuments(), 0)
  })

  await t.test('concurrent retries publish a single immutable share visible only to participants', async () => {
    const upload = fixture()
    const send = () => request(patient, '/shares', upload)
    const results = await Promise.all(Array.from({ length: 4 }, send))
    assert.ok(results.every(item => item.createdAt === results[0].createdAt))
    const path = '/shares/' + upload.shareId
    const { items } = await request(doctor, '/shares?kind=inbox')
    assert.equal(items.length, 1)
    assert.equal(items[0].status, 'encrypted')
    assert.equal(items[0].network, 'testnet')
    assert.equal(items[0].senderKey, patient)
    assert.equal(items[0].recipientKey, doctor)
    assert.equal(items[0].ciphertext, undefined)
    assert.equal(items[0]._id, undefined)
    assert.deepEqual(await request(doctor, '/shares/count'), { count: 1 })
    assert.deepEqual(await request(patient, path + '/content'), bytes)
    assert.deepEqual(await request(doctor, path + '/content'), bytes)
    assert.equal((await request(doctor, '/identity/resolve', { keys: [patient, other] })).profiles.length, 1)
    assert.equal(await getShare(data, upload.shareId, other), null)
    await request(other, path + '/content', undefined, 404)
    await request(other, path + '/views', undefined, 404)
    await request(other, path + '/views', { viewId: randomUUID() }, 404)
    await request(patient, path + '/views', { viewId: randomUUID() }, 404)
    await request(doctor, path + '/views', { viewId: randomUUID(), accessedBy: other }, 400)
    assert.deepEqual((await request(other, '/shares?kind=audit')).items, [])

    const view = { viewId: randomUUID() }
    const open = () => request(doctor, path + '/views', view)
    const [first, second] = await Promise.all([open(), open()])
    assert.deepEqual(first, second)
    assert.equal(first.accessedBy, doctor)
    assert.deepEqual(await send(), results[0])
    await request(patient, '/shares', { ...upload, expiresAt: upload.expiresAt + 1 }, 409)
    assert.deepEqual((await request(patient, path + '/views')).items, [
      { accessedBy: doctor, timestamp: first.timestamp },
    ])
    assert.deepEqual(await request(doctor, '/shares/count'), { count: 0 })
    assert.deepEqual((await request(doctor, '/shares?kind=inbox')).items, [])
    const audit = await request(patient, '/shares?kind=audit&since=' + first.timestamp)
    assert.equal(audit.items.length, 1)
    assert.equal(audit.items[0].status, 'decrypted')
    assert.equal(audit.items[0].timestamp, first.timestamp)

    const proof = { vout: 3, txid: 'a'.repeat(64), status: 'pending' }
    await setProof(data, upload.shareId, proof)
    await setProof(data, upload.shareId, { ...proof, status: 'confirmed' })
    await setProof(data, upload.shareId, proof)
    assert.equal((await getShare(data, upload.shareId, patient))?.proof?.status, 'confirmed')
    await assert.rejects(setProof(data, upload.shareId, { ...proof, vout: 4 }), /conflict/)
    await assert.rejects(setProof(data, upload.shareId, { ...proof, txid: 'b'.repeat(64) }), /conflict/)
  })

  await t.test('expired local files are unavailable even before the TTL sweep', async () => {
    const upload = fixture()
    await request(patient, '/shares', upload)
    await data.shares.updateOne({ shareId: upload.shareId }, { $set: { expiresAt: Date.now() - 1 } })
    await request(doctor, '/shares/' + upload.shareId + '/content', undefined, 410)
    assert.deepEqual(await request(doctor, '/shares/count'), { count: 0 })
  })

  await t.test('share and view cursors use stable IDs to break timestamp ties', async () => {
    const createdAt = Date.now()
    const rows: ShareRecord[] = Array.from({ length: 27 }, () => ({ ...fixture(false), senderKey: patient, createdAt }))
    const { shares, views } = data
    await shares.insertMany(rows)
    const page = await request(doctor, '/shares?kind=inbox')
    assert.equal(page.items.length, 25)
    assert.equal(page.items[0].network, 'testnet')
    const next = await request(doctor, '/shares?kind=inbox&cursor=' + page.nextCursor)
    assert.equal(next.items.length, 2)
    assert.equal(next.nextCursor, undefined)
    const ids = [...page.items, ...next.items].map(row => row.shareId)
    assert.deepEqual(new Set(ids), new Set(rows.map(row => row.shareId)))

    const shareId = rows[0].shareId
    await request(doctor, '/shares/' + shareId + '/content', undefined, 404)
    await views.insertMany(rows.map(() => ({
      shareId, viewId: randomUUID(), accessedBy: doctor, timestamp: createdAt + 1,
    })))
    const path = '/shares/' + shareId + '/views'
    const history = await request(patient, path)
    assert.equal(history.items.length, 25)
    assert.equal((await request(doctor, path + '?cursor=' + history.nextCursor)).items.length, 2)
    assert.equal((await request(doctor, '/shares?kind=audit&since=' + (createdAt + 1))).items.length, 1)
  })
})
