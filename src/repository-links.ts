import type MarkdownIt from 'markdown-it'
import { isRepositoryHref } from '../shared/repository-link'

export function localFileLinks(md: MarkdownIt) {
  const validate = md.validateLink
  md.validateLink = href => validate(href) || (/^file:/i.test(href) && isRepositoryHref(href))
  // Only anchors get the local file exception. Images keep the original policy.
  const image = md.renderer.rules.image!
  md.renderer.rules.image = (tokens, index, options, env, renderer) =>
    validate(tokens[index].attrGet('src') ?? '') ? image(tokens, index, options, env, renderer)
      : md.utils.escapeHtml(tokens[index].content)
}
