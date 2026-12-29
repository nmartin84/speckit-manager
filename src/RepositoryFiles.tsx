import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, ChevronDown, ChevronRight, FileCode2, FileText, Folder, FolderOpen,
  LockKeyhole, PanelLeft, RefreshCw, Search, WrapText, X,
} from 'lucide-react'
import { api, message, projectApi } from './api'
import './repository-files.css'

function FileIcon({ path }: { path: string }) {
  if (/\.[cm]?[jt]sx?$/i.test(path)) return <span className="repo-type" aria-hidden="true">
    {/tsx?$/i.test(path) ? 'TS' : 'JS'}</span>
  if (/\.(json|css|html|xml|py|rs|go|sh|yaml|yml)$/i.test(path)) return <FileCode2 className="repo-code-icon" />
  return <FileText />
}

// React text nodes only. Nothing in a source file becomes markup or a link.
function tokens(line: string) {
  const pattern = /(\/\/.*)|('[^']*'|"[^"]*")|(\b(?:import|from|export|return|await|if|else|for|of|try|catch|throw|class|interface|type)\b)|(\b(?:const|let|new|true|false|null|function|async|\d+)\b)|(\b\w+(?=\())/g
  const parts = []
  let start = 0
  for (const match of line.matchAll(pattern)) {
    const kind = ['comment','string','keyword','value','call'][match.slice(1).findIndex(Boolean)]
    parts.push(line.slice(start, match.index), <span key={match.index} className={'repo-' + kind}>{match[0]}</span>)
    start = match.index + match[0].length
  }
  parts.push(line.slice(start))
  return parts
}

const Source = memo(function Source({ path, text, count, wrap }: { path: string; text: string; count: number; wrap: boolean }) {
  const large = count > 10000
  const [first, setFirst] = useState(0)
  const lines = useMemo(() => {
    if (large) return text
    const color = text.length < 100000 && /\.(?:[cm]?[jt]sx?|json)$/i.test(path)
    return text.split('\n').map((line, index) =>
      <span className="repo-line" key={index} data-number={index+1}>
        {color && line.length < 2000 ? tokens(line) : line}{index < count - 1 ? '\n' : ''}
      </span>)
  }, [large, text, path, count])
  // Very newline-heavy files keep a single selectable text node. Only the
  // visible gutter needs numbering, regardless of the number of blank lines.
  return <div className="repo-source" role="region" aria-label="Read-only source" tabIndex={0}
    onScroll={large ? event => setFirst(Math.floor(event.currentTarget.scrollTop / 22)) : undefined}>
    <pre className={wrap && !large ? 'repo-wrap' : ''}>
      {large && <span className="repo-gutter" aria-hidden="true" style={{ top: first * 22 }}
        data-number={Array.from({length: Math.min(180, count-first)}, (_,i) => first + i + 1).join('\n')} />}
      {lines}
    </pre>
  </div>
})

type Preview = { path: string } & ({ content: string; count: number } | { error: string })

export const RepositoryFiles = memo(function RepositoryFiles({ project, visible }: { project: string; visible: boolean }) {
  const base = projectApi(project)
  const [paths, setPaths] = useState<string[]>()
  const [listError, setListError] = useState('')
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(new Set<string>())
  const [selected, setSelected] = useState('')
  const [preview, setPreview] = useState<Preview>()
  const [refresh, setRefresh] = useState(0)
  const [reading, setReading] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [wrap, setWrap] = useState(true)
  const panel = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const [narrow, setNarrow] = useState(false)
  const filter = query.trim().toLowerCase()
  const showFiles = narrow ? !reading : !collapsed

  useLayoutEffect(() => {
    const element = panel.current!
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setNarrow(entry.contentRect.width < 555)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return
    const request = new AbortController()
    setListError('')
    api<string[]>(base + '/repository-files', 'GET', undefined, request.signal)
      .then(items => { if (!request.signal.aborted) setPaths(items) })
      .catch(error => {
        if (!request.signal.aborted) { setPaths(undefined); setListError(message(error)) }
      })
    return () => request.abort()
  }, [base, visible, version])

  useEffect(() => {
    if (!selected || !visible) return
    const request = new AbortController()
    api<{ content: string }>(base + '/repository-file?path=' + encodeURIComponent(selected), 'GET', undefined, request.signal)
      .then(({ content }) => {
        if (request.signal.aborted) return
        content = content.replace(/\r\n?/g, '\n')
        let count = 1
        for (let i = 0; i < content.length; i++) if (content[i] === '\n') count++
        setPreview({ path: selected, content, count })
      })
      .catch(error => {
        if (!request.signal.aborted) setPreview({ path: selected, error: message(error) })
      })
    return () => request.abort()
  }, [base, selected, refresh, visible, version])

  const folders = useMemo(() => {
    const result = new Map<string, string[]>()
    for (const path of paths ?? []) {
      const parent = path.slice(0, path.lastIndexOf('/', path.length - 2) + 1)
      if (!result.has(parent)) result.set(parent, [])
      result.get(parent)!.push(path)
    }
    for (const group of result.values()) group.sort((a,b) =>
      Number(b.endsWith('/')) - Number(a.endsWith('/')) || a.localeCompare(b))
    return result
  }, [paths])

  const matches = useMemo(() => filter ? paths?.filter(p =>
    !p.endsWith('/') && p.toLowerCase().includes(filter)) : undefined, [filter, paths])

  function open(path: string) {
    setPreview(undefined)
    setSelected(path)
    setRefresh(v => v+1)
    setReading(true)
    if (narrow) requestAnimationFrame(() => back.current?.focus())
  }
  function toggleFiles() {
    if (narrow) setReading(false)
    else setCollapsed(!collapsed)
    if (!showFiles) requestAnimationFrame(() => search.current?.focus({ preventScroll: true }))
  }
  function fileRow(path: string) {
    return <button key={path} className="repo-entry repo-file" aria-label={path}
      aria-current={selected === path || undefined} onClick={() => open(path)}>
      <FileIcon path={path} /><span>{path.split('/').pop()}{filter && <small>{path}</small>}</span>
    </button>
  }
  function tree(folder: string): React.ReactNode {
    const items = folders.get(folder)
    if (!items?.length) return <p className="repo-note">{folder ? 'Empty folder' : 'No files to show.'}</p>
    return items.map(path => {
      if (!path.endsWith('/')) return fileRow(path)
      const isOpen = expanded.has(path)
      return <div key={path}>
        <button className="repo-entry" aria-expanded={isOpen} onClick={() => {
          const next = new Set(expanded)
          if (isOpen) next.delete(path)
          else next.add(path)
          setExpanded(next)
        }}>
          {isOpen ? <><ChevronDown /><FolderOpen /></> : <><ChevronRight /><Folder /></>}
          <span>{path.slice(folder.length,-1)}</span>
        </button>
        {isOpen && <div className="repo-children">{tree(path)}</div>}
      </div>
    })
  }
  const current = preview?.path === selected ? preview : undefined
  const lineCount = current && 'count' in current ? current.count : 0
  const label = narrow ? (filter ? 'Results' : 'Files') : showFiles ? 'Hide file tree' : 'Show file tree'
  return <div ref={panel} hidden={!visible} className="repository-files">
    <div className="repo-browser" hidden={!showFiles}>
      <div className="repo-search">
        <Search size={15} />
        <input ref={search} aria-label="Filter repository files by path" placeholder="Filter by path"
          value={query} spellCheck={false} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape') setQuery('')
            if (event.key === 'Enter' && matches?.length) open(matches[0])
            if (event.key === 'ArrowDown') { event.preventDefault(); list.current?.querySelector('button')?.focus() }
          }} />
        {query && <button className="icon-btn" aria-label="Clear filter" onClick={() => { setQuery(''); search.current?.focus() }}><X /></button>}
      </div>
      <div className="repo-heading"><strong>{filter ? 'Results' : 'Files'}</strong>
        <small role="status">{matches && matches.length + (matches.length === 1 ? ' file' : ' files')}</small>
        {narrow && selected && <button className="icon-btn" onClick={() => setReading(true)}>Done</button>}
        <button className="icon-btn" aria-label="Refresh file list" title="Refresh file list" onClick={() => setVersion(v => v+1)}><RefreshCw /></button>
      </div>
      <div className="repo-list" ref={list} onKeyDown={event => {
        if (!['ArrowUp','ArrowDown'].includes(event.key)) return
        event.preventDefault()
        const rows = Array.from(event.currentTarget.querySelectorAll('button'))
        const index = rows.indexOf(event.target as HTMLButtonElement) + (event.key === 'ArrowUp' ? -1 : 1)
        if (index < 0) search.current?.focus()
        else rows[index]?.focus()
      }}>
        {listError ? <p className="repo-note" role="alert">{listError}</p> :
          !paths ? <p className="repo-note" role="status">Loading files…</p> :
          matches ? matches.length ? matches.map(fileRow) : <p className="repo-note">No matching files.</p> : tree('')}
      </div>
    </div>
    <div className="repo-reader" hidden={narrow && !reading}>
      <div className="repo-toolbar">
        <button className="icon-btn" ref={back} aria-label={label} title={label} aria-expanded={showFiles}
          onClick={toggleFiles}>{narrow ? <><ArrowLeft />{label}</> : <PanelLeft />}</button>
        <div className="repo-path">{selected.slice(0,selected.lastIndexOf('/')+1)}<strong>{selected.split('/').pop()}</strong></div>
        {lineCount > 0 && lineCount <= 10000 && <button className="icon-btn" aria-pressed={wrap}
          aria-label="Wrap long lines" title="Wrap long lines" onClick={() => setWrap(!wrap)}><WrapText /></button>}
        {selected && <button className="icon-btn" aria-label="Refresh file" title="Refresh file"
          onClick={() => { open(selected); setVersion(v => v+1) }}><RefreshCw /></button>}
      </div>
      {!selected ? <div className="repo-empty"><FolderOpen /><h3>Select a file</h3>
        <p>Browse folders or filter by path to read a saved file.</p></div> :
        !current ? <p className="repo-note" role="status">Loading file…</p> :
        'error' in current ? <div className="repo-empty" role="alert"><FileText /><h3>Preview unavailable</h3>
          <p>{current.error}</p>{!showFiles && <button onClick={toggleFiles}>Browse files</button>}</div> :
        <Source path={selected} text={current.content} count={lineCount} wrap={wrap} />}
      <div className="repo-footer"><LockKeyhole size={13} /> Read-only
        {!!lineCount && <span>{lineCount.toLocaleString()} {lineCount === 1 ? 'line' : 'lines'} · UTF-8</span>}
      </div>
    </div>
  </div>
})
