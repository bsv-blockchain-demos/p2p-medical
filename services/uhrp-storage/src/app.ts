import { createHash, timingSafeEqual } from 'node:crypto'
import express, { type ErrorRequestHandler } from 'express'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'

const MAX_BYTES = 10 * 1024 * 1024 + 1024
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')

export function createStorage(s3: S3Client, bucket: string, token: string) {
  if (!/^\S{32,256}$/.test(token) || !bucket) {
    throw new Error('Configure SERVICE_TOKEN and S3_BUCKET for the standalone demo')
  }
  const app = express()
  app.disable('x-powered-by')
  app.get('/health', (_req, res) => { res.json({ status: 'ok', service: 'uhrp-storage' }) })
  app.use(rateLimit({ windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false }))
  const expected = Buffer.from('Bearer ' + token)
  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    const supplied = Buffer.from(req.get('authorization') || '')
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.status(401).json({ error: 'Operator authentication required' })
      return
    }
    next()
  })

  const upload = multer({ limits: { fileSize: MAX_BYTES, files: 1, fields: 0 } })
  const limitUploads = rateLimit({ windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false })
  app.post('/publishFile', limitUploads, upload.single('file'), async (req, res) => {
    const data = req.file?.buffer
    if (!data?.length) {
      res.status(400).json({ error: 'Provide non-empty ciphertext' })
      return
    }
    const hash = digest(data)
    await s3.send(new PutObjectCommand({
      Bucket: bucket,
      Key: 'uhrp/' + hash,
      Body: data,
      ContentType: 'application/octet-stream',
    }))
    res.json({ uhrpURL: 'uhrp://' + hash, hash, size: data.length })
  })

  app.get('/download/:hash', async (req, res) => {
    const { hash } = req.params
    if (!/^[0-9a-f]{64}$/.test(hash)) {
      res.status(400).json({ error: 'Invalid hash format' })
      return
    }
    const result = await s3.send(new GetObjectCommand({
      Bucket: bucket,
      Key: 'uhrp/' + hash,
      Range: 'bytes=0-' + MAX_BYTES,
    }))
    if (!result.Body) {
      res.status(404).json({ error: 'File not found' })
      return
    }
    if (!result.ContentLength || result.ContentLength > MAX_BYTES) {
      res.status(502).json({ error: 'Invalid stored file size' })
      return
    }
    const data = Buffer.from(await result.Body.transformToByteArray())
    if (data.length !== result.ContentLength || digest(data) !== hash) {
      res.status(502).json({ error: 'Stored file failed verification' })
      return
    }
    res.set({ 'Content-Disposition': 'attachment', 'X-Content-Hash': hash })
    res.type('application/octet-stream').send(data)
  })

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: 'Invalid upload' })
      return
    }
    if (error.name === 'NoSuchKey') {
      res.status(404).json({ error: 'File not found' })
      return
    }
    res.status(502).json({ error: 'Storage operation failed' })
  }
  app.use(handleError)
  return app
}
