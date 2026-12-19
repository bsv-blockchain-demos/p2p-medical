import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { MongoClient } from 'mongodb'
import { LockingScript, ProtoWallet, PushDrop, Transaction, UnlockingScript, PrivateKey, type WalletInterface } from '@bsv/sdk'
import { createApp } from '../src/server.js'
import { broadcastStatus, commitment, decodeProof } from '../src/proof.js'
import { shareMessage, verifyShare } from '../src/auth.js'
import { networkConfig, type Network } from '../src/networks.js'
import type { ShareRecord } from '../src/routes/index.js'

test('Broadcasters follow the selected network and reject mixed or ambiguous configuration', () => {
  const testnet = 'https://arcade-v2-testnet-us-1.bsvblockchain.tech'
  const mainnet = 'https://arcade-us-1.bsvblockchain.tech'
  assert.deepEqual(networkConfig('both', {}), [
    { network: 'testnet', broadcaster: testnet },
    { network: 'mainnet', broadcaster: mainnet },
  ])
  const legacy = { BSV_BROADCASTER_URL: 'https://old.invalid/' }
  assert.equal(networkConfig('testnet', legacy)[0].broadcaster, 'https://old.invalid')
  assert.equal(networkConfig('mainnet', legacy)[0].broadcaster, mainnet)
  const custom = {
    ...legacy, BSV_TESTNET_BROADCASTER_URL: 'https://first.invalid/test/',
    BSV_MAINNET_BROADCASTER_URL: 'https://second.invalid/main/',
  }
  assert.deepEqual(networkConfig('both', custom).map(c => c.broadcaster), ['https://first.invalid/test', 'https://second.invalid/main'])
  assert.throws(() => networkConfig('main', {}))
  assert.throws(() => networkConfig('both', { BSV_MAINNET_BROADCASTER_URL: testnet }))
  assert.throws(() => networkConfig('both', { BSV_TESTNET_BROADCASTER_URL: mainnet }))
  assert.throws(() => networkConfig('both', { ...legacy, BSV_MAINNET_BROADCASTER_URL: 'https://old.invalid' }))
  assert.throws(() => networkConfig('mainnet', { BSV_MAINNET_BROADCASTER_URL: 'http://example.invalid' }))
})

// These isolated SDK fixtures never use a funded wallet or contact a broadcaster.
test('Share signatures and proofs are bound to one share and network, including existing testnet records', async () => {
  const wallet = new ProtoWallet(PrivateKey.fromRandom())
  const { publicKey } = await wallet.getPublicKey({ identityKey: true })
  const share: ShareRecord = {
    shareId: crypto.randomUUID(), senderKey: publicKey,
    recipientKey: (await new ProtoWallet('anyone').getPublicKey({ identityKey: true })).publicKey,
    encryptedMetadata: 'synthetic envelope', contentHash: 'aa'.repeat(32), local: true,
    signature: '', createdAt: Date.now(), expiresAt: Date.now() + 86_400_000,
  }
  const { signature } = await wallet.createSignature({
    data: [...Buffer.from(shareMessage(share))], counterparty: 'anyone',
    protocolID: [1, 'demo file signature'], keyID: share.shareId,
  })
  share.signature = Buffer.from(signature).toString('hex')
  await verifyShare({ ...share, network: 'testnet' })
  await assert.rejects(verifyShare({ ...share, network: 'mainnet' }))
  const key = commitment(share)
  assert.equal(key, commitment({ ...share, network: 'testnet' }))
  // PushDrop.lock only calls the two signing methods provided by the offline wallet.
  const signer = {
    getPublicKey: wallet.getPublicKey.bind(wallet),
    createSignature: wallet.createSignature.bind(wallet),
  } as WalletInterface
  const lockingScript = await new PushDrop(signer).lock([[...Buffer.from(key)]], [1, 'demo file proof'], key, 'anyone', true)
  const tx = new Transaction()
  tx.addInput({ sourceTXID: 'cc'.repeat(32), sourceOutputIndex: 1, unlockingScript: new UnlockingScript() })
  tx.addOutput({ satoshis: 5, lockingScript: LockingScript.fromHex('76a914' + '11'.repeat(20) + '88ac') })
  await assert.rejects(decodeProof(tx.toHex(), share))
  tx.addOutput({ satoshis: 1, lockingScript })
  const decoded = await decodeProof(tx.toHex(), share)
  assert.equal(decoded.txid, tx.id('hex'))
  assert.equal(decoded.vout, 1)
  assert.equal(PushDrop.decode(lockingScript).fields.length, 2)
  for (const value of [share.shareId, share.senderKey, share.recipientKey, share.encryptedMetadata, share.contentHash]) {
    assert.ok(!tx.toHex().includes(Buffer.from(value).toString('hex')))
    assert.ok(!tx.toHex().includes(value))
  }
  await assert.rejects(decodeProof(tx.toHex(), { ...share, expiresAt: share.expiresAt + 1 }))
  await assert.rejects(decodeProof(tx.toHex(), { ...share, network: 'mainnet' }))
  tx.addOutput({ satoshis: 1, lockingScript })
  await assert.rejects(decodeProof(tx.toHex(), share))
})

test('Only a matching network observation without conflicts confirms a proof', async () => {
  const txid = 'cd'.repeat(32)
  for (const [state, expected] of [
    [null, 'pending'], [{ txid, txStatus: 'ACCEPTED_BY_NETWORK' }, 'pending'],
    [{ txid, txStatus: 'SEEN_ON_NETWORK' }, 'confirmed'],
    [{ txid, txStatus: 'MINED', competingTxs: [] }, 'confirmed'],
    [{ txid: 'wrong', txStatus: 'MINED' }, 'pending'],
    [{ txid, txStatus: 'SEEN_ON_NETWORK', competingTxs: ['other'] }, 'conflict'],
    [{ txid, txStatus: 'REJECTED' }, 'conflict'],
  ] as const) {
    const requests: string[] = []
    const status = await broadcastStatus('https://example.invalid', 'fixture', txid, async (url, init) => {
      requests.push(String(url))
      if (init?.method === 'POST') return Response.json({ txid, txStatus: 'MINED' })
      return state ? Response.json(state) : new Response(null, { status: 404 })
    })
    assert.deepEqual(requests, ['https://example.invalid/tx', 'https://example.invalid/tx/' + txid])
    assert.equal(status, expected)
  }
})

test('Challenges, signatures, sessions and profiles are isolated by wallet and network', {
  skip: !process.env.MONGO_TEST_URL && 'Set MONGO_TEST_URL to test sessions',
}, async t => {
  const client = await MongoClient.connect(process.env.MONGO_TEST_URL!)
  const db = client.db('auth_test_' + crypto.randomUUID().replaceAll('-', ''))
  t.after(async () => { await db.dropDatabase(); await client.close() })
  const origin = 'http://localhost:3000'
  async function launch(mode: Network | 'both') {
    const app = await createApp(db, origin, mode)
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => { server.closeAllConnections(); server.close() })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const base = 'http://127.0.0.1:' + address.port + '/api/'
    return (path: string, body?: object, token = '', network?: string, from = origin) =>
      fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          origin: from, 'Content-Type': 'application/json', authorization: 'Bearer ' + token,
          ...(network !== undefined ? { 'X-BSV-Network': network } : {}),
        },
        body: JSON.stringify(body),
      })
  }

  const wallet = new ProtoWallet(PrivateKey.fromRandom())
  const { publicKey: identityKey } = await wallet.getPublicKey({ identityKey: true })
  async function sign(challenge: string, network: Network) {
    const { signature } = await wallet.createSignature({
      data: [...Buffer.from(JSON.stringify(['demo-login-v1', origin, network, identityKey, challenge]))],
      counterparty: 'anyone', protocolID: [1, 'demo wallet login'], keyID: challenge,
    })
    return { challenge, signature: Buffer.from(signature).toString('hex') }
  }

  const call = await launch('both')
  assert.deepEqual((await (await call('health')).json()).networks, ['testnet', 'mainnet'])
  assert.equal((await call('shares?kind=audit')).status, 401)
  assert.equal((await call('auth/challenge', { identityKey }, '', undefined, 'https://example.invalid')).status, 403)
  for (const invalid of ['main', 'both', 'testnet, mainnet', '', 'constructor', '__proto__', 'get', 'MAINNET']) {
    assert.equal((await call('auth/challenge', { identityKey }, '', invalid)).status, 400)
  }
  const first = await (await call('auth/challenge', { identityKey })).json()
  assert.equal(first.network, 'testnet')
  const signed = await sign(first.challenge, 'testnet')
  assert.equal((await call('auth/verify', signed, '', 'mainnet')).status, 401)
  const { token } = await (await call('auth/verify', signed)).json()
  assert.ok(token)
  assert.equal((await call('identity/profile', undefined, token, 'both')).status, 400)
  assert.equal((await call('unknown', undefined, token, 'testnet')).status, 404)
  const proofPath = 'shares/' + crypto.randomUUID() + '/proof'
  for (const malformed of [{ raw: null }, { raw: '' }, { network: 'mainnet' }]) {
    assert.equal((await call(proofPath, malformed, token)).status, 400)
  }
  assert.equal((await call(proofPath, {}, token)).status, 404)
  assert.equal((await call('auth/verify', signed)).status, 401)
  const fresh = await (await call('auth/challenge', { identityKey })).json()
  assert.equal((await call('auth/verify', { ...signed, challenge: fresh.challenge })).status, 401)
  assert.equal((await call('identity/register', { name: 'Test patient', role: 'patient' }, token)).status, 200)
  assert.equal((await call('identity/profile', undefined, token, 'mainnet')).status, 401)

  const challenge = async () => (await call('auth/challenge', { identityKey }, '', 'mainnet')).json()
  const wrong = await challenge()
  const mismatch = await sign(wrong.challenge, 'testnet')
  assert.equal((await call('auth/verify', mismatch, '', 'mainnet')).status, 401)
  const main = await challenge()
  assert.equal(main.network, 'mainnet')
  const proof = await sign(main.challenge, 'mainnet')
  const session = await (await call('auth/verify', proof, '', 'mainnet')).json()
  assert.equal(session.network, 'mainnet')
  assert.ok(session.token)
  assert.equal((await call('identity/profile', undefined, session.token)).status, 401)
  assert.equal(await (await call('identity/profile', undefined, session.token, 'mainnet')).json(), null)
  assert.equal((await call('identity/register', { name: 'Demo doctor', role: 'doctor' }, session.token, 'mainnet')).status, 200)
  assert.equal((await (await call('identity/profile', undefined, token)).json()).role, 'patient')
  assert.equal((await call('auth/logout', {}, token)).status, 204)
  assert.equal((await call('identity/profile', undefined, token)).status, 401)
  assert.equal((await (await call('identity/profile', undefined, session.token, 'mainnet')).json()).role, 'doctor')
  assert.equal((await call('auth/logout', {}, session.token, 'mainnet')).status, 204)

  for (const mode of ['testnet', 'mainnet'] as const) {
    const restricted = await launch(mode)
    assert.deepEqual((await (await restricted('health')).json()).networks, [mode])
    assert.equal((await restricted('auth/challenge', { identityKey }, '', mode)).status, 200)
    const other = mode === 'testnet' ? 'mainnet' : 'testnet'
    assert.equal((await restricted('auth/challenge', { identityKey }, '', other)).status, 400)
    if (mode === 'mainnet') assert.equal((await restricted('auth/challenge', { identityKey })).status, 400)
  }
})
