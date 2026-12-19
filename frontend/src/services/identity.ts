import { api, request } from './api'
import { checkedWallet } from './wallet'

export interface UserProfile {
  name: string
  role: 'patient' | 'doctor'
  identityKey: string
}
export interface IdentityResult {
  name: string
  publicKey: string
  role: 'doctor'
}

export function fetchProfile() {
  return api<UserProfile | null>('/identity/profile')
}

export async function registerIdentity(name: string, role: UserProfile['role']) {
  await checkedWallet()
  await request('/identity/register', { name, role })
}

export function searchIdentity(query: string) {
  return api<IdentityResult[]>('/identity/search?q=' + encodeURIComponent(query.trim()))
}

export async function deleteProfile() {
  await checkedWallet()
  await request('/identity/profile', undefined, 'DELETE')
}
