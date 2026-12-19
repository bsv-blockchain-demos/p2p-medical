import { S3Client } from '@aws-sdk/client-s3'
import { createStorage } from './app.js'

const { S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET, SERVICE_TOKEN } = process.env
if (!S3_ENDPOINT || !S3_ACCESS_KEY || !S3_SECRET_KEY || !S3_BUCKET || !SERVICE_TOKEN) {
  throw new Error('Set S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET and SERVICE_TOKEN')
}

const endpoint = new URL(S3_ENDPOINT)
if (endpoint.protocol !== 'https:' &&
    !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))) {
  throw new Error('Use HTTPS for remote storage')
}

const s3 = new S3Client({
  endpoint: endpoint.href,
  region: process.env.S3_REGION || 'us-east-1',
  credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
  forcePathStyle: true,
})
const app = createStorage(s3, S3_BUCKET, SERVICE_TOKEN)
app.listen(Number(process.env.PORT || 3002), process.env.HOST || '127.0.0.1')
