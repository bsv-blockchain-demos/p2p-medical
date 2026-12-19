import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, CheckCircle2, CircleAlert, Clock3, FileCheck2, Loader2, Mail, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyValue } from '@/components/ui/CopyValue'
import { Modal } from '@/components/ui/Modal'
import { cn, formatTimestamp } from '@/lib/utils'
import { notifyRecipient, publishProof } from '@/services/tokens'
import type { MedicalToken, Network, Proof, SendStage, ShareAttempt, StoragePayment } from '@/services/types'
import { actionError } from './actionError'

const steps: { stage: SendStage, title: string, detail: string }[] = [
  { stage: 'encrypting', title: 'Encrypt the file', detail: 'Check your wallet for an encryption request.' },
  { stage: 'uploading', title: 'Prepare storage and sign', detail: 'Your wallet encrypts the file details and signs the share.' },
  { stage: 'saving', title: 'Save to the inbox', detail: 'Waiting for the demo server to confirm delivery.' },
]

function Spinner() {
  return <Loader2 aria-hidden="true" className="h-[18px] w-[18px] motion-safe:animate-spin" />
}

export function ProofDetails({ proof, network }: { proof: Proof, network?: Network }) {
  const confirmed = proof.status === 'confirmed'
  const conflict = proof.status === 'conflict'
  const Icon = confirmed ? CheckCircle2 : conflict ? CircleAlert : Clock3
  return (
    <div className="space-y-3">
      <div role="status" className={confirmed ? 'success-note' : conflict ? 'error-note' : 'info-note'}>
        <p className="flex items-start gap-2 font-semibold">
          <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          {network === 'mainnet' ? 'Mainnet' : 'Testnet'} {confirmed ? 'proof seen on the network'
            : conflict ? 'transaction rejected or in conflict' : 'proof pending'}
        </p>
        {conflict && <p className="mt-1">The share is still saved. Check the transaction in your wallet.</p>}
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium">Transaction ID and output index</p>
        <CopyValue label="transaction ID and output index" value={proof.txid + '.' + proof.vout} />
      </div>
    </div>
  )
}

interface ReceiptProps {
  token: MedicalToken
  newShare?: () => void
  onProofChange?: (proof: Proof) => void
}

// Both optional actions happen only on an explicit click, independently of inbox delivery.
export function ReceiptActions({ token, newShare, onProofChange }: ReceiptProps) {
  const network = token.network ?? 'testnet'
  const mainnet = network === 'mainnet'
  const [consent, setConsent] = useState(false)
  const [proof, setProof] = useState(token.proof)
  const [checking, setChecking] = useState(false)
  const [proofError, setProofError] = useState('')
  const [notification, setNotification] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const busy = checking || notification === 'sending'

  async function handleProof() {
    if ((!consent && !proof) || busy) return
    setChecking(true)
    setProofError('')
    try {
      const result = await publishProof(proof ? { ...token, proof } : token)
      setProof(result)
      onProofChange?.(result)
    } catch (err) {
      if (mainnet) setConsent(false)
      setProofError(actionError(err, 'Could not confirm the ' + network + ' proof. Check your wallet activity. Your share is saved.'))
    } finally {
      setChecking(false)
    }
  }

  async function notify() {
    if (busy || notification === 'sent') return
    setNotification('sending')
    try {
      await notifyRecipient(token)
      setNotification('sent')
    } catch {
      setNotification('error')
    }
  }

  return (
    <>
      <span role="status" className="sr-only">
        {checking ? 'Checking your ' + network + ' proof…' : notification === 'sending' ? 'Sending notification…' : ''}
      </span>
      {newShare && (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Button disabled={busy} onClick={newShare}>
              <Plus aria-hidden="true" /> Share another file
            </Button>
            {!busy && (
              <Link className="text-link inline-flex min-h-11 items-center gap-1 text-sm" to="/app/audit">
                View audit trail <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
          <section className="panel space-y-4">
            <h2 className="flex items-center gap-2.5 text-lg font-semibold">
              <Mail className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> Optional notification
            </h2>
            <p className="hint">The recipient can refresh their inbox now. If you send a notification, MessageBox receives both wallet addresses and the encrypted share ID.</p>
            {notification === 'sent' ? (
              <p role="status" className="success-note">MessageBox accepted the notification.</p>
            ) : (
              <>
                {notification === 'error' && (
                  <p role="alert" className="error-note">Could not confirm the notification. The file is already in the inbox. A retry may send a duplicate notification.</p>
                )}
                <Button variant="outline" disabled={busy} onClick={notify}>
                  {notification === 'sending' && <Spinner />}
                  {notification === 'sending' ? 'Sending…' : notification === 'error' ? 'Retry notification' : 'Notify via MessageBox'}
                </Button>
              </>
            )}
          </section>
        </>
      )}
      <section className="panel space-y-4">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold">
          <FileCheck2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          {proof ? (mainnet ? 'Mainnet proof' : 'Testnet proof') : 'Optional ' + network + ' proof'}
        </h2>
        {proof ? <ProofDetails proof={proof} network={network} /> : (
          <>
            <p className="hint">Publish a hash of the signed share on the public BSV {network}. Transaction timing and wallet activity may be visible. The proof cannot show whether anyone opened the file.</p>
            <label className="check-label">
              <input type="checkbox" disabled={busy} checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              <span>
                {mainnet && <strong className="mb-1 block text-amber-900 dark:text-amber-200">Mainnet uses real BSV.</strong>}
                I agree to publish this proof for 1 {network} satoshi plus the wallet fee. My wallet may pay immediately.
              </span>
            </label>
          </>
        )}
        {proof?.status === 'pending' && (
          <p className="hint">Checking status resubmits the same signed transaction. It does not create another payment.</p>
        )}
        {proofError && <p role="alert" className="error-note">{proofError}</p>}
        {(!proof || proof.status === 'pending') && (
          <Button variant="outline" disabled={busy || (!consent && !proof)} onClick={handleProof}>
            {checking && <Spinner />}
            {checking ? 'Checking proof…' : proof ? 'Check proof status' : proofError ? 'Retry proof' : 'Publish ' + network + ' proof'}
          </Button>
        )}
      </section>
    </>
  )
}

interface ProgressProps { attempt: ShareAttempt, newShare: () => void, summary?: ReactNode }

function StoragePaymentDialog({ payment, decide }: { payment: StoragePayment, decide: (approved: boolean) => void }) {
  const cancel = useRef<HTMLButtonElement>(null)
  const { provider, network, satoshis } = payment
  return (
    <Modal titleId="payment-title" onDismiss={() => decide(false)} initialFocus={cancel}>
      <div className="space-y-5 p-5 sm:p-7">
        <h2 id="payment-title" className="pr-10 text-2xl font-bold">Review storage payment</h2>
        <dl className="space-y-3 rounded-xl border bg-muted/50 p-4 text-sm">
          <div>
            <dt className="text-muted-foreground">External provider</dt>
            <dd className="break-all font-semibold"><bdi>{provider}</bdi></dd>
          </div>
          <div>
            <dt className="text-muted-foreground">BSV network</dt>
            <dd className="font-semibold">{network === 'mainnet' ? 'Mainnet' : 'Testnet'}</dd>
          </div>
          <div className="border-t pt-3">
            <dt className="text-muted-foreground">Amount</dt>
            <dd className="text-base font-semibold">{satoshis} {satoshis === 1 ? 'satoshi' : 'satoshis'} plus the wallet fee</dd>
          </div>
        </dl>
        <p className="hint">
          {network === 'mainnet' && <strong className="mb-1 block text-amber-900 dark:text-amber-200">Mainnet uses real BSV.</strong>}
          Approving authorises your wallet to pay this provider for encrypted storage. Your wallet may pay immediately.
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" ref={cancel} onClick={() => decide(false)}>Cancel</Button>
          <Button type="button" onClick={() => decide(true)}>Approve payment</Button>
        </div>
      </div>
    </Modal>
  )
}

export default function UploadProgress({ attempt, newShare, summary }: ProgressProps) {
  const [stage, setStage] = useState<SendStage>('encrypting')
  const [saved, setSaved] = useState<MedicalToken>()
  const [error, setError] = useState('')
  const [payment, setPayment] = useState<{ id: number, request: StoragePayment }>()
  const paymentId = useRef(0)
  const approval = useRef<(allowed: boolean) => void>()
  const mounted = useRef(false)
  const started = useRef(false)
  const current = steps.findIndex((item) => item.stage === stage)

  function approvePayment(request: StoragePayment): Promise<boolean> {
    if (!mounted.current || approval.current) return Promise.resolve(false)
    return new Promise(resolve => {
      approval.current = resolve
      // Remount the dialog for every quote so focus always starts on Cancel.
      setPayment({ id: ++paymentId.current, request })
    })
  }

  function decide(allowed: boolean) {
    const resolve = approval.current
    approval.current = undefined
    setPayment(undefined)
    resolve?.(allowed)
  }

  async function send() {
    setError('')
    try {
      setSaved(await attempt.send(setStage, approvePayment))
    } catch (err) {
      setError(actionError(err, 'Could not complete this share. Check the wallet request and your connection.'))
    }
  }

  useEffect(() => {
    // The parent creates a new attempt only after confirmation. Never restart it on effect replay.
    mounted.current = true
    if (!started.current) {
      started.current = true
      queueMicrotask(() => { if (mounted.current) void send() })
    }
    return () => {
      mounted.current = false
      approval.current?.(false)
      approval.current = undefined
    }
  }, [])

  const status = !saved ? (
    <section className="panel space-y-5">
      <h2 className="text-xl font-semibold">{error ? 'Share unconfirmed' : 'Sharing your file'}</h2>
      <ol aria-label="Sharing progress" className="space-y-4">
        {steps.map(({ stage: id, title, detail }, index) => {
          const active = index === current
          const done = index < current
          return (
            <li key={id} className="flex items-start gap-3" aria-current={active ? 'step' : undefined}>
              <span className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                done ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                  : active && error ? 'bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                    : active ? 'bg-secondary text-primary' : 'bg-muted text-muted-foreground',
              )}>
                {done ? <Check aria-label="Completed" className="h-4 w-4" />
                  : active ? (error ? <CircleAlert aria-label="Failed" className="h-4 w-4" /> : <Spinner />) : index + 1}
              </span>
              <div className="pt-1">
                <p className={cn('font-semibold', !active && 'text-muted-foreground')}>{title}</p>
                {active && !error && <p className="hint mt-1">{detail}</p>}
              </div>
            </li>
          )
        })}
      </ol>
      {error ? (
        <>
          <p role="alert" className="error-note">{error}</p>
          <p className="hint">Retry to resume this share. Before starting over, check Audit. Storage or inbox delivery may already have succeeded.</p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={send}><RotateCcw aria-hidden="true" /> Retry share</Button>
            <Button variant="outline" onClick={newShare}>Start over</Button>
          </div>
        </>
      ) : (
        <p role="status" className="info-note">
          <span className="sr-only">Step {current + 1} of {steps.length}. {steps[current].detail} </span>
          Keep this page open until the demo server confirms your share.
        </p>
      )}
    </section>
  ) : (
    <section className="panel space-y-5">
      <div role="status" className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          <CheckCircle2 aria-hidden="true" className="h-6 w-6" />
        </span>
        <div>
          <h2 className="text-xl font-semibold">Saved to the recipient’s inbox</h2>
          <p className="hint mt-1">The file is encrypted. Check Audit for any reported views.</p>
        </div>
      </div>
      <dl className="grid gap-4 border-t pt-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Shared</dt>
          <dd className="mt-0.5 font-medium">{formatTimestamp(saved.createdAt)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Requested expiry</dt>
          <dd className="mt-0.5 font-medium">{formatTimestamp(saved.expiresAt)}</dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="mb-1.5 text-muted-foreground">Share ID</dt>
          <dd><CopyValue label="share ID" value={saved.shareId} /></dd>
        </div>
      </dl>
    </section>
  )

  return (
    <>
      {status}
      {summary}
      {payment && <StoragePaymentDialog key={payment.id} payment={payment.request} decide={decide} />}
      {saved && (
        <div className="min-w-0 space-y-5">
          <ReceiptActions token={saved} newShare={newShare} />
        </div>
      )}
    </>
  )
}
