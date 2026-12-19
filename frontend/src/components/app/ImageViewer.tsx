import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, ArrowDownLeft, ArrowUpRight, CheckCircle2, Clock3, Download, Eye, EyeOff, FileLock2,
  FileText, History, ImageOff, LoaderCircle, LockKeyholeOpen, RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyValue } from '@/components/ui/CopyValue'
import { useWallet } from '@/context/WalletContext'
import { useInbox } from '@/pages/MainApp'
import { cn, formatFileSize, formatTimestamp } from '@/lib/utils'
import { openFile, queryFileViews, recordView } from '@/services/tokens'
import type { FileMetadata, MedicalToken, ViewEvent } from '@/services/types'
import { ProofDetails, ReceiptActions } from './UploadProgress'
import { fileTypes } from './ImageUpload'
import { actionError } from './actionError'
import { useExpiry, usePageFocus, usePages } from './usePages'

interface ViewerProps {
  token: MedicalToken
  names: Map<string, string>
  onBack: () => void
  onChange: () => void
  backLabel: string
}

interface Preview {
  url: string
  metadata: FileMetadata
}

function DecryptedFile({ url, metadata, hide }: Preview & { hide: () => void }) {
  const [failed, setFailed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const image = metadata.mimeType.startsWith('image/')
  useEffect(() => { heading.current?.focus() }, [])
  return (
    <div className="space-y-4 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="font-semibold" tabIndex={-1} ref={heading}><bdi>{metadata.fileName}</bdi></h3>
          <p className="hint mt-1">{fileTypes[metadata.fileType]} · {formatFileSize(metadata.fileSizeBytes)} · {metadata.mimeType}</p>
        </div>
        <Button variant="outline" onClick={hide}><EyeOff aria-hidden="true" /> Hide file</Button>
      </div>
      {failed ? (
        <p className="info-note flex items-start gap-2" role="status">
          <ImageOff className="h-5 w-5 shrink-0" aria-hidden="true" />
          Your browser could not show this preview. You can still download the file.
        </p>
      ) : image ? (
        <div className="rounded-xl border bg-muted p-2">
          <img src={url} alt="Decrypted sample" onError={() => setFailed(true)}
            className="mx-auto max-h-[60vh] rounded-lg object-contain" />
        </div>
      ) : (
        <details className="rounded-xl border bg-muted">
          <summary className="min-h-11 cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold">
            <FileText className="mx-1 inline h-4 w-4" aria-hidden="true" /> Preview PDF
          </summary>
          <p className="hint px-4 pb-3">If your browser blocks the preview, use the download link below.</p>
          <iframe src={url} title="Decrypted sample PDF" sandbox="" onError={() => setFailed(true)}
            className="h-[55vh] w-full rounded-b-xl border-t" />
        </details>
      )}
      <div>
        <a className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          download={metadata.fileName} href={url}>
          <Download aria-hidden="true" className="h-4 w-4 shrink-0" /> Download decrypted file
        </a>
        <p className="hint mt-2">Downloaded copies stay on this device after logout.</p>
      </div>
    </div>
  )
}

type Reports = ReturnType<typeof usePages<ViewEvent>>

function ViewHistory({ history, names }: { history: Reports, names: Map<string, string> }) {
  const { identityKey } = useWallet()
  const { items, load, phase, cursor, loading, loadedAt } = history
  const focus = usePageFocus(phase)
  return (
    <section className="panel space-y-4" aria-labelledby="view-history">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="view-history" className="flex items-center gap-2 text-lg font-semibold">
          <History className="h-5 w-5 text-primary" aria-hidden="true" /> View history
        </h2>
        <Button variant="ghost" className="text-primary" disabled={loading} onClick={() => void load()}>
          <RefreshCw aria-hidden="true" className={cn('h-4 w-4', phase === 'loading' && 'motion-safe:animate-spin')} />
          Refresh history
        </Button>
      </div>
      {phase === 'failed' && (
        <p role="alert" className="error-note">
          View history unavailable. Refresh to retry. {loadedAt && 'Previously loaded reports may be out of date.'}
        </p>
      )}
      {!items.length && phase === 'ready' && (
        <div className="flex items-center gap-3 rounded-xl bg-muted p-4">
          <EyeOff aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
          <p className="text-sm font-medium" role="status">No views reported yet.</p>
        </div>
      )}
      {!!items.length && (
        <ol className="divide-y border-y text-sm" aria-label="Reported views" aria-busy={loading}>
          {items.map((event, index) => (
            <li className="flex flex-wrap items-center justify-between gap-2 py-3" key={index}
              tabIndex={-1} ref={el => focus.mark(index, el)}>
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <Eye aria-hidden="true" className="h-4 w-4 shrink-0 text-teal-800 dark:text-teal-200" />
                <bdi>{event.accessedBy === identityKey ? 'Your wallet' : names.get(event.accessedBy) || 'Recipient'}</bdi>
              </span>
              <time className="text-muted-foreground" dateTime={new Date(event.timestamp).toISOString()}>
                {formatTimestamp(event.timestamp)}
              </time>
            </li>
          ))}
        </ol>
      )}
      {loading && (
        <p role="status" className="hint flex items-center gap-2">
          <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
          {phase === 'more' ? 'Loading more reports…' : loadedAt ? 'Refreshing reports…' : 'Loading reports…'}
        </p>
      )}
      {phase === 'failed-more' && <p role="alert" className="error-note">Could not load more reports. Retry from this page.</p>}
      {cursor && <Button variant="outline" className="w-full" disabled={loading} onClick={event => {
        focus.remember(event.currentTarget, items.length)
        void load(cursor)
      }}>
        {phase === 'failed-more' ? 'Retry loading reports' : 'Load more reports'}
      </Button>}
      <p className="hint">Only views reported to the demo server appear here. A file can be opened without a report.</p>
    </section>
  )
}

export default function ImageViewer({ token, names, onBack, onChange, backLabel }: ViewerProps) {
  const { identityKey } = useWallet()
  const { refreshCount } = useInbox()
  const [content, setContent] = useState<Preview>()
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const [report, setReport] = useState<'idle' | 'pending' | 'failed' | 'saved'>('idle')
  const viewId = useRef('')
  const active = useRef(false)
  const objectUrl = useRef('')
  const heading = useRef<HTMLHeadingElement>(null)
  const fileHeading = useRef<HTMLHeadingElement>(null)
  const { shareId, recipientKey, senderKey } = token
  const recipient = identityKey === recipientKey
  const peer = recipient ? senderKey : recipientKey
  const peerLabel = recipient ? 'sender' : 'recipient'
  const Direction = recipient ? ArrowDownLeft : ArrowUpRight
  const expired = useExpiry(token.expiresAt)
  const fetchViews = useCallback((cursor?: string) => queryFileViews(shareId, cursor), [shareId])
  const history = usePages(fetchViews)

  const revoke = useCallback(() => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    objectUrl.current = ''
  }, [])

  useEffect(() => {
    active.current = true
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
    return () => {
      active.current = false
      revoke()
    }
  }, [revoke])

  useEffect(() => {
    if (expired) {
      revoke()
      setContent(undefined)
    }
  }, [expired, revoke])

  async function saveReport() {
    setReport('pending')
    onChange()
    try {
      await recordView(shareId, viewId.current)
      if (!active.current) return
      setReport('saved')
      refreshCount()
      void history.load()
    } catch {
      if (active.current) setReport('failed')
    }
  }

  async function decrypt() {
    if (!recipient || opening || content || Date.now() >= token.expiresAt) return
    setError('')
    setReport('idle')
    setOpening(true)
    try {
      const { metadata, blob } = await openFile(token)
      if (!active.current || Date.now() >= token.expiresAt) return
      viewId.current = crypto.randomUUID()
      objectUrl.current = URL.createObjectURL(blob)
      setContent({ url: objectUrl.current, metadata })
      void saveReport()
    } catch (err) {
      if (active.current) setError(actionError(err, 'Could not verify and open this file. Check the sender, your wallet and your connection.'))
    } finally {
      if (active.current) setOpening(false)
    }
  }

  function hide() {
    revoke()
    setContent(undefined)
    fileHeading.current?.focus()
  }

  return (
    <div className="space-y-5">
      <header>
        <Button variant="ghost" className="-ml-3 px-3 text-primary" disabled={report === 'pending'} onClick={onBack}>
          <ArrowLeft aria-hidden="true" /> {backLabel}
        </Button>
        <h1 ref={heading} className="page-heading mt-2" tabIndex={-1}>{recipient ? 'Received share' : 'Sent share'}</h1>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <section className="panel space-y-5" aria-labelledby="share-peer">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="icon-tile shrink-0"><Direction aria-hidden="true" className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <p className="hint">{recipient ? 'From' : 'To'}</p>
                  <h2 className="text-lg font-semibold" id="share-peer">
                    <bdi>{names.get(peer) || (recipient ? 'Sender wallet' : 'Recipient wallet')}</bdi>
                  </h2>
                </div>
              </div>
              <CopyValue value={peer} label={peerLabel + ' public key'} />
            </div>

            {expired ? (
              <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                <Clock3 className="h-5 w-5 shrink-0" aria-hidden="true" />
                Access to this sample has expired. The share details and view history remain available.
              </p>
            ) : recipient ? (
              <div className="space-y-3 border-t pt-5">
                <h2 className="flex items-center gap-2 text-lg font-semibold" ref={fileHeading} tabIndex={-1}>
                  {content ? <LockKeyholeOpen aria-hidden="true" className="h-5 w-5 text-primary" />
                    : <FileLock2 aria-hidden="true" className="h-5 w-5 text-primary" />}
                  {content ? 'Decrypted file' : 'Encrypted file'}
                </h2>
                {!content && (
                  <>
                    <p className="hint">Check the full key with the sender. The app verifies the file, asks your wallet to decrypt it and reports the view to the demo server. The sender can see that report.</p>
                    {error && <p role="alert" className="error-note">{error}</p>}
                    {opening && report === 'idle' && <p className="hint" role="status">Check your wallet for a permission request.</p>}
                    <Button className="w-full sm:w-auto" disabled={opening || report === 'pending' || report === 'failed'} onClick={decrypt}>
                      {opening ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <LockKeyholeOpen aria-hidden="true" />}
                      {opening ? 'Opening file…' : error ? 'Retry decryption' : 'Decrypt file'}
                    </Button>
                  </>
                )}
              </div>
            ) : (
              <p className="info-note">Only the recipient can open the file here. Check the view history below for reports from their wallet.</p>
            )}
            {report === 'pending' && <p className="hint flex items-center gap-2" role="status">
              <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" /> Saving view report…
            </p>}
            {report === 'failed' && (
              <div className="error-note space-y-3" role="alert">
                <p>Your file opened but the view report is unconfirmed. The inbox and audit may be out of date.</p>
                <Button variant="outline" onClick={saveReport}>Retry view report</Button>
              </div>
            )}
            {report === 'saved' && <p className="success-note flex items-start gap-2" role="status">
              <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0" /> View reported to the demo server.
            </p>}
            {content && !expired && <DecryptedFile {...content} hide={hide} />}
          </section>
          <ViewHistory history={history} names={names} />
        </div>

        <div className="min-w-0 space-y-5">
          <section className="panel space-y-4" aria-labelledby="share-details">
            <h2 className="text-lg font-semibold" id="share-details">Share details</h2>
            <dl className="space-y-4 text-sm">
              <div className="space-y-1">
                <dt className="text-muted-foreground">Shared</dt>
                <dd className="font-medium"><time dateTime={new Date(token.createdAt).toISOString()}>{formatTimestamp(token.createdAt)}</time></dd>
              </div>
              <div className="space-y-1">
                <dt className="text-muted-foreground">Requested expiry</dt>
                <dd className="font-medium"><time dateTime={new Date(token.expiresAt).toISOString()}>{formatTimestamp(token.expiresAt)}</time></dd>
              </div>
              <div className="space-y-2 border-t pt-4">
                <dt className="font-medium">Share ID</dt>
                <dd><CopyValue value={shareId} label="share ID" /></dd>
              </div>
              <div className="space-y-2">
                <dt className="font-medium">Your wallet <span className="font-normal text-muted-foreground">· {recipient ? 'Recipient' : 'Sender'} · BSV {token.network ?? 'testnet'}</span></dt>
                <dd><CopyValue value={recipient ? recipientKey : senderKey} label="your public key" /></dd>
              </div>
            </dl>
            {token.proof && (recipient || expired) && <div className="border-t pt-4"><ProofDetails proof={token.proof} network={token.network} /></div>}
          </section>
          {!recipient && !expired && <ReceiptActions token={token} onProofChange={onChange} />}
        </div>
      </div>
    </div>
  )
}
