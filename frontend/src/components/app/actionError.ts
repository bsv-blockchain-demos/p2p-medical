// Some wallet failures include the entire request, including file bytes.
// Show short instructions only and never render a wallet payload in the UI.
export function actionError(error: unknown, fallback: string): string {
  const detail = error instanceof Error ? error.message : error
  if (typeof detail !== 'string') return fallback
  const message = detail.trim()
  if (!message || message.length > 240 || /[{}\[\]\n\r]|[\da-f]{64}|[A-Za-z0-9+/]{80}/i.test(message)) return fallback
  return message
}
