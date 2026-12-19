export type Network = 'testnet' | 'mainnet'

const defaults = {
  testnet: 'https://arcade-v2-testnet-us-1.bsvblockchain.tech',
  mainnet: 'https://arcade-us-1.bsvblockchain.tech',
}

function enabledNetworks(mode: string): Network[] {
  if (mode === 'both') return ['testnet', 'mainnet']
  if (mode === 'testnet' || mode === 'mainnet') return [mode]
  throw new Error('BSV_NETWORK must be testnet, mainnet or both')
}

function broadcasterUrl(network: Network, env: NodeJS.ProcessEnv): string {
  // The original demo's override was testnet-only. Never reuse it for mainnet.
  const override = network === 'mainnet'
    ? env.BSV_MAINNET_BROADCASTER_URL
    : env.BSV_TESTNET_BROADCASTER_URL || env.BSV_BROADCASTER_URL
  const url = new URL(override || defaults[network])
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('Use an HTTPS broadcaster base URL without credentials, query or fragment')
  }
  if (url.hostname.endsWith('.bsvblockchain.tech')) {
    const testnet = url.hostname.includes('-testnet-')
    if (url.hostname.includes('-ttn-') || testnet !== (network === 'testnet')) {
      throw new Error('Broadcaster host does not match ' + network)
    }
  }
  return url.href.replace(/\/+$/, '')
}

export function networkConfig(mode: string, env = process.env) {
  const config = enabledNetworks(mode).map(network => ({
    network, broadcaster: broadcasterUrl(network, env),
  }))
  if (new Set(config.map(item => item.broadcaster)).size !== config.length) {
    throw new Error('Each network needs its own broadcaster')
  }
  return config
}
