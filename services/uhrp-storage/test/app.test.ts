import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { PutObjectCommand, GetObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { createStorage } from '../src/app.js'

test('operator-only ciphertext storage checks integrity before download', async t => {
  const token = randomUUID()
  let saved: Buffer | undefined
  const s3 = {
    async send(command: PutObjectCommand | GetObjectCommand) {
      if (command instanceof PutObjectCommand) {
        assert.equal(command.input.ContentType, 'application/octet-stream')
        saved = command.input.Body as Buffer
        return {}
      }
      assert(command instanceof GetObjectCommand)
      return { ContentLength: saved!.length, Body: { transformToByteArray: async () => saved } }
    },
  } as unknown as S3Client
  assert.throws(() => createStorage(s3, 'demo', ''))
  const server = createStorage(s3, 'demo', token).listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port
  const headers = { Authorization: 'Bearer ' + token }
  const form = new FormData()
  form.set('file', new Blob(['Synthetic ciphertext']), 'fixture.bin')
  assert.equal((await fetch(url + '/publishFile', { method: 'POST', body: form })).status, 401)
  assert.equal(saved, undefined)
  const upload = await fetch(url + '/publishFile', { method: 'POST', body: form, headers })
  assert.equal(upload.status, 200)
  const download = url + '/download/' + (await upload.json()).hash
  assert.equal((await fetch(download)).status, 401)
  const response = await fetch(download, { headers })
  assert.equal(response.status, 200)
  assert.equal(await response.text(), 'Synthetic ciphertext')
  saved = Buffer.from('Different content')
  assert.equal((await fetch(download, { headers })).status, 502)
})
