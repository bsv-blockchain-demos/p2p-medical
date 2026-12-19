export const networks = ['testnet', 'mainnet'] as const
export type Network = typeof networks[number]

export interface FileMetadata {
  fileType: 'xray' | 'scan' | 'report' | 'other'
  fileName: string
  mimeType: string
  fileSizeBytes: number
}
export interface ShareInput {
  file: File
  fileType: FileMetadata['fileType']
  recipientKey: string
  retentionPeriod: number // minutes
  providers: string[] // provider ids, at least one
}
export interface ShareRecord {
  network?: Network // Legacy shares belong to testnet.
  shareId: string
  senderKey: string
  recipientKey: string
  contentHash: string
  encryptedMetadata: string
  signature: string
  createdAt: number
  expiresAt: number
  local: boolean
}
export interface Proof {
  txid: string
  vout: number
  status: string
}
export interface MedicalToken extends ShareRecord {
  status: 'encrypted' | 'decrypted'
  timestamp: number
  proof?: Proof
}
export interface Page<T> { items: T[], nextCursor?: string }
export interface ViewEvent { accessedBy: string, timestamp: number }
export type SendStage = 'encrypting' | 'uploading' | 'saving'
export interface StoragePayment {
  provider: string
  network: Network
  satoshis: number
}
export type ApprovePayment = (request: StoragePayment) => Promise<boolean>
export interface ShareAttempt {
  send(onStage: (stage: SendStage) => void, approvePayment?: ApprovePayment): Promise<MedicalToken>
}
