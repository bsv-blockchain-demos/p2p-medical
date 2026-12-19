export const MAX_FILE_SIZE = 10 * 1024 * 1024
const signatures: Record<string, number[]> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d],
}
const extensions: Record<string, RegExp> = {
  'image/jpeg': /\.jpe?g$/i,
  'image/png': /\.png$/i,
  'application/pdf': /\.pdf$/i,
}
export const ACCEPTED_TYPES = Object.keys(signatures)

export async function validateFile(file: File) {
  if (!file.size || file.size > MAX_FILE_SIZE) throw new Error('Choose a non-empty file up to 10 MiB.')
  if (!ACCEPTED_TYPES.includes(file.type)) throw new Error('Choose a JPEG, PNG or PDF file.')
  // The recipient can download this name. Check it again after decryption.
  if (/[\p{Cc}\p{Cf}\\/]/u.test(file.name) || !extensions[file.type].test(file.name)) {
    throw new Error('Use a simple filename ending in .jpg, .jpeg, .png or .pdf that matches the file type.')
  }
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  if (!signatures[file.type].every((b, i) => b === header[i])) {
    throw new Error('The file contents do not match the selected format.')
  }
}
