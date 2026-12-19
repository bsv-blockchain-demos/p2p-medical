# Standalone service demos

These legacy HTTP examples are for one trusted operator using synthetic fixtures. Neither runs in the main Compose stack. The medical app uses its own authenticated file API and optional external services. Keep the examples separate because their routes and authentication differ from the hosted MessageBox and UHRP protocols.

Both examples bind to `127.0.0.1` by default and refuse to start without explicit configuration. Supply environment variables through the process environment or a secret manager. Use a separate, random `SERVICE_TOKEN` of at least 32 characters for each service. Send it as an `Authorization: Bearer <token>` header from a trusted client. Never put it in a browser bundle or URL. Only `GET /health` is public. It reports process readiness, without testing S3.

The release images and CI use Node.js 24.24.0. In each service directory, run `npm ci`, `npm run build`, `npm test` and `npm start`. Set `MONGO_TEST_URL` to a dedicated local MongoDB instance for the MessageBox integration test. It creates and drops a randomly named test database. The storage test uses an in-memory S3 double.

## MessageBox

Configure `MONGO_URL` with access to the demo database, `MESSAGE_BOX_RECIPIENT` with one synthetic recipient and `SERVICE_TOKEN`. The defaults are `DB_NAME=message_box_demo` and `PORT=3003`.

- `POST /sendMessage` accepts the configured recipient, a `messageBox` name and a string `body`.
- `POST /listMessages` accepts the configured recipient and an optional `messageBox`.
- `POST /acknowledgeMessage` accepts a `messageIds` array with up to 100 MongoDB ObjectId strings. The service checks the IDs against the configured recipient before marking those messages as read.

## Ciphertext storage

Configure `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` and `SERVICE_TOKEN`. Use a private bucket and a service account scoped to its `uhrp/` prefix. Remote endpoints require HTTPS. The defaults are `S3_REGION=us-east-1` and `PORT=3002`.

- `POST /publishFile` accepts a single multipart `file` containing ciphertext. The limit is 10 MiB plus 1 KiB for encryption overhead. The client handles encryption.
- `GET /download/:hash` returns the stored bytes after a SHA-256 check. The hash is an identifier. Access requires the operator token.

Use bucket lifecycle rules to expire synthetic data. This example provides no provider discovery, advertisements, retention receipts or wallet payments.

## Containers

When using an individual service image, set `HOST=0.0.0.0` inside the container and publish its port only on the host loopback address. Keep credentials out of image layers. Use temporary containers with `--rm`, without a restart policy.
