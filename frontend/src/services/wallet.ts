import type { WalletClient } from '@bsv/sdk'
import { api, request, setSession, RequestError } from './api'
import type { Network } from './types'

export type { Network } from './types'

let connected: { wallet: WalletClient, identityKey: string, network: Network } | undefined

export function getIdentityKey() {
  if (!connected) throw new Error('Connect your wallet first.')
  return connected.identityKey
}

export function getActiveNetwork(): Network {
  return connected?.network ?? 'testnet'
}

class WalletMismatch extends Error {}

async function checkNetwork(wallet: WalletClient, expected: Network) {
  const { network } = await wallet.getNetwork()
  if (network !== expected) {
    const actual = network === 'mainnet' || network === 'testnet' ? network : 'an unsupported network'
    throw new WalletMismatch(`Your wallet is on ${actual}. Select the same network in the demo or switch your wallet to ${expected} and reconnect.`)
  }
}

async function checkIdentity(wallet: WalletClient, expected: string) {
  const { publicKey } = await wallet.getPublicKey({ identityKey: true })
  if (publicKey !== expected) throw new WalletMismatch('Wallet identity changed. Reconnect to continue.')
}

export async function checkedWallet(expected = getIdentityKey(), network = getActiveNetwork()) {
  const current = connected
  if (!current) throw new Error('Connect your wallet first.')
  if (network !== current.network) throw new Error('This share belongs to another network. Reconnect on ' + network + '.')
  if (expected !== current.identityKey) throw new Error('This action requires a different wallet identity.')
  try {
    await checkIdentity(current.wallet, expected)
    await checkNetwork(current.wallet, network)
  } catch (error) {
    if (current === connected && error instanceof WalletMismatch) {
      void disconnectWallet()
      window.dispatchEvent(new (window.CustomEvent ?? CustomEvent)('session-expired', { detail: 'wallet-changed' }))
    }
    throw error
  }
  if (current !== connected) throw new Error('The wallet session has changed.')
  return current.wallet
}

// Authenticated SDK requests can trigger a payment internally after an HTTP 402.
// Only forward an approved request, using the exact wallet session that started it.
export function serviceWallet(wallet: WalletClient, approve?: (satoshis: number) => Promise<boolean>): WalletClient {
  const current = connected
  const createAction: WalletClient['createAction'] = async args => {
    const amount = args.outputs?.[0]?.satoshis
    if (!current || current !== connected || wallet !== current.wallet || !approve ||
        args.outputs?.length !== 1 || !amount || !Number.isSafeInteger(amount) || amount < 1 ||
        !await approve(amount)) throw new Error('Service payment was not approved.')
    if (wallet !== await checkedWallet(current.identityKey, current.network)) throw new Error('The wallet session has changed.')
    return wallet.createAction(args)
  }
  return new Proxy(wallet, {
    get(target, key) {
      if (key === 'createAction') return createAction
      const value = Reflect.get(target, key)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

export type SignInStage = 'finding' | 'unlocking' | 'checking' | 'signing' | 'profile'

export async function connectWallet(progress?: (stage: SignInStage) => void, signal?: AbortSignal, network: Network = 'testnet') {
  progress?.('finding')
  const { WalletClient, Utils } = await import('./wallet-sdk')
  signal?.throwIfAborted()
  const wallet = new WalletClient('auto', location.host)
  try {
    await wallet.connectToSubstrate()
  } catch {
    throw new Error('No wallet found. Open BSV Desktop or BSV Browser and try again.')
  }
  signal?.throwIfAborted()
  progress?.('unlocking')
  try {
    await wallet.waitForAuthentication()
  } catch {
    throw new Error('Unlock your wallet and approve the connection, then try again.')
  }
  signal?.throwIfAborted()
  progress?.('checking')
  try {
    await checkNetwork(wallet, network)
    signal?.throwIfAborted()
    const { publicKey: identityKey } = await wallet.getPublicKey({ identityKey: true })
    signal?.throwIfAborted()
    const { challenge, origin, network: offered } = await api<{ challenge: string, origin: string, network: Network }>(
      '/auth/challenge', { identityKey }, network)
    if (offered !== network || origin !== location.origin || !/^[0-9a-f]{64}$/.test(challenge)) {
      throw new RequestError('Check that the demo origin and network match the server.', 400)
    }
    signal?.throwIfAborted()
    progress?.('signing')
    const message = JSON.stringify(['demo-login-v1', origin, network, identityKey, challenge])
    const { signature } = await wallet.createSignature({
      protocolID: [1, 'demo wallet login'], keyID: challenge, counterparty: 'anyone',
      data: Array.from(new TextEncoder().encode(message)),
    })
    signal?.throwIfAborted()
    await checkIdentity(wallet, identityKey)
    await checkNetwork(wallet, network)
    signal?.throwIfAborted()
    const result = await api<{token: string, expiresAt: number, network: Network}>('/auth/verify', {
      challenge, signature: Utils.toHex(signature),
    }, network)
    signal?.throwIfAborted()
    if (result.network !== network) throw new RequestError('The server returned a session for a different network.', 400)
    setSession({ token: result.token, network })
    connected = { wallet, identityKey, network }
    return { ...connected, expiresAt: result.expiresAt }
  } catch (e) {
    if (e instanceof RequestError || e instanceof WalletMismatch) throw e
    throw new Error('Sign-in was not completed. Check the wallet permission request and retry.')
  }
}

export function disconnectWallet() {
  const revoked = connected ? request('/auth/logout', {}).catch(() => {}) : undefined
  connected = undefined
  setSession()
  return revoked
}
