import type MarkdownIt from 'markdown-it'
import { isRepositoryHref } from '../shared/repository-link'

// Agent references contain filesystem paths, not Markdown URL destinations.
export function referencedFile(json: string) {
  try {
    const path: unknown = JSON.parse(json)?.path
    if (typeof path !== 'string' || /[\x00-\x1f]/.test(path) || !isRepositoryHref(path)) return
    const normalized = path.replaceAll('\\', '/')
    const label = normalized.split('/').at(-1)
    if (!label?.trim()) return
    if (/^file:/i.test(normalized)) return { label: decodeURIComponent(label), href: normalized }
    const href = encodeURI(normalized).replaceAll('#', '%23').replaceAll('?', '%3F')
    if (isRepositoryHref(href)) return { label, href }
  } catch {
    // Malformed JSON or invalid Unicode must not interrupt the rest of the reply.
    return
  }
}

export function localFileLinks(md: MarkdownIt) {
  const validate = md.validateLink
  md.validateLink = href => validate(href) || (/^file:/i.test(href) && isRepositoryHref(href))
  // Only anchors get the local file exception. Images keep the original policy.
  const image = md.renderer.rules.image!
  md.renderer.rules.image = (tokens, index, options, env, renderer) =>
    validate(tokens[index].attrGet('src') ?? '') ? image(tokens, index, options, env, renderer)
      : md.utils.escapeHtml(tokens[index].content)
}
