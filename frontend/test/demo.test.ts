import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { JSDOM } from 'jsdom'
import { PrivateKey, ProtoWallet } from '@bsv/sdk'

const mongo = process.env.MONGO_TEST_URL

for (const network of ['testnet', 'mainnet'] as const) test(network + ' UI protects consent, keeps the share and clears the viewer on logout', {
  skip: !mongo && 'Set MONGO_TEST_URL to run the demo UI test',
}, async t => {
  const origin = 'http://localhost:3000'
  const { createApp } = await import('../../backend/src/server')
  const { MongoClient } = createRequire(new URL('../../backend/package.json', import.meta.url))('mongodb')
  const client = await MongoClient.connect(mongo!)
  const db = client.db('demo_ui_' + crypto.randomUUID().replaceAll('-', ''))
  const app = await createApp(db, origin)
  const server = app.listen(0, '127.0.0.1')
  t.after(async () => {
    server.closeAllConnections()
    server.close()
    await db.dropDatabase()
    await client.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const target = 'http://127.0.0.1:' + address.port
  const dom = new JSDOM('<div id="root"></div>', { url: origin })
  const { window } = dom
  const { document } = window
  const localFetch = globalThis.fetch
  Object.assign(globalThis, { window, document, location: window.location, localStorage: window.localStorage })
  Object.assign(window, { scrollTo() {}, matchMedia: () => ({ matches: false }) })
  let failProfile = true
  let failReport = true
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    if (typeof path !== 'string' || !path.startsWith('/api/')) throw new Error('Offline test')
    const headers = new Headers(init.headers)
    if (path !== '/api/health') assert.equal(headers.get('X-BSV-Network'), network)
    if (path === '/api/identity/profile' && failProfile) {
      failProfile = false
      return Response.json({ error: 'Profile temporarily unavailable.' }, { status: 503 })
    }
    if (path.endsWith('/views') && init.method === 'POST' && failReport) {
      failReport = false
      return Response.json({ error: 'View unavailable.' }, { status: 503 })
    }
    headers.set('origin', origin)
    return localFetch(target + path, { ...init, headers })
  })
  const { createElement } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { BrowserRouter } = await import('react-router-dom')
  const { default: App } = await import('../src/App')
  const root = createRoot(document.querySelector('#root')!)
  t.after(() => { root.unmount(); window.close() })
  root.render(createElement(BrowserRouter, null, createElement(App)))

  function text() { return document.body.textContent ?? '' }
  async function waitFor(label: string, condition = () => text().includes(label)) {
    const end = Date.now() + 5000
    while (!condition() && Date.now() < end) await delay(15)
    assert.ok(condition(), 'Expected ' + label + '. Screen text: ' + text().slice(0, 400))
    assert.ok(text().includes('Never enter real patient data.'))
  }
  function button(label: string) {
    return [...document.querySelectorAll('button')].find(el =>
      el.textContent?.trim() === label || el.getAttribute('aria-label') === label)
  }
  async function click(label: string) {
    await waitFor(label, () => button(label)?.disabled === false)
    button(label)!.click()
  }
  function type(id: string, value: string) {
    const input = document.getElementById(id)!
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  }
  function chooseWallet() {
    const CWI = Object.assign(new ProtoWallet(PrivateKey.fromRandom()), {
      getNetwork: async () => ({ network }),
      getVersion: async () => ({ version: 'test-1.0' }),
      waitForAuthentication: async () => ({ authenticated: true }),
    })
    Object.assign(window, { CWI })
    return CWI
  }
  async function register(alias: string, doctor = false) {
    await click('Connect wallet')
    await waitFor('Create your demo profile')
    type('alias', alias)
    if (doctor) document.querySelector<HTMLInputElement>('input[value="doctor"]')!.click()
    assert.equal(button('Create demo profile')?.disabled, true)
    document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
    await click('Create demo profile')
  }
  async function logout(alias: string) {
    await click('Profile for ' + alias)
    await click('Log out')
    await waitFor('Connect wallet')
  }

  const doctor = chooseWallet()
  await waitFor('Connect wallet')
  const selected = () => document.querySelector<HTMLInputElement>('input[name="network"]:checked')?.value
  assert.equal(selected(), 'testnet')
  if (network === 'mainnet') {
    document.querySelector<HTMLInputElement>('input[value="mainnet"]')!.click()
    await waitFor('Mainnet uses real BSV.')
  }
  assert.equal(selected(), network)
  await click('Connect wallet')
  await waitFor('Profile temporarily unavailable.')
  assert.equal(button('Create demo profile'), undefined)
  await register('Demo Doctor', true)
  await waitFor('No pending files.')
  await logout('Demo Doctor')
  assert.equal(selected(), network)
  chooseWallet()
  await register('Demo Sender')
  await waitFor('Share a demo file')
  type('recipient-search', 'Demo Doctor')
  await waitFor('Doctor (unverified)')
  document.querySelector<HTMLButtonElement>('ul[aria-label="Matching demo doctors"] button')!.click()
  const file = new File(['%PDF-1.7\nSynthetic demo\n%%EOF'], 'demo.pdf', { type: 'application/pdf' })
  const picker = document.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(picker, 'files', { value: [file] })
  picker.dispatchEvent(new window.Event('change', { bubbles: true }))
  await waitFor('Review before sending')
  assert.equal(button('Encrypt & share')?.disabled, true)
  const consent = document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')
  consent[consent.length - 1].click()
  await click('Encrypt & share')
  await waitFor('Saved to the recipient’s inbox')
  assert.equal(button('Replace file'), undefined)
  assert.ok(text().includes('demo.pdf'))
  const publish = 'Publish ' + network + ' proof'
  assert.equal(button(publish)?.disabled, true)
  assert.ok(text().includes('1 ' + network + ' satoshi plus the wallet fee'))
  if (network === 'mainnet') assert.match(text(), /Mainnet uses real BSV/)
  document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
  await waitFor('proof consent', () => button(publish)?.disabled === false)
  await click('Share another file')
  await waitFor('Choose recipient')
  assert.ok(!text().includes('demo.pdf'))
  await click('Profile for Demo Sender')
  await click('Reset profile')
  await waitFor('Reset your demo profile?')
  await click('Cancel')
  await waitFor('reset cancelled', () => !document.querySelector('dialog'))
  assert.ok(document.activeElement === button('Profile for Demo Sender'))
  await click('Profile for Demo Sender')
  await click('Reset profile')
  await waitFor('Reset your demo profile?')
  await click('Reset profile')
  await waitFor('Create your demo profile')
  assert.equal(button('Create demo profile')?.disabled, true)
  await click('Disconnect wallet')
  await waitFor('Connect wallet')
  Object.assign(window, { CWI: doctor })
  await click('Connect wallet')
  await click('View details')
  await click('Decrypt file')
  await waitFor('Retry view report')
  const url = document.querySelector<HTMLAnchorElement>('a[download]')!.href
  assert.equal(await (await localFetch(url)).text(), await file.text())
  await click('Retry view report')
  await waitFor('View reported to the demo server.')
  await waitFor('cleared inbox badge', () => !document.querySelector('[aria-label="1 pending"]'))
  await logout('Demo Doctor')
  await assert.rejects(localFetch(url))
  assert.ok(!text().includes('demo.pdf'))
})
