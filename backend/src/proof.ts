import { createHash } from 'node:crypto'
import { ProtoWallet, PushDrop, Transaction } from '@bsv/sdk'
import { Router, json } from 'express'
import { rateLimit } from 'express-rate-limit'
import { shareMessage, verifySignature } from './auth.js'
import { getShare, onlyFields, setProof, type NetworkData, type ShareRecord, type Proof } from './routes/model.js'

const accepted = new Set(['SEEN_ON_NETWORK', 'SEEN_MULTIPLE_NODES', 'STUMP_PROCESSING', 'MINED', 'IMMUTABLE'])
const protocol = 'demo file proof'
const verifier = new ProtoWallet('anyone')

export function commitment(share: ShareRecord) {
  return createHash('sha256').update(shareMessage(share)).digest('hex')
}

// Bind exactly one canonical PushDrop output to this share and its authenticated sender.
// Allow standard wallet change, but never accept a client-supplied transaction ID as evidence.
export async function decodeProof(raw: string, share: ShareRecord) {
  if (typeof raw !== 'string' || !/^[a-f0-9]+$/.test(raw) || raw.length > 512_000) throw new Error('Invalid transaction')
  const tx = Transaction.fromHex(raw)
  if (!tx.inputs.length || tx.toHex() !== raw) throw new Error('Invalid serialisation')
  const hash = commitment(share)
  const { publicKey } = await verifier.getPublicKey({
    protocolID: [1, protocol], keyID: hash, counterparty: share.senderKey,
  })
  let vout = -1
  for (const [index, output] of tx.outputs.entries()) {
    const script = output.lockingScript
    if (/^76a914[a-f0-9]{40}88ac$/.test(script.toHex())) continue
    if (vout !== -1 || output.satoshis !== 1) throw new Error('Unexpected output')
    const { fields, lockingPublicKey } = PushDrop.decode(script)
    if (fields.length !== 2 || Buffer.from(fields[0]).toString() !== hash || lockingPublicKey.toString() !== publicKey) {
      throw new Error('Proof did not match share')
    }
    const signature = Buffer.from(fields[1]).toString('hex')
    await verifySignature(share.senderKey, protocol, hash, hash, signature)
    // Push 33-byte public key, CHECKSIG, 64-byte ASCII commitment, DER signature, 2DROP.
    const expected = '21' + publicKey + 'ac40' + Buffer.from(hash).toString('hex') +
      fields[1].length.toString(16).padStart(2, '0') + signature + '6d'
    if (expected !== script.toHex()) throw new Error('Non-canonical proof')
    vout = index
  }
  if (vout < 0) throw new Error('Missing proof')
  return { txid: tx.id('hex'), vout }
}

export async function broadcastStatus(base: string, raw: string, txid: string, transport = fetch) {
  // POST is provisional. Read the same broadcaster even if the transaction was already known.
  const options = { redirect: 'error' as const, signal: AbortSignal.timeout(12_000) }
  await transport(base + '/tx', { ...options, method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: raw })
    .then(r => r.body?.cancel()).catch(() => {})
  const response = await transport(base + '/tx/' + txid, options)
  if (!response.ok) return 'pending'
  const data = await response.json()
  if (data.txid !== txid) return 'pending'
  if ((data.competingTxs != null && (!Array.isArray(data.competingTxs) || data.competingTxs.length)) ||
      data.txStatus === 'DOUBLE_SPEND_ATTEMPTED' || data.txStatus === 'REJECTED') return 'conflict'
  return accepted.has(data.txStatus) ? 'confirmed' : 'pending'
}

export function proofRouter(data: NetworkData, base: string) {
  const router = Router()
  const { submissions } = data
  router.post('/shares/:shareId/proof', rateLimit({ windowMs: 60_000, limit: 12 }),
    json({ limit: '512kb', inflate: false }), async (req, res) => {
      const { shareId } = req.params
      if (typeof shareId !== 'string') return void res.sendStatus(400)
      // Only an explicit empty JSON object may retry a saved submission without its bytes.
      const body: unknown = req.body
      if (!onlyFields(body, ['raw']) || (body.raw !== undefined && (typeof body.raw !== 'string' || !body.raw))) {
        return void res.status(400).json({ error: 'Invalid proof request.' })
      }
      const actor = res.locals.identityKey
      const share = await getShare(data, shareId, actor)
      if (!share || share.senderKey !== actor) return void res.status(404).json({ error: 'Share unavailable.' })
      if (share.proof?.status === 'confirmed') return void res.json(share.proof)
      const { raw } = body
      let saved = await submissions.findOne({ _id: shareId })
      if (!saved) {
        if (raw === undefined) return void res.json({ status: 'missing' })
        let output
        try {
          output = await decodeProof(raw, share)
        } catch {
          return void res.status(400).json({ error: 'The transaction did not contain a valid signed proof for this share.' })
        }
        saved = await submissions.findOneAndUpdate({ _id: shareId },
          { $setOnInsert: { ...output, raw } }, { upsert: true, returnDocument: 'after' })
      }
      if (!saved || (raw && raw !== saved.raw)) {
        return void res.status(409).json({ error: 'A different proof already exists for this share.' })
      }
      const { txid, vout } = saved
      const proof: Proof = { txid, vout, status: 'pending' }
      await setProof(data, shareId, proof)
      try {
        proof.status = await broadcastStatus(base, saved.raw, txid)
      } catch {
        // Keep the exact signed bytes available for a user-requested retry.
      }
      if (proof.status !== 'pending') await setProof(data, shareId, proof)
      res.json((await getShare(data, shareId, actor))?.proof ?? proof)
    })
  return router
}
