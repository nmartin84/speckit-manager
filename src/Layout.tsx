import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Columns3, GitBranch, Layers3, PanelLeft, PanelRight, Settings2, Workflow } from 'lucide-react'

const destinations = { Workspace: Columns3, Workflows: Workflow, Skills: Layers3, Git: GitBranch, Settings: Settings2 }
type Destination = keyof typeof destinations
type Pane = 'chat' | 'documents'

function useBreakpoint(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const update = () => setMatches(media.matches)
    media.addEventListener('change', update)
    update()
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

export function useShellNavigation() {
  const [page, setPage] = useState<Destination>('Workspace')
  const [single, setSingle] = useState<Pane | null>(null)
  const [mobilePane, setMobilePane] = useState<Pane>('chat')
  const [drawer, setDrawer] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const compact = useBreakpoint('(max-width: 880px)')
  const phone = useBreakpoint('(max-width: 600px)')
  function navigate(next: Destination) {
    setPage(next)
    setDrawer(false)
  }
  function reveal(pane: Pane) {
    navigate('Workspace')
    setMobilePane(pane)
    setSingle(current => current && current !== pane ? null : current)
  }
  function toggle(pane: Pane) {
    if (compact) return reveal(pane)
    setSingle(current => current ? null : pane === 'chat' ? 'documents' : 'chat')
  }
  return {
    page, navigate, reveal, toggle,
    sidebar: phone ? drawer : sidebar,
    toggleSidebar: () => phone ? setDrawer(!drawer) : setSidebar(!sidebar),
    showContent: !phone || !drawer,
    chat: compact ? mobilePane === 'chat' : single !== 'documents',
    documents: compact ? mobilePane === 'documents' : single !== 'chat',
    phone,
  }
}

type ShellNavigation = ReturnType<typeof useShellNavigation>

function Divider({ label, resize }: {
  label: string
  resize: (width: number) => void
}) {
  const handleRef = useRef<HTMLDivElement>(null)
  const [percentage, setPercentage] = useState(0)
  useEffect(() => {
    const handle = handleRef.current!
    const panel = handle.previousElementSibling!
    const container = handle.parentElement!
    const observer = new ResizeObserver(() => {
      if (container.clientWidth) setPercentage(panel.getBoundingClientRect().width / container.clientWidth * 100)
    })
    observer.observe(panel)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])
  return <div ref={handleRef} role="separator" aria-orientation="vertical" aria-label={'Resize ' + label}
    aria-valuenow={Math.round(percentage)} aria-valuemin={0} aria-valuemax={100} tabIndex={0} className="divider"
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const width = event.currentTarget.previousElementSibling!.getBoundingClientRect().width
        resize(width + (event.key === 'ArrowRight' ? 20 : -20))
      }
    }}
    onPointerDown={event => {
      const handle = event.currentTarget
      handle.focus()
      handle.setPointerCapture(event.pointerId)
      const origin = event.clientX
      const width = handle.previousElementSibling!.getBoundingClientRect().width
      handle.onpointermove = move => resize(width + move.clientX - origin)
      handle.onlostpointercapture = () => { handle.onpointermove = null }
    }} />
}

export function Layout({ shell, navigation, header, workspace, documents, secondary, onPaneClick }: {
  shell: ShellNavigation
  navigation: ReactNode
  header?: ReactNode
  workspace: ReactNode
  documents?: ReactNode
  secondary: ReactNode
  onPaneClick?: React.MouseEventHandler<HTMLDivElement>
}) {
  const panes = useRef<HTMLDivElement>(null)
  const [sidebarWidth, setSidebarWidth] = useState<number>()
  const [split, setSplit] = useState(48)
  const isWorkspace = shell.page === 'Workspace'
  const dual = !!documents && shell.chat && shell.documents
  const tools = [
    { label: 'Navigation', Icon: PanelLeft, active: shell.sidebar, click: shell.toggleSidebar },
    ...(isWorkspace && documents ? [
      { label: 'Workspace', Icon: Columns3, active: shell.chat && shell.showContent, click: () => shell.toggle('chat') },
      { label: 'Documents', Icon: PanelRight, active: shell.documents && shell.showContent, click: () => shell.toggle('documents') },
    ] : []),
  ]
  return <div className="app" style={{ '--sidebar-width': sidebarWidth === undefined ? undefined : sidebarWidth + 'px' } as CSSProperties}>
    <header className="topbar">
      <div className="brand"><span className="brand-icon"><Layers3 size={18} /></span><span>Spec Manager</span></div>
      <nav className="destinations" aria-label="Main navigation">
        {(Object.keys(destinations) as Destination[]).map(name => {
          const Icon = destinations[name]
          return <button key={name} title={name} aria-label={name} aria-current={shell.page === name ? 'page' : undefined}
            onClick={() => shell.navigate(name)}><Icon /><span>{name}</span></button>
        })}
      </nav>
      <div className="panel-toggles">{tools.map(({ label, Icon, active, click }) =>
        <button key={label} title={label + ' panel'} aria-label={label + ' panel'} aria-pressed={active} className="icon-btn"
          onClick={click}><Icon /></button>)}</div>
    </header>
    <div className="shell-body">
      <section aria-label="Navigation" hidden={!shell.sidebar} className="panel sidebar">{navigation}</section>
      {shell.sidebar && !shell.phone && <Divider label="Navigation"
        resize={width => setSidebarWidth(Math.max(164, Math.min(window.innerWidth * .4, width)))} />}
      <main hidden={!shell.showContent}>
        <div className="workspace-page" hidden={!isWorkspace}>
          {header}
          <div className="panes" ref={panes} onClick={onPaneClick} onAuxClick={onPaneClick}>
            <section aria-label="Workspace" hidden={!!documents && !shell.chat} className="panel chat-panel"
              style={dual ? { flex: '0 0 ' + split + '%' } : undefined}>{workspace}</section>
            {dual && <Divider label="Workspace"
              resize={width => setSplit(Math.min(74, Math.max(26, width / panes.current!.clientWidth * 100)))} />}
            {documents && <section aria-label="Documents" hidden={!shell.documents} className="panel documents-panel">{documents}</section>}
          </div>
        </div>
        {!isWorkspace && <div className="secondary-page"><div className="page-inner">
          <h1>{shell.page}</h1>{secondary}
        </div></div>}
      </main>
    </div>
  </div>
}
