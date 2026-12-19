import { ProtoWallet, Utils, type WalletClient } from '@bsv/sdk'
import type { ShareRecord } from './types'

const verifier = new ProtoWallet('anyone')

export function encode(data: Uint8Array) {
  const blocks: string[] = []
  for (let i = 0; i < data.length; i += 0x6000) {
    blocks.push(btoa(String.fromCharCode(...data.subarray(i, i + 0x6000))))
  }
  return blocks.join('')
}

export async function hashContent(data: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(data))
  return Utils.toHex(Array.from(new Uint8Array(digest)))
}

export type Envelope = Omit<ShareRecord, 'createdAt' | 'signature'>
export function shareMessage(s: Envelope) {
  // Preserve the signed bytes of existing testnet shares and bind mainnet to its own domain.
  const prefix = s.network === 'mainnet' ? ['share-v2', 'mainnet'] : ['share-v1']
  return Array.from(new TextEncoder().encode(JSON.stringify([...prefix, s.shareId, s.senderKey,
    s.recipientKey, s.contentHash, s.encryptedMetadata, s.expiresAt, s.local])))
}

export async function signShare(wallet: WalletClient, s: Envelope) {
  const { signature } = await wallet.createSignature({
    data: shareMessage(s), protocolID: [1, 'demo file signature'], keyID: s.shareId, counterparty: 'anyone',
  })
  return Utils.toHex(signature)
}

export async function verifyShare(s: ShareRecord) {
  try {
    const { valid } = await verifier.verifySignature({
      data: shareMessage(s), protocolID: [1, 'demo file signature'], keyID: s.shareId,
      counterparty: s.senderKey, signature: Utils.toArray(s.signature, 'hex'),
    })
    if (!valid) throw new Error()
  } catch {
    throw new Error('The signed file details could not be verified.')
  }
}
