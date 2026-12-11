import { useEffect, useState } from 'react'

export function clipboardImages(clipboard: DataTransfer) {
  const files = Array.from(clipboard.files)
  if (files.length) return files.filter(file => file.type.startsWith('image/'))
  return Array.from(clipboard.items)
    .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
    .map(item => item.getAsFile())
    .filter((file): file is File => file !== null)
}

export function encodeImage(file: File) {
  return new Promise<{ mimeType: string; data: string }>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      resolve({ mimeType: file.type, data: url.slice(url.indexOf(',') + 1) })
    }
    reader.onerror = () => reject(new Error('Could not read the image. Paste it again.'))
    reader.readAsDataURL(file)
  })
}

export function DraftImage({ file, number, remove }: { file: File; number: number; remove(): void }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <div>{src && <img src={src} alt={'Pasted image ' + number} />}
    <button type="button" aria-label={'Remove image ' + number} onClick={remove}>Remove</button></div>
}
