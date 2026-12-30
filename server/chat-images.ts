import { imageLimitError, isImageType, maxChatImages, maxImageBytes, type ImageType } from '../shared/chat-images.ts'
import { RequestError } from './repository.ts'

export type ChatImage = { mimeType: ImageType; bytes: Buffer }

export function matchesImageType(bytes: Buffer, type: ImageType) {
  switch (type) {
    case 'image/png': return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    case 'image/jpeg': return bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
    case 'image/webp': return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP'
    case 'image/gif': return ['GIF87a', 'GIF89a'].includes(bytes.toString('latin1', 0, 6))
  }
}

export function readChatImages(input: unknown): ChatImage[] {
  if (input === undefined) return []
  if (!Array.isArray(input) || input.length > maxChatImages)
    throw new RequestError(400, 'Attach up to four images per message.')
  const images = input.map(image => {
    if (!isImageType(image?.mimeType) || typeof image.data !== 'string')
      throw new RequestError(400, 'Paste a PNG, JPEG, WebP or GIF image.')
    if (image.data.length > 4 * Math.ceil(maxImageBytes / 3))
      throw new RequestError(413, 'Each image must be 4 MiB or smaller.')
    const bytes = Buffer.from(image.data, 'base64')
    if (bytes.toString('base64') !== image.data || !matchesImageType(bytes, image.mimeType))
      throw new RequestError(400, 'The pasted data does not match its image format.')
    return { mimeType: image.mimeType, bytes }
  })
  const error = imageLimitError(images.map(image => ({ size: image.bytes.length })))
  if (error) throw new RequestError(413, error)
  return images
}
