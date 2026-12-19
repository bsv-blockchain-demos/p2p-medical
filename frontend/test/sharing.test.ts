import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { test, type TestContext } from 'node:test'
import { ProtoWallet, PrivateKey, Transaction, LockingScript, UnlockingScript, StorageUploader, type CreateActionArgs } from '@bsv/sdk'
import { connectWallet, disconnectWallet, getActiveNetwork, serviceWallet, type Network } from '../src/services/wallet'
import { request } from '../src/services/api'
import { fetchProfile, registerIdentity, searchIdentity, deleteProfile } from '../src/services/identity'
import { createShareAttempt, getInboxCount, openFile, publishProof, queryFileViews, queryShares, recordView, resolveNames } from '../src/services/tokens'
import { validateFile, MAX_FILE_SIZE } from '../src/services/files'
import { providerList, providers, storageAttempt, validateSelection } from '../src/services/storage'
import { encode, hashContent } from '../src/services/crypto'

const sample = new File(['%PDF-1.7\nSynthetic test\n%%EOF'], 'synthetic-example.pdf', { type: 'application/pdf' })

test('File checks reject empty, mismatched, unsupported and oversized inputs', async () => {
  await validateFile(sample)
  await validateFile(new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'sample.JPG', { type: 'image/jpeg' }))
  for (const file of [
    new File([], 'empty.png', { type: 'image/png' }),
    new File(['text'], 'wrong.pdf', { type: 'application/pdf' }),
    new File([sample], 'wrong.png', { type: 'application/pdf' }),
    new File([sample], 'sample\u202e.pdf', { type: 'application/pdf' }),
    new File(['text'], 'text.txt', { type: 'text/plain' }),
    new File([new Uint8Array(MAX_FILE_SIZE + 1)], 'large.jpg', { type: 'image/jpeg' }),
  ]) await assert.rejects(validateFile(file))
})

test('The default is local and a configured destination is required', () => {
  assert.deepEqual(providerList().map(p => p.id), ['local'])
  assert.throws(() => providerList('http://storage.example'))
  assert.throws(() => validateSelection([]))
  assert.throws(() => validateSelection(['https://storage.example']))
  validateSelection(['local'])
})

test('File encoding preserves block boundaries and hashes only the chosen slice', async () => {
  const data = crypto.getRandomValues(new Uint8Array(50_000))
  assert.equal(encode(data), Buffer.from(data).toString('base64'))
  assert.equal(await hashContent(data.subarray(3)), await hashContent(data.slice(3)))
})

const mongo = process.env.MONGO_TEST_URL
const integration = { skip: !mongo && 'Set MONGO_TEST_URL to run the local integration test' }

async function offlineDemo(t: TestContext, simulateLoss = false) {
  // Unfunded, disposable SDK wallets for this process only. No network services are used.
  const doctor = new ProtoWallet(PrivateKey.fromRandom())
  const patient = new ProtoWallet(PrivateKey.fromRandom())
  const { createApp } = await import('../../backend/src/server')
  const { networkConfig } = await import('../../backend/src/networks')
  const { MongoClient } = createRequire(new URL('../../backend/package.json', import.meta.url))('mongodb')
  const client = await MongoClient.connect(mongo!)
  const db = client.db('demo_flow_' + crypto.randomUUID().replaceAll('-', ''))
  t.after(async () => { await db.dropDatabase(); await client.close() })
  const origin = 'http://localhost:3000'
  const app = await createApp(db, origin, 'both')
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const target = 'http://127.0.0.1:' + address.port
  const localFetch = globalThis.fetch
  let failSave = simulateLoss
  let failView = simulateLoss
  let loseProof = simulateLoss
  const saves: string[] = []
  const walletActions: string[] = []
  let proofId = ''
  const broadcasterCalls: string[] = []
  let observations = 0
  const rawSubmissions: string[] = []
  const simulatedWindow = Object.assign(new EventTarget(), { CWI: {} })
  Object.assign(globalThis, { window: simulatedWindow, location: new URL(origin) })
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    if (typeof path === 'string' && path.endsWith('/tx') && init.method === 'POST') {
      broadcasterCalls.push(path)
      rawSubmissions.push(String(init.body))
      return Response.json({ txid: proofId, txStatus: 'RECEIVED' })
    }
    if (typeof path === 'string' && proofId && path.endsWith('/tx/' + proofId)) {
      broadcasterCalls.push(path)
      observations++
      return Response.json({ txid: proofId, txStatus: observations === 1 ? 'ACCEPTED_BY_NETWORK' : 'SEEN_ON_NETWORK' })
    }
    if (typeof path !== 'string' || !path.startsWith('/api/')) throw new Error('Offline test')
    const headers = new Headers(init.headers)
    headers.set('origin', origin)
    if (path.endsWith('/proof') && JSON.parse(String(init.body)).raw && loseProof) {
      loseProof = false
      throw new Error('Simulated network loss before proof submission')
    }
    const res = await localFetch(target + path, { ...init, headers })
    if (path === '/api/shares' && res.ok) {
      saves.push(String(init.body))
      if (failSave) {
        failSave = false
        throw new Error('Simulated lost response')
      }
    }
    if (path.endsWith('/views') && init.method === 'POST' && res.ok && failView) {
      failView = false
      throw new Error('Simulated lost view response')
    }
    return res
  })

  const device: { network: Network } = { network: 'testnet' }
  async function login(wallet: ProtoWallet, selected: Network = 'testnet', reported = selected) {
    device.network = reported
    simulatedWindow.CWI = Object.assign(wallet, {
      getNetwork: async () => ({ network: device.network }),
      createAction: async ({ outputs = [], description }: CreateActionArgs) => {
        walletActions.push(description)
        assert.equal(outputs.length, 1)
        assert.equal(outputs[0].satoshis, 1)
        const parent = new Transaction()
        parent.addOutput({ satoshis: 4, lockingScript: LockingScript.fromHex('51') })
        const tx = new Transaction()
        tx.addInput({ sourceTransaction: parent, sourceOutputIndex: 0, unlockingScript: new UnlockingScript() })
        tx.addOutput({ satoshis: 2, lockingScript: LockingScript.fromHex('76a914' + '11'.repeat(20) + '88ac') })
        tx.addOutput({ satoshis: 1, lockingScript: LockingScript.fromHex(outputs[0].lockingScript) })
        proofId = tx.id('hex')
        return { tx: tx.toAtomicBEEF(), txid: proofId }
      },
      getVersion: async () => ({ version: 'test-1.0' }),
      waitForAuthentication: async () => ({ authenticated: true }),
    })
    return connectWallet(undefined, undefined, selected)
  }

  return {
    doctor, patient, login, device, saves, walletActions, rawSubmissions, broadcasterCalls,
    get proofId() { return proofId },
    assertProofNetwork(network: Network) {
      const submit = networkConfig(network)[0].broadcaster + '/tx'
      const status = submit + '/' + proofId
      assert.deepEqual(broadcasterCalls, [submit, status, submit, status])
    },
  }
}

test('Two test wallets, real signatures and encryption, Express, MongoDB and a lost save response', integration, async t => {
  const demo = await offlineDemo(t, true)
  const { doctor, patient, login, saves, walletActions, rawSubmissions } = demo
  await assert.rejects(login(patient, 'testnet', 'mainnet'), /testnet/i)
  const { identityKey: recipientKey } = await login(doctor)
  assert.equal(await fetchProfile(), null)
  await registerIdentity('Test Doctor', 'doctor')
  await disconnectWallet()
  const { identityKey: senderKey } = await login(patient)
  await registerIdentity('Test Patient', 'patient')
  assert.deepEqual((await searchIdentity('Test')).map(x => x.publicKey), [recipientKey])
  const attempt = createShareAttempt({ file: sample, recipientKey, fileType: 'report', retentionPeriod: 1440, providers: ['local'] })
  const stages: string[] = []
  await assert.rejects(attempt.send(stage => stages.push(stage)), /connection/)
  const saved = await attempt.send(stage => stages.push(stage))
  assert.deepEqual(stages, ['encrypting', 'uploading', 'saving', 'saving'])
  assert.equal(saves.length, 2)
  assert.ok(!saves[0].includes(sample.name))
  assert.equal(saves[0], saves[1])
  assert.equal((await queryShares('audit')).items.length, 1)
  assert.equal(saved.senderKey, senderKey)
  assert.ok(!JSON.stringify(saved).includes(sample.name))
  assert.equal(walletActions.length, 0)
  await assert.rejects(publishProof(saved), /connection/)
  // Returning to Audit creates a fresh row. Retry the original wallet action.
  const [fresh] = (await queryShares('audit')).items
  const pending = await publishProof(fresh)
  assert.deepEqual(pending, { txid: demo.proofId, vout: 1, status: 'pending' })
  const confirmed = await publishProof({ ...saved, proof: pending })
  assert.deepEqual(confirmed, { txid: demo.proofId, vout: 1, status: 'confirmed' })
  assert.equal(walletActions.length, 1)
  assert.match(walletActions[0], /testnet/i)
  assert.equal(rawSubmissions.length, 2)
  assert.equal(rawSubmissions[0], rawSubmissions[1])
  demo.assertProofNetwork('testnet')

  // Both configured hosts are required. A retry resumes after the first successful PUT.
  const hosts = ['https://first.example', 'https://second.example']
  providers.push(...hosts.map(id => ({ id, label: id })))
  t.after(() => { providers.splice(1) })
  const uploads: string[] = []
  let failSecond = true
  t.mock.method(StorageUploader.prototype, 'publishFile', async function (this: { hosts: string[] }) {
    const host = this.hosts[0]
    uploads.push(host)
    if (host === hosts[1] && failSecond) {
      failSecond = false
      throw new Error('Provider temporarily unavailable')
    }
    return { published: true, hostedBy: [host], uhrpURL: 'fixture' }
  })
  t.mock.method(StorageUploader.prototype, 'findFile', async () => ({ name: 'cdn/file' }))
  const upload = storageAttempt()
  const fixture = new Uint8Array([1])
  await assert.rejects(upload(hosts, fixture, 1440, senderKey), /second.example/)
  assert.deepEqual(await upload(hosts, fixture, 1440, senderKey), hosts.map(id => id + '/cdn/file'))
  assert.deepEqual(uploads, [hosts[0], hosts[1], hosts[1]])
  await storageAttempt()([hosts[1]], fixture, 1440, senderKey)
  assert.deepEqual(uploads.slice(3), [hosts[1]])
  await disconnectWallet()
  await login(doctor)
  assert.equal(await getInboxCount(), 1)
  const [token] = (await queryShares('inbox')).items
  assert.equal(token.shareId, saved.shareId)
  assert.equal((await resolveNames([senderKey])).get(senderKey), 'Test Patient')
  await assert.rejects(openFile({ ...token, expiresAt: token.expiresAt + 1 }), /verified/)
  const { blob, metadata } = await openFile(token)
  assert.equal(metadata.fileName, sample.name)
  assert.deepEqual(await blob.arrayBuffer(), await sample.arrayBuffer())
  const viewId = crypto.randomUUID()
  await assert.rejects(recordView(token.shareId, viewId))
  await recordView(token.shareId, viewId)
  assert.equal(await getInboxCount(), 0)
  const views = await queryFileViews(token.shareId)
  assert.equal(views.items.length, 1)
  assert.equal(views.items[0].accessedBy, recipientKey)
  await deleteProfile()
  assert.equal(await fetchProfile(), null)
  await disconnectWallet()
})

test('The same wallets can share on both networks without mixing profiles, files or paid actions', integration, async t => {
  const demo = await offlineDemo(t)
  const { doctor, patient, login, device, walletActions, broadcasterCalls, saves } = demo
  await assert.rejects(login(patient, 'mainnet', 'testnet'), /mainnet/i)
  const { identityKey: recipientKey } = await login(doctor)
  await registerIdentity('Test Doctor', 'doctor')
  await disconnectWallet()
  const { identityKey: senderKey } = await login(patient)
  await registerIdentity('Test Patient', 'patient')
  const testnetOnly = 'https://testnet.example'
  providers.push({ id: testnetOnly, label: 'Testnet storage' })
  t.after(() => { providers.pop() })
  validateSelection([testnetOnly])
  const share = () => createShareAttempt({
    file: sample, recipientKey, fileType: 'report', retentionPeriod: 1440, providers: ['local'],
  })
  const testnetShare = await share().send(() => {})
  const queuedOnTestnet = share()
  await disconnectWallet()

  assert.equal((await login(doctor, 'mainnet')).identityKey, recipientKey)
  assert.equal(getActiveNetwork(), 'mainnet')
  assert.equal(await fetchProfile(), null)
  assert.equal(await getInboxCount(), 0)
  await registerIdentity('Main Doctor', 'doctor')
  await disconnectWallet()
  assert.equal((await login(patient, 'mainnet')).identityKey, senderKey)
  assert.equal(await fetchProfile(), null)
  assert.deepEqual((await queryShares('audit')).items, [])
  await registerIdentity('Main Patient', 'patient')
  assert.deepEqual(await searchIdentity('Test'), [])
  assert.equal((await searchIdentity('Main'))[0].publicKey, recipientKey)
  assert.throws(() => validateSelection([testnetOnly]), /provider/i)

  // Both identities are valid on mainnet. A testnet signature must still be rejected.
  await assert.rejects(request('/shares', JSON.parse(saves[0])), /signature/i)
  await assert.rejects(queuedOnTestnet.send(() => {}), /network/i)
  await assert.rejects(publishProof(testnetShare), /network/i)
  const mainnetShare = await share().send(() => {})
  assert.equal(mainnetShare.network, 'mainnet')
  assert.equal(saves.length, 2)
  assert.equal(walletActions.length, 0)

  // A network change on the device must be caught even if the identity is unchanged.
  device.network = 'testnet'
  await assert.rejects(publishProof(mainnetShare), /network|testnet/i)
  await assert.rejects(fetchProfile(), { status: 401 })
  assert.equal(walletActions.length, 0)
  assert.equal(broadcasterCalls.length, 0)
  await disconnectWallet()
  await login(patient, 'mainnet')
  const pending = await publishProof(mainnetShare)
  assert.deepEqual(pending, { txid: demo.proofId, vout: 1, status: 'pending' })
  const confirmed = await publishProof({ ...mainnetShare, proof: pending })
  assert.equal(confirmed.status, 'confirmed')
  assert.equal(walletActions.length, 1)
  assert.match(walletActions[0], /mainnet/i)
  demo.assertProofNetwork('mainnet')
  await disconnectWallet()

  await login(doctor, 'mainnet')
  const [received] = (await queryShares('inbox')).items
  assert.equal(received.shareId, mainnetShare.shareId)
  assert.equal(received.network, 'mainnet')
  assert.deepEqual(received.proof, confirmed)
  assert.deepEqual(await (await openFile(received)).blob.arrayBuffer(), await sample.arrayBuffer())
  await recordView(received.shareId, crypto.randomUUID())
  assert.equal(await getInboxCount(), 0)
  await disconnectWallet()
  await login(doctor)
  assert.equal((await fetchProfile())?.name, 'Test Doctor')
  const inbox = (await queryShares('inbox')).items
  assert.deepEqual(inbox.map(s => s.shareId), [testnetShare.shareId])
  assert.equal(inbox[0].proof, undefined)
  await disconnectWallet()
})

test('Service payments require consent and the same wallet network after approval', integration, async t => {
  const { patient, login, device, walletActions } = await offlineDemo(t)
  const { wallet } = await login(patient, 'mainnet')
  const payment: CreateActionArgs = {
    description: 'Synthetic storage request',
    outputs: [{ satoshis: 1, lockingScript: '51', outputDescription: 'Demo storage' }],
  }
  await assert.rejects(serviceWallet(wallet).createAction(payment), /not approved/)
  const declined = serviceWallet(wallet, async amount => {
    assert.equal(amount, 1)
    return false
  })
  await assert.rejects(declined.createAction(payment), /not approved/)
  const changed = serviceWallet(wallet, async amount => {
    assert.equal(amount, 1)
    device.network = 'testnet'
    return true
  })
  await assert.rejects(changed.createAction(payment), /network|testnet/i)
  assert.equal(walletActions.length, 0)

  const reconnected = await login(patient, 'mainnet')
  await assert.rejects(changed.createAction(payment), /not approved/)
  await serviceWallet(reconnected.wallet, async () => true).createAction(payment)
  assert.deepEqual(walletActions, [payment.description])
  await disconnectWallet()
})
