import type { Feature, NativeFramework } from './workspace.ts'

export function artifactTabs(feature: Feature, framework: NativeFramework) {
  const paths = [...new Set([...feature.documents, ...(feature.linked ?? [])])]
  const sdd = framework.name === 'SpecDD'
  const primary = [
    { label: 'Specification', name: 'spec.md', matches: (p: string) => sdd ? /\.sdd$/i.test(p) : /(?:^|\/)spec\.md$/i.test(p) },
    { label: 'Plan', name: 'plan.md', matches: (p: string) => /(?:^|\/)plan\.md$/i.test(p) },
    { label: 'Tasks', name: 'tasks.md', matches: (p: string) => /(?:^|\/)tasks\.md$/i.test(p) },
  ]
  const tabs = primary.map(({ label, name, matches }) => ({
    label, name, paths: paths.filter(matches),
    stage: feature.guidance?.stages.find(s => s.outputs?.includes(name)),
  })).filter(tab => tab.paths.length || !sdd || tab.stage)
  const supporting = paths.filter(p => !tabs.some(t => t.paths.includes(p)))
  if (supporting.length) tabs.push({ label: 'Supporting', name: '', paths: supporting, stage: undefined })
  return tabs
}

export function lineOffsets(text: string) {
  const starts = [0]
  for (const m of text.matchAll(/\r\n|\r|\n/g)) starts.push(m.index + m[0].length)
  return starts
}

export type SpecSection = { title: string; lines: string[] }

// Preserve headings and their native text; ignore Markdown sample code and HTML comments.
export function documentLines(source: string, sdd: boolean) {
  let fence = ''
  const lines = (sdd ? source : source.replace(/<!--[\s\S]*?(?:-->|$)/g, '')).split(/\r?\n/)
  return lines.filter(raw => {
    if (!sdd) {
      const marker = raw.match(/^ {0,3}(\x60{3,}|~{3,})/)
      if (marker && !fence) { fence = marker[1]; return false }
      if (fence) { if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = ''; return false }
    }
    return true
  })
}

export function sections(source: string, sdd: boolean): SpecSection[] {
  const groups: SpecSection[] = []
  let current: SpecSection | undefined
  for (const raw of documentLines(source, sdd)) {
    const line = raw.trim()
    const header = sdd ? raw.match(/^([A-Za-z][\w /-]*):(?:\s*(.*))?$/) :
      raw.match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/) ?? raw.match(/^\*\*(Acceptance (?:Scenarios|Criteria))(?::\*\*|\*\*:?)\s*$/i)
    if (header) {
      current = { title: header[1], lines: header[2] ? [header[2]] : [] }
      groups.push(current)
    } else if (line && current) current.lines.push(line)
  }
  return groups
}

export function structuredSections(source: string, sdd: boolean) {
  return sections(source, sdd).filter(s => s.lines.length && (sdd ||
    /stor(?:y|ies)|scenarios?|requirements?|acceptance|success criteria|measurable outcomes/i.test(s.title)))
}
