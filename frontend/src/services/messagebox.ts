import type { MedicalToken } from './types'
import { checkedWallet, serviceWallet } from './wallet'

export async function sendNotification(share: MedicalToken) {
  const { MessageBoxClient } = await import('@bsv/message-box-client')
  const network = share.network ?? 'testnet'
  const wallet = await checkedWallet(share.senderKey, network)
  const host = 'https://message-box-eu-1.bsvb.tech'
  const client = new MessageBoxClient({ host, walletClient: serviceWallet(wallet) })
  try {
    const result = await client.sendMessage({
      recipient: share.recipientKey, messageBox: network === 'mainnet' ? 'demo_mainnet_shares' : 'demo_shares',
      body: { shareId: share.shareId, network },
      skipEncryption: false, maximumPayment: 0,
    }, host)
    if (!result.messageId || result.status !== 'success') throw new Error()
  } catch {
    throw new Error('The notification was not confirmed. Your file is still in the demo inbox.')
  }
}
