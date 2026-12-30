import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, ChevronDown, ChevronRight, FileCode2, FileText, Folder, FolderOpen,
  ImageIcon, PanelLeft, RefreshCw, Search, WrapText, X,
} from 'lucide-react'
import { repositoryImageType, type RepositoryImage } from '../shared/repository-images'
import { api, message, projectApi } from './api'
import { RepositoryEditor, repositoryDraft, type RepositoryVersion } from './RepositoryEditor'
import './repository-files.css'

function FileIcon({ path }: { path: string }) {
  if (repositoryImageType(path)) return <ImageIcon className="repo-code-icon" />
  if (/\.[cm]?[jt]sx?$/i.test(path)) return <span className="repo-type" aria-hidden="true">
    {/tsx?$/i.test(path) ? 'TS' : 'JS'}</span>
  if (/\.(json|css|html|xml|py|rs|go|sh|yaml|yml)$/i.test(path)) return <FileCode2 className="repo-code-icon" />
  return <FileText />
}

export type RepositoryTarget = { path: string } | { href: string; source?: string }
type ImagePreview = { src: string; format: string; width: number; height: number; size: number }
type Preview = { path: string } & ((RepositoryVersion & { count: number }) | { image: ImagePreview } | { error: string })

async function decodeImage(image: RepositoryImage): Promise<ImagePreview> {
  const source = new Image()
  source.src = 'data:' + image.mimeType + ';base64,' + image.data
  try {
    await source.decode()
  } catch {
    throw new Error('The image is damaged or could not be decoded.')
  }
  return {
    src: source.src, format: image.mimeType.slice(6).toUpperCase(),
    width: source.naturalWidth, height: source.naturalHeight, size: image.size,
  }
}

function ImageViewer({ image, path }: { image: ImagePreview; path: string }) {
  const [actual, setActual] = useState(false)
  const size = image.size < 1024 ? image.size + ' B' : Math.ceil(image.size / 1024).toLocaleString() + ' KiB'
  return <>
    <div className={'repo-image' + (actual ? ' repo-actual' : '')} role="region" aria-label="Image preview" tabIndex={0}>
      <img src={image.src} alt={path} />
    </div>
    <div className="repo-footer">
      <small role="status">{image.format} · {image.width} × {image.height} · {size}</small>
      <button onClick={() => setActual(!actual)}>{actual ? 'Fit to view' : 'Actual size'}</button>
    </div>
  </>
}

function previewOf(path: string, version: RepositoryVersion) {
  const content = version.content.replace(/\r\n?/g, '\n')
  let count = 1
  for (let i = 0; i < content.length; i++) if (content[i] === '\n') count++
  return { ...version, path, content, count }
}

export const RepositoryFiles = memo(function RepositoryFiles({ project, visible, target, select }: {
  project: string
  visible: boolean
  target?: RepositoryTarget
  select(target: RepositoryTarget): void
}) {
  const base = projectApi(project)
  const [paths, setPaths] = useState<string[]>()
  const [listError, setListError] = useState('')
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(new Set<string>())
  const [preview, setPreview] = useState<Preview>()
  const selected = target && 'path' in target ? target.path : preview?.path ?? ''
  // Drafts and writes always use the resolved path, including for links.
  const url = base + '/repository-file?path=' + encodeURIComponent(selected)
  const resolvedLink = useRef<{ target: RepositoryTarget; path: string } | undefined>(undefined)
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

  useLayoutEffect(() => {
    if (!target) return
    setPreview(undefined)
    setReading(true)
    const frame = requestAnimationFrame(() => {
      if ('href' in target || panel.current!.clientWidth < 555) back.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [target])

  useEffect(() => {
    if (!target || !visible) return
    const request = new AbortController()
    // Resolve a new link once. Refreshes and tab switches use the same
    // project-relative path as the tree, without reopening collapsed folders.
    const lookup = resolvedLink.current?.target === target ? resolvedLink.current : target
    const params = new URLSearchParams()
    if ('href' in lookup) {
      params.set('href', lookup.href)
      if (lookup.source) params.set('source', lookup.source)
    } else params.set('path', lookup.path)
    type FileResponse = { path?: string } & (RepositoryVersion | { image: RepositoryImage })
    api<FileResponse>(base + '/repository-file?' + params, 'GET', undefined, request.signal)
      .then(async file => {
        if (request.signal.aborted) return
        const path = 'path' in lookup ? lookup.path : file.path
        if (!path) throw new Error('The repository link could not be resolved.')
        const next = 'image' in file ? { path, image: await decodeImage(file.image) } : previewOf(path, file)
        if (request.signal.aborted) return
        setPreview(next)
        if ('path' in lookup) return
        resolvedLink.current = { target, path }
        setExpanded(previous => {
          const folders = new Set(previous)
          for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i+1)) folders.add(path.slice(0,i+1))
          return folders
        })
      })
      .catch(error => {
        if (!request.signal.aborted) setPreview({ path: 'path' in lookup ? lookup.path : '', error: message(error) })
      })
    return () => request.abort()
  }, [base, target, refresh, visible, version])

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
    select({ path })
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
  const file = current && 'content' in current ? current : undefined
  const draft = repositoryDraft(url)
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
        {narrow && target && <button className="icon-btn" onClick={() => setReading(true)}>Done</button>}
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
        {file && file.count <= 10000 && <button className="icon-btn" aria-pressed={wrap}
          aria-label="Wrap long lines" title="Wrap long lines" onClick={() => setWrap(!wrap)}><WrapText /></button>}
        {target && <button className="icon-btn" aria-label="Refresh file" title="Refresh file"
          onClick={() => { select(selected ? { path: selected } : { ...target }); setVersion(v => v+1) }}><RefreshCw /></button>}
      </div>
      {!target ? <div className="repo-empty"><FolderOpen /><h3>Select a file</h3>
        <p>Browse folders or filter by path to open a file.</p></div> :
        !current ? <p className="repo-note" role="status">Loading file…</p> :
        'image' in current ? <ImageViewer key={url} path={selected} image={current.image} /> :
        'error' in current && !draft ? <div className="repo-empty" role="alert"><FileText /><h3>Preview unavailable</h3>
          <p>{current.error}</p>{!showFiles && <button onClick={toggleFiles}>Browse files</button>}</div> :
        <RepositoryEditor key={url} url={url} path={selected} disk={file} wrap={wrap}
          readError={'error' in current ? current.error : ''}
          refresh={() => setRefresh(v => v+1)}
          onSaved={saved => {
            setPreview(prev => prev?.path === selected ? previewOf(selected, saved) : prev)
            setVersion(v => v+1)
          }} />}
    </div>
  </div>
})
