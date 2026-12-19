import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import path from 'node:path'

// Wallet clients fetch this file across origins, outside the app's router.
function serveManifest(server: ViteDevServer | PreviewServer) {
  const manifest = readFileSync(path.resolve(import.meta.dirname, 'public/manifest.json'))
  server.middlewares.use((req, res, next) => {
    if (req.url?.split('?')[0] !== '/manifest.json' || !['GET', 'HEAD'].includes(req.method ?? '')) return next()
    res.writeHead(200, {
      'Content-Type': 'application/manifest+json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(manifest)
  })
}

const local = {
  port: 3000,
  strictPort: true,
  proxy: { '/api': 'http://127.0.0.1:3001' },
}

export default defineConfig({
  plugins: [react(), {
    name: 'wallet-manifest',
    configureServer: serveManifest,
    configurePreviewServer: serveManifest,
  }],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: local,
  preview: local,
})
