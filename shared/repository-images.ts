import type { ImageType } from './chat-images.ts'

export type RepositoryImage = { mimeType: ImageType; data: string; size: number }

export function repositoryImageType(path: string): ImageType | undefined {
  switch (path.slice(path.lastIndexOf('.')).toLowerCase()) {
    case '.png': return 'image/png'
    case '.jpg':
    case '.jpeg': return 'image/jpeg'
    case '.webp': return 'image/webp'
    case '.gif': return 'image/gif'
  }
}
