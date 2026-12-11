const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
export type ImageType = typeof imageTypes[number]
export const maxChatImages = 4
export const maxImageBytes = 4 * 1024 * 1024
export const maxTurnImageBytes = 8 * 1024 * 1024

export function isImageType(value: unknown): value is ImageType {
  return imageTypes.some(type => type === value)
}

export function imageLimitError(files: { size: number }[]) {
  if (files.length > maxChatImages) return 'Attach up to four images per message.'
  if (files.some(file => file.size === 0)) return 'One of the images is empty.'
  if (files.some(file => file.size > maxImageBytes)) return 'Each image must be 4 MiB or smaller.'
  if (files.reduce((total, file) => total + file.size, 0) > maxTurnImageBytes)
    return 'Images in one message must total 8 MiB or less.'
}
