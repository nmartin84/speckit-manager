import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'

const storyTitle = /^(User Story \d+)\s*[-–—:]\s*(.+?)(?:\s*\(Priority:\s*(P\d+)\))?$/di
const stepTitle = /^(\d+)\.\s+(.+)$/d
const acceptance = /^(?:\*\*)?Acceptance Scenarios?:?(?:\*\*)?:?$/i

// Work on the parser's already mapped tokens. Generated labels and summaries
// are navigation aids, while the passages beneath them retain source offsets.
export function readerPanels(name: string, tokens: Token[], md: MarkdownIt, env: object,
    mapped: (text: string, start: number) => string) {
  const spec = name === 'spec.md'
  if (!spec && name !== 'plan.md') return
  const prefix = spec ? 'Feature Specification: ' : 'Implementation Plan: '
  if (!tokens.some((token, i) => token.type === 'heading_open' && !token.level &&
      (tokens[i+1].content.startsWith(prefix) || (spec ? storyTitle.test(tokens[i+1].content)
        : /^Implementation sequence$/i.test(tokens[i+1].content))))) return

  const render = (items: Token[]) => md.renderer.render(items, md.options, env)
  const inline = (items: Token[]) => md.renderer.renderInline(items, md.options, env)
  const escape = md.utils.escapeHtml
  let sections = 0, stories = 0, scenarios = 0, steps = 0
  let parent = '', storyLevel = 0
  const files = new Set<string>()

  function summary() {
    const counts: string[] = []
    if (stories) counts.push(stories + (stories === 1 ? ' user story' : ' user stories'))
    if (scenarios) counts.push(scenarios + ' acceptance scenario' + (scenarios === 1 ? '' : 's'))
    if (steps) counts.push(steps + ' implementation step' + (steps === 1 ? '' : 's'))
    if (files.size) counts.push(files.size + ' project file' + (files.size === 1 ? '' : 's'))
    return counts.join(' · ')
  }

  function scenario(items: Token[], number: number, first: boolean) {
    const parts = items.find(t => t.type === 'inline')?.children ?? []
    const labels: number[] = []
    for (const [i, part] of parts.entries()) {
      if (part.type === 'strong_open' && part.level === 0 && parts[i+2]?.type === 'strong_close' &&
          parts[i+1].content.toLowerCase() === ['given', 'when', 'then'][labels.length]) labels.push(i)
    }
    const plain = (runs: Token[]) => runs.map(t => t.content).join('').trim()
    let title = plain(parts), body: string
    if (labels.length === 3 && parts.slice(0, labels[0]).every(t => t.type === 'text' && !t.content.trim()) &&
        items.length === 3 && items[0].type === 'paragraph_open') {
      title = plain(parts.slice(labels[1]+3, labels[2])).replace(/[,;]$/, '')
      body = '<div class="scenario-steps">' + labels.map((at, i) => {
        const runs = parts.slice(at+3, labels[i+1])
        // The grid replaces the space after each label and the clause separator.
        const first = runs[0], last = runs.at(-1)
        if (first?.type === 'text') {
          const trimmed = first.content.trimStart()
          if (first.meta?.start !== undefined) first.meta = { start: first.meta.start + first.content.length - trimmed.length }
          first.content = trimmed
        }
        if (i < 2 && last?.type === 'text') last.content = last.content.trimEnd().replace(/[,;]$/, '')
        return inline(parts.slice(at, at+3)) + '<span>' + inline(runs) + '</span>'
      }).join('') + '</div>'
    } else body = render(items)
    return '<details class="scenario"' + (first ? ' open' : '') + '><summary><span class="task-id">' +
      String(number).padStart(2, '0') + '</span><span>' + escape(title || 'Scenario ' + number) +
      '</span></summary>' + body + '</details>'
  }

  function scenarioList(items: Token[], at: number) {
    const start = at + 3
    const list = items[start]
    if (!list || !['ordered_list_open','bullet_list_open'].includes(list.type) || list.level !== 0) return
    const end = items.findIndex((t,i) => i > start && t.level === 0 && t.nesting === -1)
    if (end < 0) return
    const rows: string[] = []
    let from = start + 1
    for (let i = from; i < end; i++) {
      if (items[i].type !== 'list_item_close' || items[i].level !== 1) continue
      rows.push(scenario(items.slice(from+1, i), Number(list.attrGet('start') ?? 1) + rows.length, !rows.length))
      from = i + 1
    }
    scenarios += rows.length
    return render(items.slice(0, at)) + '<details class="scenario-list"><summary>' +
      inline(items[at+1].children ?? []) + '<span class="phase-priority">' + rows.length +
      '</span></summary>' + rows.join('') + '</details>' + render(items.slice(end+1))
  }

  function section(title: string, level: number, items: Token[], next?: string) {
    if (level === 2) parent = title
    if (level <= storyLevel) storyLevel = 0
    const story = spec && storyTitle.exec(title)
    const step = !spec && level === 3 && /^Implementation sequence$/i.test(parent) && stepTitle.exec(title)
    const text = items[1].children?.[0]
    const label = (content: string) => '<span class="phase-label">' + content + '</span>'
    const group = items.length === 3 && next && level === 2 && (spec
      ? (/^User Scenarios (?:&|and) Testing\b/i.test(title) && storyTitle.test(next)) ||
        (/^(Requirements|Success Criteria)$/i.test(title) && /^(Functional Requirements|Measurable Outcomes)$/i.test(next))
      : /^Implementation sequence$/i.test(title) && stepTitle.test(next))
    if (group) return '<div class="reader-group">' + render(items) + '</div>'

    if (story) {
      stories++
      storyLevel = level
      if (items[3]?.type === 'paragraph_open' && /^As (?:a|an|the)\b/i.test(items[4].content))
        items[3].attrJoin('class', 'story-goal')
      for (const [i, item] of items.entries()) {
        if (item.type === 'paragraph_open' && /^\*\*(Why this priority|Independent Test)\b/i.test(items[i+1].content))
          item.attrJoin('class', 'checkpoint')
      }
    }
    if (step) steps++
    const match = story || step
    if (match && match.indices && items[1].children?.length === 1 && text?.type === 'text' && text.meta?.start !== undefined) {
      const positions = match.indices
      const part = (i: number) => mapped(match[i], text.meta.start + positions[i][0])
      text.type = 'html_inline'
      // Only associate a plan step with a story when the plan names it.
      const trace = step && items.find(t => t.type === 'inline' && /^\*\*Traceability\*\*/i.test(t.content))
      const storyId = trace && /^\*\*Traceability\*\*\s+US(\d+)\s*(?:·|$)/i.exec(trace.content)
      const context = storyId ? ' · User Story ' + storyId[1] : ''
      text.content = label((step ? 'Step ' : '') + part(1) + context) + part(2) +
        (match[3] ? ' <span class="phase-priority">' + part(3) + '</span>' : '')
      items[0].attrJoin('class', 'panel-heading')
    } else if (!match && level <= 3 && !storyLevel && !/^Phase \d+:/i.test(title)) {
      if (!spec && /^Project Structure$/i.test(title)) {
        for (const item of items) for (const link of item.children ?? []) {
          const href = link.type === 'link_open' && link.attrGet('href')
          if (href && !/^(?:\w+:|#)/.test(href)) files.add(href)
        }
      }
      if (!spec && /^Technical Context$/i.test(title)) items[0].attrJoin('class', 'technical-context')
      const context = level === 3 && /^(Requirements|Success Criteria)$/i.test(parent) ? ' · ' + escape(parent) : ''
      items[0].attrJoin('class', 'panel-heading')
      return label('Section ' + ++sections + context) + render(items)
    }
    if (storyLevel) {
      const at = items.findIndex((t, i) => !t.level && (t.type === 'heading_open' || t.type === 'paragraph_open') &&
        acceptance.test(items[i+1].content))
      if (at >= 0) return scenarioList(items, at) ?? render(items)
      if (level > storyLevel && level >= 4 && items.length > 3 && text?.type === 'text' && items[1].children?.length === 1)
        return '<details class="story-note"><summary>' + inline([text]) + '</summary>' + render(items.slice(3)) + '</details>'
    }
    return render(items)
  }
  return { prefix, summary, section }
}
