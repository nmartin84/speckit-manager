import { memo } from 'react'
import MarkdownIt from 'markdown-it'
import { localFileLinks, referencedFile } from './repository-links'

const markdown = new MarkdownIt('commonmark', { html: false, linkify: true, breaks: true }).use(localFileLinks)
markdown.enable(['table', 'strikethrough', 'linkify'])

// Markdown-it stops its plain text scan at "{". The marker prefix is still
// pending here, and the JSON's backslashes have not been parsed as escapes.
markdown.inline.ruler.before('text', 'agent_file_reference', (state, silent) => {
  if (silent || !state.env.agentReply || state.src[state.pos] !== '{' || !state.pending.endsWith('\uE202')) return false
  const prefix = /\uE200(\w+)\uE202$/.exec(state.pending)
  if (!prefix) return false
  const rest = state.src.slice(state.pos, state.posMax)
  const payload = /^[^\uE200\uE201\n]*\uE201/.exec(rest)?.[0]
  // A partial path may itself look like a URL or contain Markdown escapes.
  // Stop before another marker or link so broken input cannot hide it.
  const literal = payload ?? rest.split(/[\uE200\uE201\n\[}]/, 1)[0]

  state.pending = state.pending.slice(0, -prefix[0].length)
  state.pos += literal.length
  const file = payload && prefix[1] === 'visualize' && referencedFile(payload.slice(0, -1))
  if (!file || !state.md.validateLink(file.href) || ('linkLevel' in state && state.linkLevel)) {
    // Keep unsupported markers literal, including any URL-like text inside.
    state.push('text_special', '', 0).content = prefix[0] + literal
  } else {
    state.push('link_open', 'a', 1).attrSet('href', file.href)
    state.push('text', '', 0).content = file.label
    state.push('link_close', 'a', -1)
  }
  return true
})

// Recognize task markers before inline parsing so escaped brackets stay literal.
markdown.core.ruler.before('inline', 'chat_task_lists', state => {
  const blocks = []
  for (const [index, block] of state.tokens.entries()) {
    if (block.type === 'inline' && state.tokens[index - 1]?.type === 'paragraph_open' &&
        state.tokens[index - 2]?.type === 'list_item_open') {
      const marker = /^\[([ xX])\](?:[ \t\n]+|$)/.exec(block.content)
      if (marker) {
        const checkbox = new state.Token('task_checkbox', 'input', 0)
        checkbox.attrSet('type', 'checkbox')
        checkbox.attrSet('disabled', '')
        block.content = block.content.slice(marker[0].length)
        checkbox.attrSet('aria-label', block.content || 'Task')
        if (marker[1] !== ' ') checkbox.attrSet('checked', '')
        state.tokens[index - 2].attrSet('class', 'chat-task')
        blocks.push(checkbox)
      }
    }
    blocks.push(block)
  }
  state.tokens = blocks
})

markdown.renderer.rules.table_open = () => '<div class="chat-table"><table>\n'
markdown.renderer.rules.table_close = () => '</table></div>\n'

// Only parser output reaches this sink. Raw HTML is disabled and markdown-it
// validates destinations for both explicit Markdown links and automatic links.
const inertMarkdown = new MarkdownIt('commonmark', { html:false }).disable(['image','link','autolink'])
inertMarkdown.enable(['table','strikethrough'])
export const ChatMessage = memo(function ChatMessage({ source, user = false, inert = false }: { source: string; user?: boolean; inert?: boolean }) {
  return <div className={'markdown chat-message' + (user ? ' user-message' : '')}
    dangerouslySetInnerHTML={{ __html: (inert ? inertMarkdown : markdown).render(source, { agentReply: !user }) }} />
})
