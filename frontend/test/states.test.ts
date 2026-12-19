import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { PrivateKey, ProtoWallet } from '@bsv/sdk'
import { JSDOM } from 'jsdom'
import { createElement as h } from 'react'
import type { MedicalToken, ShareAttempt } from '../src/services/types'

const origin = 'http://localhost:3000'

function sample(overrides: Partial<MedicalToken> = {}): MedicalToken {
  const now = Date.now()
  return {
    shareId: crypto.randomUUID(), senderKey: '02' + 'aa'.repeat(32), recipientKey: '03' + 'bb'.repeat(32),
    encryptedMetadata: 'fixture', signature: '', local: true, contentHash: 'ab'.repeat(32),
    status: 'encrypted', timestamp: now, createdAt: now, expiresAt: now + 86_400_000, ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

// Each fixture controls when requests settle so even the loading state is observable.
async function screen(t: TestContext) {
  const { window } = new JSDOM('<div id="root"></div>', { url: origin })
  const { document } = window
  Object.assign(globalThis, { window, document, location: window.location, localStorage: window.localStorage })
  Object.assign(window, { scrollTo() {}, matchMedia: () => ({ matches: false }) })
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const root = createRoot(document.getElementById('root')!)
  t.after(() => { root.unmount(); window.close() })

  const text = () => document.body.textContent ?? ''
  const button = (name: string) => [...document.querySelectorAll('button')].find(
    node => node.textContent?.trim() === name || node.getAttribute('aria-label') === name)
  async function wait(label: string, ready = () => text().includes(label)) {
    const end = Date.now() + 5000
    while (!ready() && Date.now() < end) await delay(10)
    assert.ok(ready(), 'Expected ' + label + '. Screen text: ' + text().slice(0, 500))
  }
  async function click(name: string) {
    await wait(name, () => button(name)?.disabled === false)
    button(name)!.click()
  }
  function search(value: string) {
    const field = document.querySelector('input[type=search]')!
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(field, value)
    field.dispatchEvent(new window.Event('input', { bubbles: true }))
  }
  return { window, document, root, MemoryRouter, text, button, wait, click, search }
}

test('Inbox and audit distinguish loading, outages, empty results, filtered pages and expired files', async t => {
  const { window, document, root, MemoryRouter, text, button, wait, click, search } = await screen(t)
  const { default: App } = await import('../src/App')
  let network = 'mainnet'
  const wallet = Object.assign(new ProtoWallet(PrivateKey.fromRandom()), {
    waitForAuthentication: async () => ({ authenticated: true }),
    getVersion: async () => ({ version: 'test-1.0' }),
    getNetwork: async () => ({ network }),
  })
  Object.assign(window, { CWI: wallet })
  const { publicKey: recipientKey } = await wallet.getPublicKey({ identityKey: true })
  const first = sample({ recipientKey })
  const yesterday = Date.now() - 86_400_000
  const expired = sample({ recipientKey, senderKey: '03' + 'cc'.repeat(32),
    createdAt: yesterday, timestamp: yesterday, expiresAt: Date.now() - 1000 })
  const inbox = deferred<Response>()
  const outage = () => Response.json({ error: 'Service unavailable.' }, { status: 503 })
  const cursors: (string | null)[] = []
  let unavailable = ''
  let requests = 0
  let inboxRequests = 0
  let viewRequests = 0
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    // Wallet discovery can probe loopback ports. No request leaves this test.
    if (typeof path !== 'string' || !path.startsWith('/api/')) throw new Error('Offline')
    if (path === '/api/health') return Response.json({ networks: ['testnet', 'mainnet'] })
    requests++
    const { pathname, searchParams } = new URL(path, origin)
    if (pathname === unavailable) return outage()
    switch (pathname) {
      case '/api/auth/challenge': return Response.json({ challenge: 'ab'.repeat(32), origin, network: 'testnet' })
      case '/api/auth/verify': return Response.json({ token: 'fixture', network: 'testnet', expiresAt: Date.now() + 30 * 60_000 })
      case '/api/auth/logout': return new Response(null, { status: 204 })
      case '/api/identity/profile': return Response.json({ identityKey: recipientKey, role: 'doctor', name: 'Demo Doctor' })
      case '/api/identity/resolve': return Response.json({ profiles: [
        { identityKey: first.senderKey, name: 'Alex One' }, { identityKey: expired.senderKey, name: 'Alex Two' },
      ] })
      case '/api/shares/count': return Response.json({ count: 0 })
      case '/api/shares':
        if (searchParams.get('kind') === 'inbox') return ++inboxRequests === 1 ? inbox.promise : Response.json({ items: [] })
        cursors.push(searchParams.get('cursor'))
        if (!searchParams.has('cursor')) return Response.json({ items: [first], nextCursor: 'next-page' })
        return cursors.length === 2 ? outage() : Response.json({ items: [expired] })
      case '/api/shares/' + expired.shareId + '/views':
        return ++viewRequests === 1 ? outage() : Response.json({ items: [] })
      default: throw new Error('Unexpected route ' + pathname)
    }
  })

  root.render(h(MemoryRouter, null, h(App)))
  await click('Connect wallet')
  await wait('wrong network', () => /testnet/i.test(document.querySelector('[role=alert]')?.textContent ?? ''))
  assert.equal(requests, 0)
  network = 'testnet'
  await click('Connect wallet')
  await wait('inbox loading', () => inboxRequests === 1 && !!document.querySelector('[aria-busy=true], [role=status]'))
  assert.doesNotMatch(text(), /No pending files/)
  inbox.resolve(outage())
  await wait('inbox alert', () => !!document.querySelector('[role=alert]'))
  assert.doesNotMatch(text(), /No pending files/)
  await click('Retry refresh')
  await wait('No pending files.')
  document.querySelector<HTMLAnchorElement>('a[href="/app/audit"]')!.click()
  await wait('Alex One')
  await click('Load more shares')
  await wait('page error', () => !!document.querySelector('[role=alert]'))
  assert.match(text(), /Alex One/)
  await click('Retry loading shares')
  await wait('Alex Two')
  assert.deepEqual(cursors, [null, 'next-page', 'next-page'])
  assert.match(text(), /Alex One/)
  search('missing')
  await wait('No matches in the loaded shares.')
  assert.equal(button('View details'), undefined)
  search('Alex Two')
  await wait('second page result', () => text().includes('Alex Two') && !text().includes('Alex One'))
  await click('View details')
  await wait('Access to this sample has expired.')
  assert.equal(button('Decrypt file'), undefined)
  assert.equal(document.querySelector('a[download]'), null)
  await wait('view history failure', () => viewRequests === 1 && !!document.querySelector('[role=alert]'))
  await click('Refresh history')
  await wait('No views reported yet.')
  await click('Back to Audit')
  await wait('restored row focus', () => document.activeElement === button('View details'))
  assert.equal(document.querySelector<HTMLInputElement>('input[type=search]')?.value, 'Alex Two')
  assert.deepEqual(cursors, [null, 'next-page', 'next-page'])
  await click('Clear filters')
  await wait('cleared filters', () => text().includes('Alex One') && text().includes('Alex Two'))
  assert.equal(document.activeElement, document.querySelector('input[type=search]'))
  unavailable = '/api/shares'
  await click('Refresh')
  await wait('Previously loaded results may be out of date.')
  assert.match(text(), /Alex Two/)
  unavailable = '/api/identity/resolve'
  await click('Retry refresh')
  await wait('Names unavailable.')
  assert.ok(button('View details'))
  assert.doesNotMatch(text(), /Alex One|Alex Two/)
  unavailable = ''
  await click('Refresh')
  await wait('Alex One')
  window.dispatchEvent(new window.Event('session-expired'))
  await wait('signed out', () => !!button('Connect wallet'))
  assert.doesNotMatch(text(), /Alex One|Alex Two/)
})

test('A failed upload can resume once and keeps optional actions separate from the receipt', async t => {
  const { root, MemoryRouter, document, button, wait, click, text } = await screen(t)
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Offline') })
  const { default: UploadProgress } = await import('../src/components/app/UploadProgress')
  const { StrictMode } = await import('react')
  const saved = deferred<MedicalToken>()
  const share = sample()
  let attempts = 0
  const attempt: ShareAttempt = {
    async send(stage) {
      if (++attempts === 1) throw new Error('Wallet refused {"plaintext":"never display this"}')
      stage('saving')
      return saved.promise
    },
  }
  const newShare = t.mock.fn()
  root.render(h(StrictMode, null, h(MemoryRouter, null, h(UploadProgress, { attempt, newShare }))))
  await wait('upload error', () => !!document.querySelector('[role=alert]'))
  assert.equal(attempts, 1)
  assert.doesNotMatch(text(), /never display this/)
  await click('Retry share')
  await wait('saving', () => attempts === 2 && !button('Retry share'))
  assert.match(document.querySelector('[aria-current=step]')?.textContent ?? '', /save/i)
  assert.equal(button('Publish testnet proof'), undefined)
  saved.resolve(share)
  await wait('Saved to the recipient’s inbox')
  assert.equal(button('Publish testnet proof')?.disabled, true)
  document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
  // No wallet is connected in this component fixture. A failed proof must preserve delivery.
  await click('Publish testnet proof')
  await wait('proof failure', () => !!document.querySelector('[role=alert]'))
  await click('Notify via MessageBox')
  await wait('notification failure', () => !!button('Retry notification'))
  assert.equal(network.mock.callCount(), 0)
  assert.ok(text().includes(share.shareId))
  await click('Share another file')
  assert.equal(newShare.mock.callCount(), 1)
  assert.equal(attempts, 2)
})

test('Only pending proofs offer a status check and no saved proof offers a second payment', async t => {
  const { root, MemoryRouter, wait, button, text } = await screen(t)
  const { ReceiptActions } = await import('../src/components/app/UploadProgress')
  for (const [status, message] of [
    ['pending', 'Testnet proof pending'],
    ['confirmed', 'Testnet proof seen on the network'],
    ['conflict', 'Testnet transaction rejected or in conflict'],
  ]) {
    const proof = { status, txid: 'af'.repeat(32), vout: 3 }
    root.render(h(MemoryRouter, null, h(ReceiptActions, { token: sample({ proof }), key: status })))
    await wait(message)
    assert.ok(text().includes(proof.txid + '.' + proof.vout))
    assert.equal(!!button('Check proof status'), status === 'pending')
    assert.equal(button('Publish testnet proof'), undefined)
  }
})

test('Preview, setup and theme work offline. Cancelling a locked wallet ignores late approval', async t => {
  const { window, document, root, MemoryRouter, wait, click, button } = await screen(t)
  const { default: App } = await import('../src/App')
  const unlocked = deferred<{ authenticated: true }>()
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Offline') })
  const readNetwork = t.mock.fn(async () => ({ network: 'testnet' }))
  Object.assign(window, { CWI: {
    getVersion: async () => ({ version: 'test-1.0' }),
    getNetwork: readNetwork,
    waitForAuthentication: () => unlocked.promise,
  } })
  root.render(h(MemoryRouter, null, h(App)))
  await click('Switch to dark mode')
  await wait('dark theme', () => document.documentElement.classList.contains('dark'))
  assert.equal(window.localStorage.getItem('theme'), 'dark')
  await click('Switch to light mode')
  await click('View setup guide')
  await wait('Set up a wallet')
  await click('Back to the demo')
  await wait('closed guide', () => !document.querySelector('dialog'))
  button('Preview demo')!.focus()
  await click('Preview demo')
  await wait('Step 1 of 3')
  assert.equal(button('Back')?.disabled, true)
  await click('Next step')
  await wait('Step 2 of 3')
  await click('Next step')
  await wait('Step 3 of 3')
  await click('Finish preview')
  await wait('preview focus restored', () => document.activeElement === button('Preview demo'))
  assert.deepEqual(network.mock.calls.map(call => call.arguments[0]), ['/api/health'])
  await click('Connect wallet')
  await wait('Unlock your wallet')
  await click('Cancel')
  await wait('Connection cancelled.')
  unlocked.resolve({ authenticated: true })
  await delay(20)
  assert.equal(readNetwork.mock.calls.length, 0)
  assert.equal(button('Connect wallet')?.disabled, false)
  assert.ok(document.activeElement === button('Connect wallet'))
  assert.equal(document.querySelector('[role=alert]'), null)
})

test('A mainnet-only deployment still requires a deliberate network choice', async t => {
  const { document, root, MemoryRouter, wait, button, text } = await screen(t)
  const { default: App } = await import('../src/App')
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    calls.push(path)
    return Response.json({ networks: ['mainnet'] })
  })
  root.render(h(MemoryRouter, null, h(App)))
  await wait('Only Mainnet is available here.')
  assert.equal(button('Connect wallet')?.disabled, true)
  assert.equal(document.querySelector<HTMLInputElement>('input[value=testnet]')?.disabled, true)
  assert.equal(document.querySelector('input[name=network]:checked'), null)
  document.querySelector<HTMLInputElement>('input[value=mainnet]')!.click()
  await wait('mainnet selected', () => button('Connect wallet')?.disabled === false)
  assert.match(text(), /Mainnet uses real BSV/)
  assert.deepEqual(calls, ['/api/health'])
})

test('Each external payment shows the network, destination and amount and defaults to cancellation', async t => {
  const { document, root, MemoryRouter, wait, button, text, click } = await screen(t)
  const { default: UploadProgress } = await import('../src/components/app/UploadProgress')
  const { StrictMode } = await import('react')
  const approvals: boolean[] = []
  const attempt: ShareAttempt = {
    async send(stage, approve) {
      stage('uploading')
      const allowed = await approve!({ provider: 'one.example', network: 'mainnet', satoshis: 27 })
      approvals.push(allowed)
      if (!allowed) throw new Error('Payment cancelled.')
      approvals.push(await approve!({ provider: 'two.example', network: 'mainnet', satoshis: 1 }))
      return sample({ network: 'mainnet' })
    },
  }
  root.render(h(StrictMode, null, h(MemoryRouter, null, h(UploadProgress, { attempt, newShare() {} }))))
  await wait('Review storage payment', () => document.activeElement === button('Cancel'))
  assert.match(text(), /one\.example/)
  assert.match(text(), /Mainnet uses real BSV/)
  assert.match(text(), /27 satoshis plus the wallet fee/)
  await click('Cancel')
  await wait('Payment cancelled.')
  assert.deepEqual(approvals, [false])
  await click('Retry share')
  await click('Approve payment')
  await wait('two.example')
  assert.match(text(), /1 satoshi plus the wallet fee/)
  assert.equal(document.activeElement, button('Cancel'))
  assert.deepEqual(approvals, [false, true])
  root.render(null)
  await wait('dismissal on unmount', () => approvals.length === 3)
  assert.deepEqual(approvals, [false, true, false])
})

test('A missing page offers a keyboard-accessible route home', async t => {
  const { document, root, MemoryRouter, wait, button } = await screen(t)
  const { default: App } = await import('../src/App')
  root.render(h(MemoryRouter, { initialEntries: ['/missing'] }, h(App)))
  await wait('Page not found')
  assert.ok(document.querySelector('a[href="#main"]'))
  document.querySelector<HTMLAnchorElement>('main a[href="/"]')!.click()
  await wait('back home', () => !!button('Connect wallet'))
})
