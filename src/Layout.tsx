import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { GitBranch, HardDrive, Layers3, Menu, Settings2, Workflow, X } from 'lucide-react'
import { Dialog } from './Dialog'

const tools = { Workflows: Workflow, Skills: Layers3, Git: GitBranch }
type Tool = keyof typeof tools | 'Settings'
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
  const [tool, setTool] = useState<Tool | null>(null)
  const [mobilePane, setMobilePane] = useState<Pane>('chat')
  const [drawer, setDrawer] = useState(false)
  const compact = useBreakpoint('(max-width: 880px)')
  const phone = useBreakpoint('(max-width: 600px)')
  useEffect(() => { if (!phone) setDrawer(false) }, [phone])
  function reveal(pane: Pane) {
    setTool(null)
    setDrawer(false)
    setMobilePane(pane)
  }
  return {
    tool, setTool, reveal, setDrawer, phone, compact,
    sidebar: !phone || drawer,
    chat: !compact || mobilePane === 'chat',
    documents: !compact || mobilePane === 'documents',
  }
}

type ShellNavigation = ReturnType<typeof useShellNavigation>

function Divider({ label, resize }: {
  label: string
  resize: (width: number, divider: HTMLDivElement) => void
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
        resize(width + (event.key === 'ArrowRight' ? 20 : -20), event.currentTarget)
      }
    }}
    onPointerDown={event => {
      const handle = event.currentTarget
      handle.focus()
      handle.setPointerCapture(event.pointerId)
      const origin = event.clientX
      const width = handle.previousElementSibling!.getBoundingClientRect().width
      handle.onpointermove = move => resize(width + move.clientX - origin, handle)
      handle.onlostpointercapture = () => { handle.onpointermove = null }
    }} />
}

export function Layout({ shell, navigation, readiness, setup, header, workflow, workspace, documents, projectChat, toolContent, onPaneClick }: {
  shell: ShellNavigation
  navigation: ReactNode
  readiness?: ReactNode
  setup?: () => void
  header?: ReactNode
  workflow?: ReactNode
  projectChat?: { open: boolean; close(): void; render(menu: ReactNode): ReactNode }
  workspace: ReactNode
  documents?: ReactNode
  toolContent: ReactNode
  onPaneClick?: React.MouseEventHandler<HTMLDivElement>
}) {
  const [sidebarWidth, setSidebarWidth] = useState<number>()
  const [chatWidth, setChatWidth] = useState(36)
  const menu = useRef<HTMLButtonElement>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  function changeMenu(open: boolean) {
    shell.setDrawer(open)
    requestAnimationFrame(() => (open ? dismiss : menu).current?.focus())
  }
  const body = useRef<HTMLDivElement>(null)
  const [overlay, setOverlay] = useState(false)
  const open = !!projectChat?.open
  useLayoutEffect(() => {
    if (!open) return
    const container = body.current!
    // Measure after sidebar resizing so both feature panes remain usable while docked.
    const measure = () => setOverlay(container.clientWidth < 940)
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(container)
    return () => observer.disconnect()
  }, [open])
  const covered = open && overlay
  const menuButton = shell.phone && <button ref={menu} aria-label="Menu" aria-controls="sidebar"
    className={open ? 'icon-btn' : undefined} onClick={() => changeMenu(true)}><Menu />{!open && 'Menu'}</button>
  const split = !!workspace && !!documents
  const dual = split && shell.chat && shell.documents
  function resizeChat(width: number, divider: HTMLDivElement) {
    const percent = width / divider.parentElement!.clientWidth * 100
    setChatWidth(Math.min(60, Math.max(26, percent)))
  }
  return <div className="app" style={{ '--sidebar-width': sidebarWidth === undefined ? undefined : sidebarWidth + 'px' } as CSSProperties}>
    <div className="shell-body">
      <section id="sidebar" aria-label="Navigation" hidden={!shell.sidebar} className="panel sidebar"
        onKeyDown={event => {
          if (shell.phone && event.key === 'Escape' && !event.defaultPrevented) {
            event.preventDefault()
            changeMenu(false)
          }
        }}>
        {shell.phone && <button ref={dismiss} className="icon-btn close-menu" aria-label="Close menu"
          onClick={() => changeMenu(false)}><X /></button>}
        {navigation}
        <nav className="sidebar-foot" aria-label="Workspace tools">
          {readiness}
          {(Object.keys(tools) as (keyof typeof tools)[]).map(name => {
            const Icon = tools[name]
            return <button key={name} className="nav-row" aria-haspopup="dialog"
              onClick={() => shell.setTool(name)}><Icon />{name}</button>
          })}
          {setup && <button className="nav-row" aria-haspopup="dialog" onClick={setup}>
            <HardDrive />Framework &amp; dependencies</button>}
          <button className="nav-row" aria-haspopup="dialog" onClick={() => shell.setTool('Settings')}>
            <Settings2 />Settings</button>
        </nav>
      </section>
      {!shell.phone && <Divider label="Navigation"
        resize={width => setSidebarWidth(Math.max(164, Math.min(window.innerWidth * .4, width)))} />}
      <main hidden={shell.phone && shell.sidebar}>
        <div className="workspace-page margin-threads">
          {header}
          <div ref={body} className="workspace-body">
            <div className="feature-workspace" inert={covered}>
              {workflow}
              {shell.compact && (shell.phone || split) && <nav className="pane-switch" aria-label="Workspace panes">
                {!open && menuButton}
                {split && <>
                  <button aria-pressed={shell.chat} onClick={() => shell.reveal('chat')}>Chat</button>
                  <button aria-pressed={shell.documents} onClick={() => shell.reveal('documents')}>Documents</button>
                </>}
              </nav>}
              <div className="panes" onClick={onPaneClick} onAuxClick={onPaneClick}>
                {workspace && <section aria-label="Workspace" hidden={split && !shell.chat} className="panel chat-panel"
                  style={dual ? { flex: '0 0 ' + chatWidth + '%' } : undefined}>{workspace}</section>}
                {dual && <Divider label="Workspace" resize={resizeChat} />}
                {documents && <section aria-label="Documents" hidden={split && !shell.documents} className="panel documents-panel">{documents}</section>}
              </div>
            </div>
            {covered && <div className="project-chat-shade" onClick={projectChat.close} />}
            {projectChat && <aside id="project-chat" aria-label="Project chat" hidden={!open}
              className={'project-chat' + (covered ? ' overlay' : '')} onClick={onPaneClick} onAuxClick={onPaneClick}>
              {projectChat.render(open && menuButton)}
            </aside>}
          </div>
        </div>
      </main>
    </div>
    {shell.tool && <Dialog key={shell.tool} title={shell.tool} close={() => shell.setTool(null)} wide>
      <div className="tool-content">{toolContent}</div>
    </Dialog>}
  </div>
}
