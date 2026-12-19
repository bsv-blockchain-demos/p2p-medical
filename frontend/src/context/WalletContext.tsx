import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react'
import { connectWallet, disconnectWallet, type SignInStage } from '@/services/wallet'
import { fetchProfile, registerIdentity, deleteProfile, type UserProfile } from '@/services/identity'
import { networks, type Network } from '@/services/types'
import { api } from '@/services/api'

export type Role = UserProfile['role']
type Connection = Awaited<ReturnType<typeof connectWallet>>

function useSession() {
  const [session, setSession] = useState<Connection | null>(null)
  const [network, setNetwork] = useState<Network>('testnet')
  const [enabledNetworks, setEnabledNetworks] = useState<readonly Network[]>(networks)
  const [signInStage, setSignInStage] = useState<SignInStage>()
  const attempt = useRef<AbortController>()
  const [registering, setRegistering] = useState(false)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [endingSoon, setEndingSoon] = useState(false)

  useEffect(() => {
    let cancelled = false
    void api<{ networks: Network[] }>('/health').then(info => {
      if (!cancelled && Array.isArray(info.networks)) {
        setEnabledNetworks(networks.filter(option => info.networks.includes(option)))
      }
    }).catch(() => { /* Sign-in also verifies availability. Keep the offline preview usable. */ })
    return () => { cancelled = true }
  }, [])

  function selectNetwork(next: Network) {
    if (session || attempt.current || !enabledNetworks.includes(next)) return
    setError(null)
    setNetwork(next)
  }

  const disconnect = useCallback(() => {
    attempt.current?.abort()
    attempt.current = undefined
    void disconnectWallet()
    setSignInStage(undefined)
    setSession(null)
    setProfile(null)
    setEndingSoon(false)
    setError(null)
  }, [])

  useEffect(() => {
    if (!session) return
    const expire = (event?: Event) => {
      disconnect()
      setError((event as CustomEvent | undefined)?.detail === 'wallet-changed'
        ? 'Wallet identity or network changed. Check your network selection and reconnect.'
        : 'Wallet session ended. Connect again to continue.')
    }
    const remaining = session.expiresAt - Date.now()
    const checkClock = () => { if (Date.now() >= session.expiresAt) expire() }
    window.addEventListener('session-expired', expire)
    document.addEventListener('visibilitychange', checkClock)
    const warning = setTimeout(() => setEndingSoon(true), Math.max(0, remaining - 120_000))
    const timeout = setTimeout(expire, Math.max(0, remaining))
    return () => {
      window.removeEventListener('session-expired', expire)
      document.removeEventListener('visibilitychange', checkClock)
      clearTimeout(timeout)
      clearTimeout(warning)
    }
  }, [session, disconnect])

  const connect = async () => {
    if (attempt.current || session || !enabledNetworks.includes(network)) return false
    const controller = new AbortController()
    attempt.current = controller
    setError(null)
    try {
      const current = await connectWallet(setSignInStage, controller.signal, network)
      if (controller.signal.aborted) return false
      setSignInStage('profile')
      const existing = await fetchProfile()
      if (controller.signal.aborted) return false
      setProfile(existing)
      setSession(current)
      return true
    } catch (err) {
      if (controller.signal.aborted) return false
      disconnect()
      setError(err instanceof Error ? err.message : 'Could not connect the wallet.')
      return false
    } finally {
      if (attempt.current === controller) {
        attempt.current = undefined
        setSignInStage(undefined)
      }
    }
  }

  async function register(name: string, role: Role) {
    if (!session) throw new Error('Connect a wallet first.')
    setRegistering(true)
    setError(null)
    try {
      await registerIdentity(name, role)
      setProfile({ name, role, identityKey: session.identityKey })
    } finally {
      setRegistering(false)
    }
  }

  async function resetProfile() {
    await deleteProfile()
    setProfile(null)
    setError(null)
  }

  return {
    wallet: session?.wallet ?? null, identityKey: session?.identityKey ?? null,
    connected: !!session, connecting: !!signInStage, signInStage, endingSoon,
    registered: !!profile, registering, profile, role: profile?.role ?? 'patient',
    network: session?.network ?? network, selectNetwork, enabledNetworks,
    connect, register, resetProfile, disconnect, error,
  }
}

const WalletContext = createContext<ReturnType<typeof useSession> | null>(null)

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const value = useSession()
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const value = useContext(WalletContext)
  if (!value) throw new Error('Missing wallet provider')
  return value
}
