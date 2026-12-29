import MarkdownIt from 'markdown-it'
import Token from 'markdown-it/lib/token.mjs'
import { localFileLinks } from './repository-links'
import { lineOffsets } from '../shared/specification'
import { taskLinks, type TaskLink } from '../shared/task-threads'
import { readerPanels } from './reader-panels'
import type { ReviewComment } from '../shared/review'

export type Passage = { start: number; end: number }
type Block = Passage & { title: string; level: number; html: string; titleHtml?: string; notes?: string; summary?: string }
export const taskLine = /^(\s*(?:[-+*]|\d+[.)])\s+\[)([ xX])(\]\s+)/
const md = new MarkdownIt({ html: false, linkify: false }).use(localFileLinks)
const escape = md.utils.escapeHtml
const mapped = (text: string, start: number, length = text.length) =>
  '<span data-source-start="' + start + '"' + (length !== text.length ? ' data-source-length="' + length + '"' : '') + '>' + escape(text) + '</span>'

// Keep entities and escapes separate from adjacent literal text. A transformed
// character may occupy several source units and cannot use a linear offset.
md.core.ruler.disable('text_join')
md.renderer.rules.text = (tokens, i) => {
  const t = tokens[i]
  if (t.meta?.taskId) {
    const id = t.meta.taskId
    return '<span class="task-id">' + mapped(id, t.meta.start) + '</span>' +
      mapped(t.content.slice(id.length), t.meta.start + id.length)
  }
  return t.meta?.start === undefined ? escape(t.content) : mapped(t.content, t.meta.start, t.meta.length)
}
md.renderer.rules.text_special = md.renderer.rules.text
md.renderer.rules.code_inline = (tokens, i) => {
  const t = tokens[i]
  return '<code>' + (t.meta?.start === undefined ? escape(t.content) : mapped(t.content, t.meta.start)) + '</code>'
}

// Match the parser's visible runs in both directions within their own inline
// token. Only positions common to both alignments are safe to offer for review.
// This distinguishes repeated words and avoids guessing inside link destinations.
function mapInline(token: Token, lines: string[], offsets: number[], bounds = token.map) {
  if (!bounds || !token.children) return
  const parts = token.content.split('\n')
  const [first, end] = bounds
  if (parts.length > end - first) return
  let lineStart = 0
  const origins = parts.map((part, i) => {
    const raw = lines[first + i]
    const at = raw.indexOf(part)
    const origin = { index: lineStart, length: part.length,
      absolute: at >= 0 && at === raw.lastIndexOf(part) ? offsets[first + i] + at : undefined }
    lineStart += part.length + 1
    return origin
  })
  const runs = token.children.filter(t => ['text','text_special','code_inline'].includes(t.type) && t.content)
  // CommonMark folds newlines to spaces inside code. That display string may
  // also occur elsewhere in the block, so use the source-line fallback here.
  if (parts.length > 1 && runs.some(t => t.type === 'code_inline')) return
  const literal = (t: Token) => t.type === 'text_special' ? t.markup : t.content
  let cursor = 0
  const forward = []
  for (const run of runs) {
    const at = token.content.indexOf(literal(run), cursor)
    if (at < 0) return
    forward.push(at)
    cursor = at + literal(run).length
  }
  cursor = token.content.length
  let line = origins.length - 1
  for (let i = runs.length - 1; i >= 0; i--) {
    const run = runs[i], value = literal(run)
    const last = cursor - value.length
    const at = last < 0 ? -1 : token.content.lastIndexOf(value, last)
    if (at < 0) return
    cursor = at
    if (at !== forward[i]) continue
    while (line > 0 && origins[line].index > at) line--
    const origin = origins[line]
    if (origin.absolute !== undefined && at + value.length <= origin.index + origin.length)
      run.meta = { start: origin.absolute + at - origin.index, length: value.length }
  }
}

function nativeBlocks(source: string, offsets: number[], lines: string[], editable: boolean) {
  const blocks: Block[] = []
  let tasks = 0, done = 0
  for (const [i, raw] of lines.entries()) {
    const header = /^([A-Za-z][\w /-]*):(.*)$/.exec(raw)
    const start = offsets[i]
    if (header || !blocks.length) blocks.push({ title: header?.[1] ?? '', level: 1, start, end: start, html: '' })
    const block = blocks[blocks.length - 1]
    block.end = offsets[i + 1] ?? source.length
    const check = block.title.toLowerCase() === 'tasks' && /^(\s*(?:[-*+]\s+)?\[)([ xX?!-])(\]\s+)(.*)$/.exec(raw)
    if (header) {
      block.html += '<h3>' + mapped(header[1], start) + '</h3>'
      if (header[2]) block.html += '<div class="native-line">' + mapped(header[2], start + header[1].length + 1) + '</div>'
    } else if (check) {
      tasks++
      if (check[2].toLowerCase() === 'x') done++
      block.html += '<div class="native-line">' + (/^[ xX]$/.test(check[2]) ?
        checkbox(i, check[2], check[4], editable) + mapped(check[4], start + raw.length - check[4].length) :
        mapped(raw, start)) + '</div>'
    } else block.html += '<div class="native-line">' + (raw ? mapped(raw, start) : '<br>') + '</div>'
  }
  return { blocks, tasks, done }
}

function checkbox(line: number, mark: string, label: string, editable: boolean) {
  return '<input type="checkbox" data-task-line="' + line + '" aria-label="' + escape(label) + '"' +
    (mark === ' ' ? '' : ' checked') + (editable ? '' : ' disabled') + '> '
}

// Style plain Spec Kit headings only. Keep the original title for section
// selection, and map each visible run back to its exact Markdown position.
function formatHeading(inline: Token, prefix?: string) {
  const text = inline.children?.[0]
  if (inline.children?.length !== 1 || text?.type !== 'text' || text.meta?.start === undefined) return
  const title = text.content, start = text.meta.start
  const phase = /^(Phase \d+): (?:(User Story \d+) - )?(.+?)(?: \(Priority: (P\d+)\))?$/di.exec(title)
  if (phase?.indices) {
    const positions = phase.indices
    const part = (i: number) => mapped(phase[i], start + positions[i][0])
    text.type = 'html_inline'
    text.content = '<span class="phase-label">' + part(1) + (phase[2] ? ' · ' + part(2) : '') + '</span>' +
      part(3) + (phase[4] ? ' <span class="phase-priority">' + part(4) + '</span>' : '')
  } else if (prefix && title.startsWith(prefix) && title.length > prefix.length) {
    text.content = title.slice(prefix.length)
    text.meta = { start: start + prefix.length }
  }
}

export function renderDocument(source: string, file: string, editable: boolean, discussions = false) {
  const offsets = lineOffsets(source), lines = source.split(/\r\n|\n|\r/)
  if (/\.sdd$/i.test(file)) return { ...nativeBlocks(source, offsets, lines, editable), links: [] as TaskLink[] }
  const name = file.split('/').at(-1)!.toLowerCase()
  const taskFile = name === 'tasks.md'
  const env = {}
  const tokens = md.parse(source, env)
  const panels = readerPanels(name, tokens, md, env, mapped)
  const links = discussions ? taskLinks(source, tokens) : []
  const byLine = new Map(links.map(task => [task.line, task.id]))
  const blocks: Block[] = []
  let tasks = 0, done = 0, from = 0
  let cells: { text: string; start: number }[] = [], column = 0
  function finish(to: number, end: number) {
    const block = blocks.at(-1)
    if (block) {
      block.end = end
      const render = (start: number, stop: number) => md.renderer.render(tokens.slice(start, stop), md.options, env)
      // Split only the opening title and the catalog's link preamble. Keep
      // arbitrary Markdown in the flow and preserve its original source ranges.
      if (from === 0 && block.level === 1) {
        block.titleHtml = render(0, 3)
        from = 3
        if (taskFile && to >= 9 && tokens[3].type === 'paragraph_open' && tokens[6].type === 'paragraph_open' &&
            /^\[Specification\]\(spec\.md\).*?\[Tasks\]\(tasks\.md\)/.test(tokens[4].content) &&
            /\bsource notes\b/i.test(tokens[7].content)) {
          block.notes = render(3, 9)
          from = 9
        } else if (panels) {
          const start = from
          while (from < to && tokens[from].type === 'paragraph_open' &&
              /^(?:\*\*(?:Feature Branch|Branch|Created|Status|Date|Input|Spec)\b|\[Specification\]\(spec\.md\))/i.test(tokens[from+1].content))
            from += 3
          block.notes = render(start, from)
        }
      }
      block.html = panels && block.level > 1
        ? panels.section(block.title, block.level, tokens.slice(from, to), tokens[to + 1]?.content)
        : render(from, to)
    }
    from = to
  }
  for (const [i, token] of tokens.entries()) {
    const heading = token.type === 'heading_open' && token.level === 0 && token.map
    if (heading || !blocks.length) {
      const start = heading ? offsets[heading[0]] : 0
      finish(i, start)
      blocks.push({ start, end: start, title: heading ? tokens[i + 1].content : '', level: heading ? Number(token.tag.slice(1)) : 0, html: '' })
    }
    if (token.type === 'tr_open' && token.map && token.level === 2) {
      const line = token.map[0], raw = lines[line]
      column = 0
      if (!raw.includes('\\|')) {
        let pos = 0
        cells = raw.split('|').map(text => {
          const start = offsets[line] + pos
          pos += text.length + 1
          return { text, start }
        })
        if (!cells[0].text.trim()) cells.shift()
      }
    }
    if (token.type === 'tr_close') cells = []
    if (token.type === 'inline' && !token.meta?.checklist) {
      if (!token.map && cells.length) {
        const cell = cells[column++]
        if (cell && cell.text.trim() === token.content) mapInline(token, [cell.text], [cell.start], [0,1])
      } else mapInline(token, lines, offsets)
      const previous = tokens[i - 1]
      if (previous?.type === 'heading_open') formatHeading(token, i === 1 && previous.tag === 'h1' ?
        (taskFile ? 'Tasks: ' : panels?.prefix) : undefined)
      if (previous?.type === 'paragraph_open' && token.content.startsWith('**Checkpoint**'))
        previous.attrJoin('class', 'checkpoint')
    }
    if ((token.type === 'fence' || token.type === 'code_block') && token.map) {
      const first = token.map[0] + (token.type === 'fence' ? 1 : 0)
      const html = md.renderer.render([token], md.options, env)
      const code = token.content.split('\n').map((text, j) => {
        const raw = lines[first + j]
        return text && raw?.endsWith(text) ? mapped(text, offsets[first + j] + raw.length - text.length) : escape(text)
      }).join('\n')
      token.type = 'html_block'
      token.content = html.replace('>' + escape(token.content) + '</code>', () => '>' + code + '</code>')
    }
    if (token.type !== 'list_item_open' || !token.map) continue
    const line = token.map[0], match = taskLine.exec(lines[line])
    const inline = tokens[i + 2], first = inline?.children?.[0]
    if (inline?.type === 'inline' && /^(?:\*\*|__|`)?(?:FR|NFR|SC)-\d+\b/i.test(inline.content))
      token.attrJoin('class', 'requirement-row')
    if (!match || inline?.type !== 'inline' || first?.type !== 'text' || !/^\[[ xX]\]\s/.test(first.content)) continue
    token.attrJoin('class', 'task-row')
    tasks++
    if (match[2] !== ' ') done++
    // Map the unmodified inline token before replacing the checklist marker.
    mapInline(inline, lines, offsets)
    const removed = /^\[[ xX]\]\s+/.exec(first.content)![0].length
    first.content = first.content.slice(removed)
    if (first.meta?.start !== undefined) first.meta = { start: first.meta.start + removed, taskId: /^T\d+\b/.exec(first.content)?.[0] }
    inline.meta = { checklist: true }
    const box = new Token('html_inline', '', 0)
    box.content = checkbox(line, match[2], inline.content.slice(3).trim(), editable)
    const id = byLine.get(line)
    if (id) token.attrSet('data-thread', id)
    inline.children!.unshift(box)
  }
  finish(tokens.length, source.length)
  if (panels && blocks[0]?.titleHtml) blocks[0].summary = panels.summary()
  return { blocks, tasks, done, links }
}

// Split only the affected source runs. Each fragment keeps an exact source offset
// so dragging through a highlight still produces a normal document selection.
export function markReviewPassages(reader: HTMLElement, comments: ReviewComment[]) {
  const active = comments.flatMap(c => c.position === null || c.status === 'Resolved' ? [] :
    [{ id: c.id, start: c.position, end: c.position + c.excerpt.length }])
  if (!active.length) return
  const restore: (() => void)[] = []
  for (const run of reader.querySelectorAll<HTMLElement>('[data-source-start]')) {
    // Group headings are visually hidden in the structured reader.
    if (run.closest('.reader-group')) continue
    const text = run.textContent ?? ''
    const start = Number(run.dataset.sourceStart)
    const end = start + Number(run.dataset.sourceLength ?? text.length)
    const matches = active.filter(c => c.start < end && c.end > start)
    if (!matches.length || !text) continue
    const cuts = new Set([start, end])
    // Escapes and entities map to a single displayed character.
    if (!run.dataset.sourceLength) for (const c of matches) {
      cuts.add(Math.max(start, c.start))
      cuts.add(Math.min(end, c.end))
    }
    const edges = [...cuts].sort((a,b) => a - b)
    const parts = edges.slice(0,-1).map((from,i) => {
      const to = edges[i+1]
      const part = run.cloneNode(false) as HTMLElement
      part.dataset.sourceStart = String(from)
      part.textContent = text.slice(from - start, to - start)
      const ids = matches.filter(c => c.start < to && c.end > from).map(c => c.id)
      if (ids.length) {
        part.dataset.reviewIds = ids.join(' ')
        part.tabIndex = 0
        part.setAttribute('role', 'button')
        part.setAttribute('aria-haspopup', 'dialog')
        part.setAttribute('aria-expanded', 'false')
        part.title = ids.length === 1 ? 'Show comment' : 'Show comments'
      }
      return part
    })
    run.replaceWith(...parts)
    restore.push(() => {
      parts[0].replaceWith(run)
      for (const part of parts.slice(1)) part.remove()
    })
  }
  return () => restore.forEach(undo => undo())
}

export function renderedPassage(reader: HTMLElement, range: Range): Passage | undefined {
  if (range.collapsed || !reader.contains(range.commonAncestorContainer)) return
  function endpoint(node: Node, offset: number, end: boolean) {
    // Browser selections may end at the element boundary after the final text.
    if (node.nodeType === Node.ELEMENT_NODE) {
      node = node.childNodes[offset - (end ? 1 : 0)]
      if (!node) return
      while (node.hasChildNodes()) node = end ? node.lastChild! : node.firstChild!
      offset = end ? node.textContent?.length ?? 0 : 0
    }
    const marker = node.parentElement?.closest<HTMLElement>('[data-source-start]')
    if (!marker || node.nodeType !== Node.TEXT_NODE || marker.firstChild !== node) return
    if (marker.dataset.sourceLength && offset > 0) {
      if (offset !== node.textContent?.length) return
      return Number(marker.dataset.sourceStart) + Number(marker.dataset.sourceLength)
    }
    return Number(marker.dataset.sourceStart) + offset
  }
  const start = endpoint(range.startContainer, range.startOffset, false)
  const end = endpoint(range.endContainer, range.endOffset, true)
  if (start !== undefined && end !== undefined && start < end) return { start, end }
}
