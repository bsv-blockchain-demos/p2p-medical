import { useEffect, useRef, useState } from 'react'
import { CloudUpload, FileText, FlaskConical, HardDrive, Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { cn, formatFileSize } from '@/lib/utils'
import { ACCEPTED_TYPES, MAX_FILE_SIZE, validateFile } from '@/services/files'
import { getProviders } from '@/services/storage'
import { getActiveNetwork } from '@/services/wallet'
import type { ShareInput } from '@/services/types'

export const retentionOptions = [
  { label: '1 day', minutes: 1440 },
  { label: '1 week', minutes: 10080 },
  { label: '1 month', minutes: 43200 },
  { label: '3 months', minutes: 129600 },
  { label: '6 months', minutes: 262800 },
  { label: '1 year', minutes: 525600 },
  { label: '5 years', minutes: 2628000 },
  { label: '10 years', minutes: 5256000 },
]

export const fileTypes = { other: 'Other', report: 'Report', scan: 'Scan', xray: 'X-ray' }
export type FileSelection = Omit<ShareInput, 'recipientKey' | 'file'> & { file: File | null }

async function generateSample(): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = 1440
  canvas.height = 860
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Sample generation is unavailable. Choose a synthetic file instead.')
  ctx.scale(2, 2)
  ctx.fillStyle = '#f0f6ff'
  ctx.fillRect(0, 0, 720, 430)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(22, 22, 676, 386, 20)
  ctx.fill()
  ctx.fillStyle = '#215cde'
  ctx.fillRect(54, 64, 30, 10)
  ctx.fillRect(64, 54, 10, 30)
  ctx.fillStyle = '#102949'
  ctx.font = 'bold 20px system-ui'
  ctx.fillText('P2P Medical', 97, 76)
  ctx.font = 'bold 36px system-ui'
  ctx.fillText('Synthetic sample', 54, 149)
  ctx.font = '18px system-ui'
  ctx.fillStyle = '#465c75'
  ctx.fillText('This demo file contains no patient data.', 54, 182)
  ctx.fillStyle = '#eff6ff'
  ctx.fillRect(54, 216, 612, 160)
  ctx.fillStyle = '#d3e5fc'
  for (let x = 54; x <= 666; x += 12) ctx.fillRect(x, 216, 1, 160)
  for (let y = 224; y <= 368; y += 12) ctx.fillRect(54, y, 612, 1)
  const ink = ctx.createLinearGradient(54, 0, 666, 0)
  ink.addColorStop(0, '#215cde')
  ink.addColorStop(1, '#04847d')
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(54, 296)
  for (let x = 54; x < 666; x += 153) {
    for (const [dx, dy] of [[22, 0], [32, -10], [43, 0], [54, 0], [61, 10], [70, -55], [79, 34], [87, 0], [98, 0], [112, -18], [126, 0], [153, 0]]) {
      ctx.lineTo(x + dx, 296 + dy)
    }
  }
  ctx.stroke()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not generate a sample. Choose a synthetic file instead.')
  return new File([blob], 'synthetic-sample.png', { type: 'image/png' })
}

interface FileProps {
  value: FileSelection
  onChange: (value: FileSelection) => void
}

export default function ImageUpload({ value, onChange }: FileProps) {
  const { file, fileType, retentionPeriod } = value
  const mainnet = getActiveNetwork() === 'mainnet'
  const [dragging, setDragging] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const browse = useRef<HTMLButtonElement>(null)
  const request = useRef(0)

  useEffect(() => () => { request.current++ }, [])
  useEffect(() => {
    const url = file?.type.startsWith('image/') ? URL.createObjectURL(file) : ''
    setPreview(url)
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [file])

  async function selectFile(source: FileList | 'sample') {
    if (source.length === 0) return
    const id = ++request.current
    setError('')
    setChecking(true)
    onChange({ ...value, file: null })
    try {
      if (source !== 'sample' && source.length !== 1) throw new Error('Choose one file per share.')
      const next = source === 'sample' ? await generateSample() : source[0]
      await validateFile(next)
      if (request.current === id) onChange({ ...value, file: next })
    } catch (err) {
      if (request.current === id) setError(err instanceof Error ? err.message : 'Could not read the selected file.')
    } finally {
      if (request.current === id) setChecking(false)
    }
  }

  return (
    <section className="panel space-y-5" aria-labelledby="upload-heading">
      <h2 id="upload-heading" className="flex items-center gap-3 text-lg font-semibold tracking-tight">
        <span className="step-number">2</span> Attach a synthetic file
      </h2>
      <div onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof window.Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void selectFile(event.dataTransfer.files)
        }}
        className={cn(
          'rounded-xl border border-dashed p-4 transition-colors sm:px-6',
          dragging ? 'border-primary bg-secondary ring-2 ring-primary' : file ? 'border-solid bg-muted/50' : 'border-primary/40 bg-secondary/40 py-6',
        )}>
        <input type="file" hidden ref={input} accept={ACCEPTED_TYPES.join(',')} aria-label="Sample file"
          onChange={(event) => {
            if (event.currentTarget.files) void selectFile(event.currentTarget.files)
            event.currentTarget.value = ''
          }} />
        <div role="status" aria-atomic="true">
          {dragging || checking || !file ? (
            <div className="space-y-1 text-center">
              <span className="mb-2 inline-flex h-11 w-11 items-center justify-center rounded-xl border bg-card text-primary shadow-sm">
                {checking ? <Loader2 aria-hidden="true" className="h-6 w-6 motion-safe:animate-spin" />
                  : <CloudUpload aria-hidden="true" className="h-6 w-6" />}
              </span>
              <p className="font-semibold">{dragging ? 'Drop the file here' : checking ? 'Checking file…' : 'Drag and drop a file here'}</p>
              <p id="file-guidance" className="hint">One JPEG, PNG or PDF up to {MAX_FILE_SIZE / 1024 ** 2} MiB</p>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              {preview ? <img className="h-14 w-16 shrink-0 rounded-lg border bg-card object-contain" alt="" src={preview} />
                : <span className="icon-tile"><FileText aria-hidden="true" className="h-5 w-5" /></span>}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold"><bdi>{file.name}</bdi></p>
                <p className="hint mt-0.5">{formatFileSize(file.size)} · {file.type.split('/')[1].toUpperCase()}</p>
              </div>
              <Button type="button" size="icon" variant="ghost" aria-label="Remove file" onClick={() => {
                onChange({ ...value, file: null })
                browse.current?.focus()
              }}>
                <X aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button type="button" ref={browse} variant="outline" disabled={checking} onClick={() => input.current?.click()}
            aria-describedby={file ? undefined : 'file-guidance'} className="w-full bg-card sm:w-auto">
            {file ? 'Replace file' : 'Choose file'}
          </Button>
          <Button type="button" variant="secondary" className="w-full gap-2 sm:w-auto" disabled={checking} onClick={() => void selectFile('sample')}>
            <FlaskConical aria-hidden="true" className="h-4 w-4" /> Use sample PNG
          </Button>
        </div>
      </div>
      {error && <p role="alert" className="error-note">{error}</p>}
      <fieldset disabled={checking} className="min-w-0 space-y-4">
        <legend className="sr-only">File settings</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="min-w-0 text-sm font-medium">File category
            <Select className="mt-1.5" value={fileType} onChange={(event) => onChange({ ...value, fileType: event.target.value as FileSelection['fileType'] })}>
              {Object.entries(fileTypes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </Select>
          </label>
          <label className="min-w-0 text-sm font-medium">Requested retention
            <Select className="mt-1.5" aria-describedby="retention-note" value={retentionPeriod}
              onChange={(event) => onChange({ ...value, retentionPeriod: Number(event.target.value) })}>
              {retentionOptions.map(({ label, minutes }) => <option key={minutes} value={minutes}>{label}</option>)}
            </Select>
          </label>
        </div>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium">Encrypted storage</legend>
          <div className="grid gap-2">
            {getProviders().map(({ id, label }) => (
              <label className="check-label min-w-0 has-[:checked]:border-primary/40 has-[:checked]:bg-secondary/40" key={id}>
                <input type="checkbox" checked={value.providers.includes(id)}
                  onChange={(event) => onChange({
                    ...value,
                    providers: event.target.checked ? [...value.providers, id] : value.providers.filter((p) => p !== id),
                  })} />
                <span className="flex min-w-0 flex-1 items-start gap-2">
                  <HardDrive aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span>
                    {label}{id !== 'local' && ' (external)'}
                    {id !== 'local' && mainnet && <strong className="block text-amber-900 dark:text-amber-200">May charge real BSV</strong>}
                  </span>
                </span>
                {id === 'local' && (
                  <span className="shrink-0 text-xs font-semibold leading-6 text-emerald-800 dark:text-emerald-300">No fee</span>
                )}
              </label>
            ))}
          </div>
          {!value.providers.length && <p role="alert" className="error-note mt-2">Select at least one storage provider.</p>}
          <p id="retention-note" className="hint mt-2">Expiry limits access in the demo. Downloaded copies can remain.</p>
          {value.providers.some((id) => id !== 'local') && (
            <p role="status" className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
              Each external provider receives an encrypted copy and may charge {mainnet ? 'real BSV on Mainnet' : 'testnet funds'}. Check each wallet request. Storage time is a request only.
            </p>
          )}
        </fieldset>
      </fieldset>
    </section>
  )
}
