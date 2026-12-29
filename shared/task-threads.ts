import MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'
import type { Feature } from './workspace.ts'

export type TaskLink = { id: string; text: string; line: number }
const markdown = new MarkdownIt({ html: false })

export function taskFileFor(feature?: Feature) {
  if (!feature?.key.startsWith('speckit:')) return
  const path = feature.key.slice(8) + '/tasks.md'
  return feature.documents.includes(path) ? path : undefined
}

// Match actual checklist items, never examples inside code fences. An ambiguous
// ID cannot safely refer to a discussion after the document is reordered.
export function taskLinks(source: string, tokens: Token[] = markdown.parse(source, {})): TaskLink[] {
  const found = new Map<string, TaskLink | null>()
  const lines = source.split(/\r\n|\r|\n/)
  for (const [i, token] of tokens.entries()) {
    if (token.type !== 'list_item_open' || !token.map) continue
    const line = token.map[0]
    const id = /^\s*(?:[-+*]|\d+[.)])\s+\[[ xX]\]\s+(T\d+)\b/.exec(lines[line])?.[1]
    const inline = tokens[i+2]
    if (!id || inline?.type !== 'inline') continue
    const text = inline.content.replace(/^\[[ xX]\]\s+T\d+\s*/, '').replace(/\s+/g, ' ').trim()
    found.set(id, found.has(id) ? null : { id, line, text })
  }
  return [...found.values()].filter((task): task is TaskLink => task !== null)
}
