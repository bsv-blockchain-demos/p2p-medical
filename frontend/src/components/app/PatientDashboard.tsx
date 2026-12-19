import { useRef, useState } from 'react'
import { Clock3, FileText, HardDrive, LockKeyhole, UserRound } from 'lucide-react'
import { useWallet } from '@/context/WalletContext'
import { Button } from '@/components/ui/button'
import { CopyValue } from '@/components/ui/CopyValue'
import { cn, formatFileSize } from '@/lib/utils'
import { createShareAttempt } from '@/services/tokens'
import { getProviders } from '@/services/storage'
import type { IdentityResult } from '@/services/identity'
import type { ShareAttempt, ShareInput } from '@/services/types'
import RecipientSearch from './RecipientSearch'
import ImageUpload, { fileTypes, retentionOptions, type FileSelection } from './ImageUpload'
import UploadProgress from './UploadProgress'

interface Submission {
  input: ShareInput
  recipient: IdentityResult
  attempt: ShareAttempt
}

function emptySelection(): FileSelection {
  return { file: null, fileType: 'other', providers: ['local'], retentionPeriod: 10080 }
}

function Summary({ selection, recipient }: { selection: FileSelection, recipient: IdentityResult | null }) {
  const { identityKey, profile, network } = useWallet()
  const { file, fileType, retentionPeriod } = selection
  const destinations = getProviders().filter((provider) => selection.providers.includes(provider.id))
  return (
    <dl className="space-y-4 text-sm">
      <div>
        <dt className="sr-only">Sender</dt>
        <dd>
          <details className="rounded-lg bg-muted px-3.5">
            <summary className="py-3 text-muted-foreground">From <bdi className="font-semibold text-foreground">{profile?.name}</bdi> · BSV {network}</summary>
            {identityKey && <CopyValue value={identityKey} label="sender public key" className="pb-3" />}
          </details>
        </dd>
      </div>
      <div className="relative pl-7">
        <dt className="font-medium text-muted-foreground">
          <UserRound className="absolute left-0 top-0.5 h-[17px] w-[17px]" aria-hidden="true" /> Recipient
        </dt>
        <dd className="mt-1">
          {recipient ? (
            <>
              <bdi className="font-semibold">{recipient.name}</bdi> · Doctor (unverified)
              <code className="key-value mt-2">{recipient.publicKey}</code>
            </>
          ) : 'Choose a demo doctor'}
        </dd>
      </div>
      <div className="relative pl-7">
        <dt className="font-medium text-muted-foreground">
          <FileText className="absolute left-0 top-0.5 h-[17px] w-[17px]" aria-hidden="true" /> File
        </dt>
        <dd className="mt-1">
          {file ? (
            <>
              <bdi className="block font-semibold">{file.name}</bdi>
              <span className="text-muted-foreground">{formatFileSize(file.size)} · {fileTypes[fileType]}</span>
            </>
          ) : 'Attach a synthetic file'}
        </dd>
      </div>
      <div className="relative flex flex-wrap justify-between gap-x-2 gap-y-1 pl-7">
        <dt className="font-medium text-muted-foreground">
          <HardDrive className="absolute left-0 top-0.5 h-[17px] w-[17px]" aria-hidden="true" /> Storage
        </dt>
        <dd className="min-w-0 font-semibold">{destinations.map(({ label }) => label).join(', ') || 'Choose a provider'}</dd>
      </div>
      <div className="relative flex flex-wrap justify-between gap-x-2 gap-y-1 pl-7">
        <dt className="font-medium text-muted-foreground">
          <Clock3 className="absolute left-0 top-0.5 h-[17px] w-[17px]" aria-hidden="true" /> Requested retention
        </dt>
        <dd className="font-semibold">{retentionOptions.find((option) => option.minutes === retentionPeriod)?.label}</dd>
      </div>
    </dl>
  )
}

export default function PatientDashboard() {
  const { network } = useWallet()
  const [recipient, setRecipient] = useState<IdentityResult | null>(null)
  const [selection, setSelection] = useState(emptySelection)
  const [confirmed, setConfirmed] = useState(false)
  const [submission, setSubmission] = useState<Submission>()
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  const input: ShareInput | null = recipient && selection.file && selection.providers.length
    ? { ...selection, file: selection.file, recipientKey: recipient.publicKey } : null

  function prepare() {
    if (!input || !recipient || !confirmed || submission) return
    try {
      setSubmission({ input, recipient, attempt: createShareAttempt(input) })
      heading.current?.focus()
    } catch {
      setError('Could not prepare the share. Check your wallet and try again.')
    }
  }

  function resetConfirmation() {
    setConfirmed(false)
    setError('')
  }

  function newShare() {
    setSubmission(undefined)
    setSelection(emptySelection())
    setRecipient(null)
    resetConfirmation()
    heading.current?.focus()
  }

  const summary = (
    <section aria-labelledby="summary-heading" className={cn(
      'panel space-y-5 lg:sticky lg:top-14 [@media(max-height:780px)]:static',
      submission && 'lg:row-span-2',
    )}>
      <div className="space-y-4">
        <h2 id="summary-heading" className="flex items-center gap-3 text-lg font-semibold tracking-tight">
          {!submission && <span className="step-number">3</span>}
          {submission ? 'Share details' : input ? 'Review before sending' : 'Share summary'}
        </h2>
        {!submission && (
          <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
            {[recipient, selection.file && selection.providers.length, confirmed].map((done, index) => (
              <span key={index} className={cn('h-1 rounded-full transition-colors', done ? 'bg-primary' : 'bg-border')} />
            ))}
          </div>
        )}
      </div>
      <Summary selection={submission?.input ?? selection} recipient={submission?.recipient ?? recipient} />
      {!submission && (
        <div className="space-y-4 border-t pt-4">
          <p className="hint">
            The demo server records both wallet keys, the encrypted file’s hash, timing and reported views. A public proof and notification are optional after sharing.
          </p>
          <p role="status" className="sr-only">
            {input ? 'Ready for review. Confirm the details before sharing.' : 'Choose a recipient, a file and storage to continue.'}
          </p>
          {input && (
            <label className="check-label">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              <span>
                I checked the full key with the recipient, chose the storage destinations and used synthetic data only.
                {network === 'mainnet' && selection.providers.some(id => id !== 'local') && (
                  <strong className="mt-1 block">I understand each external provider may charge real BSV. I’ll review each payment in my wallet.</strong>
                )}
              </span>
            </label>
          )}
          {error && <p role="alert" className="error-note">{error}</p>}
          <Button disabled={!input || !confirmed} className="w-full" size="lg" onClick={prepare}>
            <LockKeyhole aria-hidden="true" /> Encrypt &amp; share
          </Button>
        </div>
      )}
    </section>
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 ref={heading} tabIndex={-1} className="page-heading">Share a demo file</h1>
        <p className="page-subtitle">
          {submission ? 'Track this share and check the details you confirmed.'
            : 'Your wallet encrypts the file and its details for the selected demo doctor.'}
        </p>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(22rem,1fr)] lg:gap-6">
        {submission ? (
          <UploadProgress attempt={submission.attempt} newShare={newShare} summary={summary} />
        ) : (
          <>
            <div className="min-w-0 space-y-5">
              <RecipientSearch recipient={recipient} onSelect={(next) => {
                setRecipient(next)
                resetConfirmation()
              }} />
              <ImageUpload value={selection} onChange={(next) => {
                setSelection(next)
                resetConfirmation()
              }} />
            </div>
            {summary}
          </>
        )}
      </div>
    </div>
  )
}
