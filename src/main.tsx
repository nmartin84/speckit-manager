import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  ListFilter,
  MessageSquare,
  MessageSquareText,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  LoaderCircle,
  LockKeyhole,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react'
import {
  api,
  message,
  projectApi,
  type Project,
  type Settings,
  type State,
} from './api'
import { Layout, useShellNavigation } from './Layout'
import { ReviewMenu, reviewBadge, ReviewBadge, type ReviewSummary } from './ReviewMenu'
import { ProjectSwitcher } from './Sidebar'
import { isRepositoryHref } from '../shared/repository-link'
import { DocumentPane, hasDocumentDraft } from './DocumentPane'
import { RepositoryFiles, type RepositoryTarget } from './RepositoryFiles'
import { SystemHealth } from './SystemHealth'
import { GitWorkspace } from './GitWorkspace'
import { FeatureChanges } from './GitChanges'
import { Register } from './Register'
import { AgentChat, type PreparedRequest } from './AgentChat'
import { useTaskThreads } from './task-threads'
import { AgentSettings } from './AgentSettings'
import { StageNavigation, WorkflowControls } from './WorkflowControls'
import { featureStatuses, type Feature, type FeatureStatus, type GuidedStage, type NativeFramework, type Workspace } from '../shared/workspace'
import { artifactTabs } from '../shared/specification'
import { componentIndex } from '../shared/components'
import { ComponentPicker } from './ComponentPicker'
import { FrameworkSetup, FeatureDetails, NewFeature } from './FrameworkControls'
import { agents, assessTools, type EnvironmentReport } from '../shared/environment'
import './style.css'

import { Dialog } from './Dialog'
const LazySkillsLibrary = lazy(() => import('./SkillsLibrary').then(module => ({ default:module.SkillsLibrary })))
function SkillsLibrary(props: React.ComponentProps<typeof LazySkillsLibrary>) {
  return <Suspense fallback={<p>Loading skills…</p>}><LazySkillsLibrary {...props} /></Suspense>
}


function Preferences({
  state,
  done,
  project,
}: {
  state: State
  done: (s: Settings) => void
  project?: Project
}) {
  const [settings, set] = useState(state.settings)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [health, setHealth] = useState(false)
  return (
    <>
    <div className="settings-sections" aria-label="Settings sections">
      <button aria-pressed={!health} onClick={() => setHealth(false)}>General</button>
      <button aria-pressed={health} onClick={() => setHealth(true)}>System health</button>
    </div>
    {health ? <SystemHealth key={project?.agent + ':' + project?.framework} initialAgent={project?.agent || settings.agent} initialFramework={project?.framework} /> :
    <form
      onChange={() => setSaved(false)}
      onSubmit={async (e) => {
        e.preventDefault()
        setError('')
        setSaved(false)
        try {
          done(await api<Settings>('/api/settings', 'PUT', settings))
          setSaved(true)
        } catch (e) {
          setError(message(e))
        }
      }}
    >
      <label>
        Appearance
        <select
          aria-label="Appearance"
          value={settings.theme}
          onChange={(e) =>
            set({ ...settings, theme: e.target.value as Settings['theme'] })
          }
        >
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </label>
      <label>
        Default project directory
        <input
          value={settings.directory}
          onChange={(e) => set({ ...settings, directory: e.target.value })}
        />
      </label>
      <label>
        Default project agent
        <select
          value={settings.agent}
          onChange={(e) => set({ ...settings, agent: e.target.value })}
        >
          {agents.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label className="check">
        Framework CLI installation
        <select value={settings.installation ?? 'isolated'} onChange={e => set({ ...settings, installation: e.target.value as Settings['installation'] })}>
          <option value="isolated">Isolated tools in the metadata directory</option>
          <option value="manual">Manual installation instructions</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={settings.logging}
          onChange={(e) => set({ ...settings, logging: e.target.checked })}
        />
        Log document saves to the server console
      </label>
      <label>
        Metadata directory<code>{state.dataDir}</code>
      </label>
      <p className="hint">
        Set SPEC_MANAGER_DATA at startup to change the storage location.
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="primary">
        <Check />
        Save settings
      </button>
      {saved && <small role="status">Settings saved.</small>}
    </form>}
    </>
  )
}

function ProjectIdentity({ project, updated }: { project: Project; updated(p: Project): void }) {
  const [name, setName] = useState(project.name)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <form className="page-card" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError(''); setSaved(false)
    try {
      const result = await api<Project>(projectApi(project.id) + '/identity', 'PUT', {name})
      updated(result); setName(result.name); setSaved(true)
    } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }}><h2>Project identity</h2>
    <label>Project name<input required maxLength={160} disabled={busy} value={name} onChange={e => { setName(e.target.value); setSaved(false) }} /></label>
    <label>Repository location<input readOnly value={project.root} /></label>
    <button disabled={busy || !name.trim() || name.trim() === project.name}>Save project name</button>
    {error && <p role="alert">{error}</p>}{saved && <small role="status">Project name saved.</small>}
  </form>
}

const parent = (file: string) =>
  file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : ''
const leaf = (file: string) => file.slice(file.lastIndexOf('/') + 1)

function scopeDocument(feature: Feature | undefined, frameworks: NativeFramework[], files: string[]) {
  if (feature) return feature.documents.find(path => path.endsWith('/spec.md')) || feature.documents[0] || ''
  const owned = new Set(frameworks.flatMap(f => f.features.flatMap(item => [...item.documents, ...(item.linked || [])])))
  return frameworks.flatMap(f => f.projectDocuments)[0] || files.find(path => !owned.has(path)) || ''
}

function featureNumber(feature: Feature) {
  return feature.key.startsWith('speckit:') ? /^(\d+)-/.exec(leaf(feature.key))?.[1] : undefined
}

function featureLabel(feature: Feature) {
  const folder = feature.key.slice(feature.key.indexOf(':') + 1)
  if (feature.name !== folder) return feature.name
  const label = leaf(folder).replace(/^\d+-/, '').replaceAll('-', ' ')
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function statusClass(status: string) {
  if (status === 'Complete' || status === 'Approved') return 'chip success'
  return status === 'Draft' ? 'chip' : 'chip pending'
}

function featureStatus(feature: Feature, documentReview?: string) {
  return feature.review && feature.review !== 'Draft' ? feature.review : documentReview || 'Draft'
}

function FeatureStatusPicker({ project, feature, documentReview, saved }: {
  project: string; feature: Feature; documentReview?: string; saved(review: FeatureStatus): void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const review = feature.review ?? 'Draft'
  const status = featureStatus(feature, documentReview)
  async function change(value: string) {
    if (busy || value === review) return
    setBusy(true)
    setError('')
    try {
      const result = await api<{ review: FeatureStatus }>(projectApi(project) + '/features', 'PATCH',
        { key: feature.key, review: value })
      saved(result.review)
    } catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }
  return <>
    <label className="feature-status" title={status === review ? 'Change feature status' : status + ' from document reviews'}>
      <span aria-hidden="true" className={statusClass(status)}>
        {status}{busy ? <LoaderCircle size={12} /> : <ChevronDown size={12} />}
      </span>
      <select aria-label="Feature status" aria-busy={busy} aria-disabled={busy} value={review}
        onChange={event => void change(event.target.value)}>
        {featureStatuses.map(value => <option key={value} value={value}>
          {value === 'Draft' && documentReview ? 'Draft (show ' + documentReview + ' from documents)' : value}
        </option>)}
      </select>
    </label>
    {error && <span role="alert">{error}</span>}
  </>
}

function ThemeSwitch({ settings, saved }: { settings: Settings; saved(value: Settings): void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const theme = settings.theme === 'dark' ? 'light' : 'dark'
  const label = 'Switch to ' + theme + ' theme'
  async function change() {
    setBusy(true)
    setError('')
    try {
      saved(await api<Settings>('/api/settings', 'PUT', { ...settings, theme }))
    } catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }
  return <>
    <button className="icon-btn theme-switch" aria-label={label} title={label} disabled={busy} onClick={change}>
      {theme === 'light' ? <Sun /> : <Moon />}
    </button>
    {error && <span role="alert">{error}</span>}
  </>
}

function ProjectWorkspace({
  project, projects, openSetup,
  projectOpen, setProjectOpen,
  updated,
  navigation,
  shell,
  preferences,
  themeSwitch,
}: {
  project: Project
  projects: Project[]
  projectOpen: boolean
  setProjectOpen(open: boolean): void
  openSetup(project:string):void
  updated: (project: Project) => void
  navigation: React.ReactNode
  shell: ReturnType<typeof useShellNavigation>
  preferences: React.ReactNode
  themeSwitch: React.ReactNode
}) {
  const [file, setFile] = useState(() => localStorage.getItem('file:' + project.id) || '')
  const [artifact, setArtifact] = useState('')
  const [repositoryOpen, setRepositoryOpen] = useState(false)
  const [repositoryTarget, setRepositoryTarget] = useState<RepositoryTarget>()
  function select(path: string) {
    setRepositoryOpen(false)
    setArtifact('')
    setFile(path)
    localStorage.setItem('file:' + project.id, path)
  }
  const [files, setFiles] = useState<string[]>([])
  const [frameworks, setFrameworks] = useState<NativeFramework[]>([])
  const [componentFilter, setComponentFilter] = useState('')
  const [summary, setSummary] = useState<ReviewSummary>({ reviews: {}, unresolved: {} })
  const { reviews } = summary
  const [runningFeature, setRunningFeature] = useState<string>()
  const [reviewTarget, setReviewTarget] = useState<{ file: string }>()
  const [frameworkReady, setFrameworkReady] = useState<boolean | null>(null)
  const [control, setControl] = useState('')
  const scopeKey = 'scope:' + project.id
  const [scope, setScope] = useState(localStorage.getItem(scopeKey) ?? '')
  const initialized = useRef(false)
  const [initialRequest, setInitialRequest] = useState<PreparedRequest>()
  const [feedbackTurn, setFeedbackTurn] = useState<{ chat: string; turn: string }>()
  const [projectRequest, setProjectRequest] = useState<PreparedRequest>()
  const [projectFeedback, setProjectFeedback] = useState<typeof feedbackTurn>()
  // Only keep a hidden chat mounted if it was opened in this project.
  const [keepProjectChat, setKeepProjectChat] = useState(false)
  const projectToggle = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const closeProjectChat = React.useCallback(() => {
    setKeepProjectChat(true)
    setProjectOpen(false)
    projectToggle.current?.focus({preventScroll:true})
  }, [setProjectOpen])
  useLayoutEffect(() => {
    if (!projectOpen) return
    closeButton.current?.focus({preventScroll:true})
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
          document.querySelector('dialog[open], :popover-open')) return
      event.preventDefault()
      closeProjectChat()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [projectOpen, closeProjectChat])
  const [settingsScope, setSettingsScope] = useState<string | null>(null)
  const [projectSkills, setProjectSkills] = useState(false)
  const [remediation,setRemediation] = useState<{stage:string;packageId?:string}>()
  function openSettings(key: string) {
    if (!key) { shell.setTool('Settings'); return }
    setSettingsScope(key)
  }
  const [settingsVersion, setSettingsVersion] = useState(0)
  const [railAction, setRailAction] = useState<HTMLSpanElement | null>(null)
  const [allReviews, setAllReviews] = useState(false)
  const [environment, setEnvironment] = useState<EnvironmentReport>()
  const [environmentError, setEnvironmentError] = useState(false)
  const checkingSetup = control === 'Framework setup'
  const checkingPreferences = shell.tool === 'Settings'
  useEffect(() => {
    if (checkingSetup) return
    let alive = true
    setEnvironment(undefined); setEnvironmentError(false)
    api<EnvironmentReport>('/api/environment', 'POST', {}).then(report => { if (alive) setEnvironment(report) })
      .catch(() => { if (alive) setEnvironmentError(true) })
    return () => { alive = false }
  }, [project.agent, settingsVersion, checkingSetup, checkingPreferences])
  const [workflowVersion, refreshWorkflow] = useState(0)
  const [browsing, setBrowsing] = useState(false)
  const [branch, setBranch] = useState('')
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [template, setTemplate] = useState('')
  const [createError, setCreateError] = useState('')
  const selected = useRef(file)
  selected.current = file
  const apiBase = projectApi(project.id)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        let list: string[]
        let warning = ''
        try {
          const workspace = await api<Workspace>(apiBase + '/workspace')
          list = workspace.files
          if (alive && !initialized.current) {
            initialized.current = true
            const features = workspace.frameworks.flatMap(f => f.features)
            const savedScope = localStorage.getItem(scopeKey)
            const initial = savedScope ? features.find(f => f.key === savedScope)
              : features.find(f => f.documents.includes(selected.current)) ?? features[0]
            setScope(initial?.key ?? '')
            localStorage.setItem(scopeKey, initial?.key ?? '')
            if (!selected.current || (savedScope && !initial) || (!savedScope && initial && !initial.documents.includes(selected.current))) {
              const first = scopeDocument(initial, workspace.frameworks, list)
              selected.current = first; select(first)
            }
          } else if (alive) {
            const current = localStorage.getItem(scopeKey)
            if (current && !workspace.frameworks.some(f => f.features.some(item => item.key === current))) {
              localStorage.setItem(scopeKey, '')
              setScope(''); setInitialRequest(undefined)
              const next = scopeDocument(undefined, workspace.frameworks, list)
              if (!hasDocumentDraft(project.id, selected.current)) { selected.current = next; select(next) }
              else setArtifact('')
            }
          }
          if (alive) {
            setSummary({ reviews: workspace.reviews ?? {}, unresolved: workspace.unresolved ?? {} })
            setRunningFeature(workspace.runningFeature)
          }
          if (alive) { setFrameworks(workspace.frameworks); setBranch(workspace.branch || ''); setFrameworkReady(workspace.frameworkReady ?? null) }
        } catch (e) {
          list = await api<string[]>(apiBase + '/files')
          warning = message(e)
          if (alive && !initialized.current) setScope('')
        }
        if (alive) {
          setFiles(list)
          setLoaded(true)
          setError(warning)
          if (!initialized.current && !selected.current && list.length)
            select(list.find((f) => /(^|\/)spec\.md$/i.test(f)) || list[0])
        }
      } catch (e) {
        if (alive) setError(message(e))
      } finally {
        if (alive) timer = setTimeout(refresh, 4000)
      }
    }
    void refresh()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [apiBase, settingsVersion, workflowVersion, project.agent, project.framework])
  const features = frameworks.flatMap(framework => framework.features)
  const feature = features.find(f => f.key === scope)
  const components = [...componentIndex(features).values()].sort((a, b) => a.name.localeCompare(b.name))
  const componentNames = components.map(item => item.name)
  const groups = components.map(({ name, features }) => ({
    id: 'c:' + name, label: name.toLowerCase() === 'others' ? name + ' (component)' : name, features,
  }))
  const unassigned = features.filter(item => !item.components?.length)
  if (unassigned.length) groups.push({ id: 'unassigned', label: 'Others', features: unassigned })
  const filter = components.length && groups.some(group => group.id === componentFilter) ? componentFilter : ''
  useEffect(() => {
    if (componentFilter && !filter) setComponentFilter('')
  }, [componentFilter, filter])
  const activeFramework = frameworks.find(f => f.features.includes(feature!))
  const agent = agents.find(a => a === project.agent)
  const checkedFramework = activeFramework ?? frameworks.find(f => f.name === project.framework) ?? frameworks[0]
  const toolIssues = environment && agent ? assessTools(environment, agent, checkedFramework?.name || project.framework)
    .filter(tool => tool.required && tool.status !== 'Available') : []
  const readiness = environmentError ? 'Check unavailable' : !environment || !loaded ? 'Checking…' :
    toolIssues.length ? (toolIssues[0].label === project.agent ? '' : toolIssues[0].label + ' · ') + toolIssues[0].status :
    !checkedFramework || checkedFramework.checks.length || (checkedFramework.name === project.framework && frameworkReady !== true) ? 'Setup required' : 'Ready'
  const canCreateFeature = frameworks.some(f => f.actions.some(action => action.scope === 'create'))
  const owners = frameworks.flatMap(f => f.features).filter(f => f.documents.includes(file) || f.linked?.includes(file))
  const reviewScope = owners.find(f => f.key === scope)?.key ?? (owners.length === 1 ? owners[0].key : '')
  const tabs = feature && activeFramework ? artifactTabs(feature, activeFramework) : []
  const currentTab = tabs.find(t => artifact ? t.label === artifact : t.paths.includes(file))
  const showingChanges = !!feature && artifact === 'Changes'
  const displayed = artifact ? currentTab?.paths[0] : file
  useEffect(() => {
    if (artifact && displayed) select(displayed)
  }, [artifact, displayed])
  const documentTabs = feature ? (file && !tabs.some(t => t.paths.includes(file)) ? [file] : []) :
    files.filter(f => parent(f) === parent(file))
  function documentReview(item: Feature) {
    const reviewed = [...item.documents, ...(item.linked || [])].map(path => reviews[path]).filter(Boolean)
    return reviewed.find(status => status !== 'Approved') || reviewed[0]
  }
  function updateFeature(key: string, changes: Pick<Feature, 'review' | 'components'>) {
    setFrameworks(current => current.map(f => ({ ...f, features: f.features.map(item =>
      item.key === key ? { ...item, ...changes } : item) })))
    refreshWorkflow(v => v + 1)
  }
  function openFeature(key: string, request?: PreparedRequest) {
    if (!key) {
      setProjectRequest(request)
      setProjectFeedback(undefined)
      shell.setDrawer(false)
      setProjectOpen(true)
      return
    }
    setAllReviews(false)
    setFeedbackTurn(undefined)
    setInitialRequest(request)
    localStorage.setItem(scopeKey, key)
    setScope(key)
    shell.reveal('chat')
    if (key !== scope) {
      const nextFeature = frameworks.flatMap(f => f.features).find(f => f.key === key)
      localStorage.setItem('scope-file:' + project.id + ':' + scope, file)
      const remembered = localStorage.getItem('scope-file:' + project.id + ':' + key)
      const owned = nextFeature ? [...nextFeature.documents, ...(nextFeature.linked || [])] :
        files.filter(path => !frameworks.some(f => f.features.some(item => item.documents.includes(path) || item.linked?.includes(path))))
      const next = remembered && owned.includes(remembered) ? remembered : scopeDocument(nextFeature, frameworks, files)
      selected.current = next; select(next)
    }
  }
  function prepareStage(stage: GuidedStage) {
    if (!stage.prompt || !feature?.guidance || !activeFramework) return
    openFeature(stage.scope === 'project' ? '' : scope, { id: stage.id, framework: activeFramework.name,
      workflow: feature.guidance.workflow, origin: stage.scope === 'project' ? feature.key : undefined,
      manual: stage.manual, command: stage.command, prompt: stage.prompt, skillBindings:stage.skillBindings, skipped: stage.state === 'skipped' })
  }
  const documents = files.filter(path => path.toLowerCase().includes(query.toLowerCase()))
  function openDocument(path: string) {
    select(path)
    setBrowsing(false)
    shell.reveal('documents')
  }
  function openReview(path: string) {
    setReviewTarget({ file: path })
    openDocument(path)
  }
  const reviewMenu = <ReviewMenu summary={summary} feature={feature} displayed={displayed}
    all={allReviews} setAll={setAllReviews} openFile={openReview} />
  const fileTabs = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const nav = fileTabs.current
    const selected = nav?.querySelector<HTMLElement>('.chosen')
    if (nav && selected) {
      const item = selected.getBoundingClientRect(), strip = nav.getBoundingClientRect()
      if (item.left < strip.left) nav.scrollLeft += item.left - strip.left
      else if (item.right > strip.right) nav.scrollLeft += item.right - strip.right
      if (item.top < strip.top) nav.scrollTop += item.top - strip.top
      else if (item.bottom > strip.bottom) nav.scrollTop += item.bottom - strip.bottom
    }
  }, [displayed, artifact, loaded, scope, repositoryOpen])
  function fileButton(label: string, paths: string[], active: boolean, title: string, click: () => void) {
    active = active && !repositoryOpen
    const badge = reviewBadge(paths, summary)
    return <button key={paths.length === 1 ? paths[0] : label} aria-pressed={active} className={active ? 'chosen' : ''}
      aria-description={badge?.text} title={title + (badge ? ' · ' + badge.text : '')} onClick={() => { setRepositoryOpen(false); click() }}>
      {label}<ReviewBadge badge={badge} />
    </button>
  }
  const threads = useTaskThreads(project.id, feature, displayed, openDocument)
  const projectThreads = useTaskThreads(project.id, undefined, undefined, openDocument)
  const workflowControls = (activeFramework ? [activeFramework] : frameworks).map(f =>
    <WorkflowControls key={f.name + ':' + scope} project={project.id} framework={f} feature={feature}
      saved={assigned => { refreshWorkflow(v => v + 1); if (assigned) shell.setTool(null) }} />)
  const setup = <button onClick={() => setControl('Framework setup')}>{frameworkReady === false ? 'Resume setup' : 'Framework setup'}</button>
  const workflow = activeFramework?.workflows?.find(w => w.id === feature?.guidance?.workflow)
  const frameworkName = activeFramework?.name || project.framework
  const projectFramework = frameworks.find(f => f.name === project.framework)
  const openPreferences = () => { setControl(''); shell.setTool('Settings') }
  function agentSaved(p: Project) { updated(p); setSettingsVersion(v => v + 1) }
  const documentStatus = file && reviews[file]
  const reviewFile = feature && [...feature.documents, ...(feature.linked ?? [])].find(p =>
    reviews[p] && reviews[p] !== 'Approved' && reviews[p] !== 'Draft')
  const title = feature ? (feature.key.startsWith('speckit:') ? leaf(feature.key) : featureLabel(feature)) : project.name
  const componentPicker = feature && <ComponentPicker key={feature.key} project={project.id} feature={feature} components={components}
    saved={components => updateFeature(feature.key, { components })} />
  const statusPicker = feature && <FeatureStatusPicker key={feature.key} project={project.id} feature={feature}
    documentReview={documentReview(feature)} saved={review => updateFeature(feature.key, { review })} />
  return <>
    <Layout shell={shell} onPaneClick={event => {
      if (event.defaultPrevented || event.button > 1 || !(event.target instanceof Element)) return
      const anchor = event.target.closest<HTMLAnchorElement>('.markdown a[href]')
      if (!anchor) return
      const href = anchor.getAttribute('href')!
      if (!isRepositoryHref(href)) return
      event.preventDefault()
      const source = anchor.closest('.documents-panel') ? displayed : undefined
      if (anchor.closest('.project-chat.overlay')) closeProjectChat()
      setRepositoryTarget({ href, source })
      setRepositoryOpen(true)
      shell.reveal('documents')
    }}
      navigation={<>
        {navigation}
        <div className="sidebar-lists">
          <div className="nav-group feature-navigation">
            <div className="sidebar-feature-tools">
              <strong>Features</strong>
              {feature && <button className="icon-btn" aria-label="Feature details" title="Feature details"
                onClick={() => setControl('Feature details')}><SlidersHorizontal /></button>}
              {canCreateFeature && <button className="icon-btn" aria-label="New feature" title="New feature"
                onClick={() => setControl('New feature')}><Plus /></button>}
            </div>
            {!!components.length && <div className="component-picker-row">
              <ListFilter size={15} />
              <select className="component-filter" aria-label="Filter features by component"
                value={filter} onChange={event => setComponentFilter(event.target.value)}>
                <option value="">All components ({features.length})</option>
                {groups.map(group => <option key={group.id} value={group.id}>{group.label} ({group.features.length})</option>)}
              </select>
            </div>}
            {groups.map((group, index) => (!filter || group.id === filter) &&
              <details className="component-group" key={filter ? 'filtered:' + group.id : group.id} open>
                <summary><ChevronRight size={14} /><Folder size={16} className="component-folder"
                  style={{ color: group.id === 'unassigned' ? 'var(--muted)' : ['var(--accent)', 'var(--purple)', 'var(--green)'][index % 3] }} />
                  <span>{group.label}</span><small>{group.features.length}</small></summary>
                <div className="component-children">{group.features.map(item => {
                  const number = featureNumber(item)
                  const status = featureStatus(item, documentReview(item))
                  const running = item.key === runningFeature
                  return <button key={item.key} data-scope={item.key} title={item.name + ' · ' + status + (running ? ' · Chat in progress' : '')}
                    aria-current={scope === item.key || undefined} className={'nav-row ' + (scope === item.key ? 'active' : '')}
                    onClick={() => openFeature(item.key)}>{number ? <code>{number}</code> : <Folder />}<span>{featureLabel(item)}</span>
                    {running
                      ? <LoaderCircle className="feature-chat-spinner" strokeWidth={3} role="img" aria-label={'Chat in progress · ' + status} />
                      : status === 'Complete'
                        ? <CircleCheck className="feature-complete" role="img" aria-label={status} />
                        : <i className="review-mark" data-status={status} aria-label={status} />}</button>
                })}</div>
              </details>)}
            {!features.length && <p className="hint">{loaded ? 'No features discovered.' : 'Loading features…'}</p>}
          </div>
        </div>
      </>}
      readiness={<small className="readiness" title={toolIssues.map(t => t.label + ' · ' + t.status).join('\n')}>
        {readiness === 'Ready' && <CircleCheck size={14} />}{project.agent} · {readiness}
      </small>}
      setup={() => setControl('Framework setup')}
      header={<div className="workspace-header" aria-busy={!loaded}>
        <header className="feature-head inline-feature">
          {componentPicker}
          {feature && <span className="project-crumb"><span>{project.name}</span><ChevronRight /></span>}
          <h1 aria-label={title}>{feature ? <button aria-label="Feature settings" title={title + ' · Feature settings'}
            onClick={() => openSettings(scope)}>{title}</button> : title}</h1>
          <div className="feature-meta">
            {statusPicker || (loaded && documentStatus && <span className={statusClass(documentStatus)}>{documentStatus}</span>)}
          </div>
          {branch && <span className="branch" title={branch}><GitBranch size={13} />{branch}</span>}
          {frameworkName && <button className="framework-label" aria-label="Workflow selection" onClick={() => openSettings(scope)}
            title={[workflow?.label, project.agent].filter(Boolean).join(' · ')}>{frameworkName}</button>}
          {themeSwitch}
          <button ref={projectToggle} className="icon-btn project-chat-toggle" aria-label="Project chat"
            title={projectOpen ? 'Hide project chat' : 'Open project chat'} aria-expanded={projectOpen}
            aria-controls="project-chat" onClick={() => projectOpen ? closeProjectChat() : setProjectOpen(true)}>
            <MessageSquare />
          </button>
        </header>
      </div>}
      workflow={<div className="workflow-header">
        <section className="workflow-rail" aria-label="Feature workflow">
          {feature?.guidance && activeFramework ? <StageNavigation key={feature.key + ':' + feature.guidance.workflow} feature={feature} custom={!!workflow?.template}
            suggestedStage={threads.suggestedStage}
            review={openReview}
            updateStage={async (stage, operation) => {
              await api(apiBase + '/workflows', 'POST', { operation, framework: activeFramework.name,
                scope, expected: feature.guidance!.workflow, stage: stage.id, token: stage.keepTasksToken })
              refreshWorkflow(v => v + 1)
            }} prepare={prepareStage} manageSkills={stage => { setRemediation({stage:stage.label,packageId:stage.missingPackage}); setProjectSkills(true); shell.setTool('Settings') }} /> : <div className="rail-empty">{!loaded ? 'Loading workspace…' : frameworkReady === false ? 'Framework setup is incomplete.' :
            canCreateFeature ? 'Select or create a feature to view its workflow.' : 'Complete framework setup to create features.'}
            {loaded && (!canCreateFeature || frameworkReady === false) && setup}</div>}
          <span ref={setRailAction} className="thread-workflow" />
        </section>
        {error && <p role="alert">{error}</p>}
      </div>}
      projectChat={{open: projectOpen, close: closeProjectChat, render: menu => <>
        <header className="pane-heading project-chat-heading">
          {menu || <MessageSquareText />}
          <div><h2>Project chat</h2><small title={project.name}>{project.name}</small></div>
          <button ref={closeButton} className="icon-btn" aria-label="Close project chat" title="Close project chat (Esc)"
            onClick={closeProjectChat}><X /></button>
        </header>
        {loaded && (projectOpen || keepProjectChat) && <AgentChat key={project.agent} project={project} scope="" settingsVersion={settingsVersion}
          frameworks={frameworks} threads={projectThreads} visible={projectOpen} configure={() => openSettings('')}
          files={files} openDocument={path => { closeProjectChat(); openDocument(path) }} feedbackTurn={projectFeedback}
          initialRequest={projectRequest} consumed={() => setProjectRequest(undefined)}
          openFeature={(key, request) => { closeProjectChat(); openFeature(key, request) }} changed={() => refreshWorkflow(v => v + 1)} />}
      </>}}
      workspace={(!loaded || !!feature) && <>
        {loaded && <AgentChat key={scope + ':' + project.agent} project={project} scope={scope} settingsVersion={settingsVersion} frameworks={frameworks}
          threads={threads} railAction={railAction}
          reveal={() => shell.reveal('chat')} configure={() => openSettings(scope)}
          files={files} openDocument={openDocument} feedbackTurn={feedbackTurn}
          reviewAction={reviewFile ? { file: reviewFile, status: reviews[reviewFile] } : undefined}
          openRevision={openReview}
          initialRequest={initialRequest} consumed={() => setInitialRequest(undefined)}
          openFeature={openFeature} changed={() => refreshWorkflow(v => v + 1)} />}
      </>}
      documents={!loaded ? <div aria-busy="true" /> : <>
        <div className="document-head">
          <div className="pane-heading"><h2>{feature ? 'Feature documents' : 'Project documents'}</h2>
            <button className="icon-btn" title="Search documents" aria-label="Search documents" onClick={() => { setQuery(''); setBrowsing(true) }}><Search /></button>
            <button className="icon-btn" title="New document" aria-label="New document" onClick={() => { setTemplate(''); setCreating(true) }}><FilePlus2 /></button>
          </div>
          <nav ref={fileTabs} className="tabs" aria-label="Document files">
            {tabs.map(t => fileButton(t.label, t.paths, t === currentTab, t.paths.join('\n') || t.name,
              () => t.paths.length ? select(t.paths.includes(file) ? file : t.paths[0]) : setArtifact(t.label)))}
            {feature && fileButton('Changes', [], showingChanges, 'Changes', () => setArtifact('Changes'))}
            <button className={repositoryOpen ? 'chosen repository-tab' : 'repository-tab'}
              aria-pressed={repositoryOpen} onClick={() => setRepositoryOpen(true)}><Folder />Repository files</button>
            {documentTabs.map(f => fileButton(leaf(f), [f], f === displayed, f, () => select(f)))}
            {!files.length && !repositoryOpen && <span>Document workspace</span>}
          </nav>
        </div>
        <RepositoryFiles project={project.id} visible={repositoryOpen} target={repositoryTarget} select={setRepositoryTarget} />
        <div className="document-view" hidden={repositoryOpen}>
        {currentTab && currentTab.paths.length > 1 && <select className="artifact-picker" aria-label={currentTab.label + ' file'}
          value={displayed} onChange={e => select(e.target.value)}>{currentTab.paths.map(p => <option key={p}>{p}</option>)}</select>}
        {!displayed && <div className="document-bar">
          {currentTab && feature?.key.startsWith('speckit:') &&
            <div className="path" aria-label="Expected document path"><FileText size={14} /><span>{feature.key.slice('speckit:'.length)}/{currentTab.name}</span></div>}
          {reviewMenu}
        </div>}
        {showingChanges ? <FeatureChanges key={feature.key} project={project.id} feature={feature} initialFile={file} /> :
          currentTab && !displayed ? <div className="empty-doc"><h2>{currentTab.label}</h2>
          <p>{currentTab.name} has not been generated.</p><p>{currentTab.stage?.reason || 'No preparation stage in the assigned workflow.'}</p>
          {currentTab.stage?.prompt && <button onClick={() => prepareStage(currentTab.stage!)}>Prepare {currentTab.label.toLowerCase()}</button>}
        </div> : displayed ? (
          <DocumentPane key={displayed} id={project.id} file={displayed} reviewMenu={reviewMenu}
            threads={displayed === threads.file ? threads : undefined}
            scope={artifact ? scope : reviewScope} reviewTarget={reviewTarget?.file === displayed ? reviewTarget : undefined}
            changed={() => refreshWorkflow(v => v+1)} opened={(chat, targetScope, turn) => {
              localStorage.setItem('chat:' + project.id + ':' + targetScope, chat)
              if (!targetScope) {
                setProjectRequest(undefined)
                setProjectFeedback({ chat, turn })
                setProjectOpen(true)
                setSettingsVersion(v => v + 1)
                return
              }
              setFeedbackTurn({ chat, turn })
              setInitialRequest(undefined); setScope(targetScope); localStorage.setItem(scopeKey, targetScope)
              shell.reveal('chat')
            }} />
        ) : (
          <div className="empty-doc">
            <FileText />
            <h2>No document open</h2>
            <p>Open or create a repository document to view it here.</p>
          </div>
        )}
        </div>
      </>}
      toolContent={shell.tool === 'Skills' ? <SkillsLibrary projects={projects} openSetup={openSetup} /> : shell.tool === 'Settings' ? <>
        <div className="settings-sections"><button aria-pressed={!projectSkills} onClick={() => setProjectSkills(false)}>Configuration</button>
          <button aria-pressed={projectSkills} onClick={() => setProjectSkills(true)}>Project skills</button></div>
        {remediation && <button onClick={() => { setRemediation(undefined); refreshWorkflow(v => v + 1); shell.reveal('chat') }}>Return to {remediation.stage}</button>}
        {projectSkills ? <SkillsLibrary key={project.id + project.agent} projects={projects} project={project} initialId={remediation?.packageId} openSetup={() => setControl('Framework setup')} /> : <div className="page-grid project-settings">
        <div><ProjectIdentity project={project} updated={updated} />
          <section className="page-card"><h2>Agent defaults and permissions</h2>
            <AgentSettings project={project} scope="" done={agentSaved} reviewSkills={() => setProjectSkills(true)} /></section></div>
        <div><section className="page-card"><h2>Framework configuration</h2>
          <p>{project.framework || 'Choose a project framework'} · {frameworkReady ? 'Repository configured' : 'Setup required'}</p>{setup}</section>
          {projectFramework && <WorkflowControls key={projectFramework.name} compact project={project.id} framework={projectFramework} saved={() => refreshWorkflow(v => v + 1)} />}
          <section className="page-card"><h2>Environment and app preferences</h2><p>Execution provider · Local host</p>{preferences}</section></div></div>}</> :
        shell.tool === 'Git' ? <div className="page-card"><GitWorkspace project={project.id} name={project.name} feature={feature}
          editFeature={() => setControl('Feature details')} /></div> :
        <>{frameworks.length ? workflowControls :
          <section className="page-card">Set up a specification framework to manage workflows. {setup}</section>}</>}
    />
    {control && <Dialog title={control} close={() => setControl('')}>
      {control === 'Framework setup' && <FrameworkSetup project={project} preferences={openPreferences} initial={project.framework || frameworks[0]?.name || ''}
        selected={framework => { updated({ ...project, framework }); setSettingsVersion(v => v + 1) }} />}
      {control === 'New feature' && <NewFeature project={project} frameworks={frameworks} opened={chat => {
        localStorage.setItem('chat:' + project.id + ':', chat)
        openFeature(''); setSettingsVersion(v => v + 1); setControl('')
      }} />}
      {control === 'Feature details' && feature && <FeatureDetails project={project} feature={feature} files={files}
        componentNames={componentNames} framework={frameworks.find(f => f.features.includes(feature))!} saved={() => { setSettingsVersion(v => v + 1); setControl('') }} />}
    </Dialog>}
    {settingsScope && settingsScope === feature?.key && activeFramework && <Dialog title="Feature settings" close={() => setSettingsScope(null)}>
      <p><strong>{feature.name}</strong><br />Project framework · {project.framework || 'Unassigned'}
        {activeFramework.name !== project.framework && <><br />Feature framework · {activeFramework.name}</>}</p>
      <p className="inherited-agent"><LockKeyhole size={16} /> {project.agent} · Inherited from project settings</p>
      <p className="hint">Each section saves independently. Closing discards its unsaved edits.</p>
      <AgentSettings project={project} scope={settingsScope} done={agentSaved} />
      <WorkflowControls compact project={project.id} framework={activeFramework} feature={feature} saved={() => refreshWorkflow(v => v + 1)} />
      <details><summary>Feature details</summary><FeatureDetails project={project} feature={feature} files={files} framework={activeFramework}
        componentNames={componentNames} saved={() => refreshWorkflow(v => v + 1)} /></details>
    </Dialog>}

    {browsing && <Dialog title="Repository documents" close={() => setBrowsing(false)}>
      {frameworks.map(framework => <details key={framework.name} className="framework-files">
        <summary>{framework.name} {framework.version}</summary>
        {framework.checks.map(check => <p key={check}>{check}</p>)}
        {framework.templates.map(t => <button key={t.name} title={t.document} onClick={() => openDocument(t.document)}>{t.name}</button>)}
        {framework.projectDocuments.filter(p => !p.startsWith('.specify/templates/')).map(path => <button key={path} onClick={() => openDocument(path)}>{path}</button>)}
        {framework.actions.map(action => <button key={action.invocation} title={action.document} onClick={() => openDocument(action.document)}>{action.invocation}</button>)}
      </details>)}
      <label className="search">
        <Search size={15} />
        <input
          autoFocus
          aria-label="Filter documents"
          placeholder="Filter by name or path"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="file-list">
        {documents.map((f) => (
          <button
            key={f}
            className={'file-row ' + (f === file ? 'current' : '')}
            onClick={() => openDocument(f)}
          >
            <FileText size={17} />
            <span>
              <b>{leaf(f)}</b>
              <small>{parent(f) || 'Project root'}</small>
            </span>
            <ChevronRight size={15} />
          </button>
        ))}
        {loaded && !documents.length && (
          <p className="muted">
            {query
              ? 'No matching documents.'
              : 'Create a Markdown or .sdd file to get started.'}
          </p>
        )}
      </div>

    </Dialog>}
    {creating && (
      <Dialog title="New document" close={() => setCreating(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              const content = template ? (await api<{ content: string }>(apiBase + '/document?path=' + encodeURIComponent(template))).content : ''
              await api(
                apiBase + '/document?path=' + encodeURIComponent(name),
                'PUT',
                { content, revision: null },
              )
              setFiles((f) => [...new Set([...f, name])].sort())
              openDocument(name)
              setCreating(false)
              setName('')
              setCreateError('')
            } catch (e) {
              setCreateError(message(e))
            }
          }}
        >
          <label>
            Repository-relative path
            <input
              autoFocus
              required
              placeholder="spec.md"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {frameworks.some(f => f.templates.length) && <label>Document template<select value={template} onChange={e => setTemplate(e.target.value)}>
            <option value="">Blank document</option>{frameworks.flatMap(f => f.templates.map(t =>
              <option key={f.name + t.document} value={t.document}>{f.name} · {t.name}</option>))}</select></label>}
          <p className="hint">
            Use an existing folder and a Markdown or .sdd filename.
          </p>
          {createError && <p role="alert">{createError}</p>}
          <button className="primary">Create document</button>
        </form>
      </Dialog>
    )}
  </>
}

function App() {
  const [state, setState] = useState<State>()
  const [projectOpen, setProjectOpen] = useState(false)
  const [error, setError] = useState('')
  const [active, setActive] = useState(
    localStorage.getItem('activeProject') || '',
  )
  const [modal, setModal] = useState('')
  const shell = useShellNavigation()
  function choose(id: string) {
    shell.reveal('chat')
    setActive(id)
    localStorage.setItem('activeProject', id)
  }
  useEffect(() => {
    api<State>('/api/state')
      .then((s) => {
        setState(s)
        if (s.projects.length && !s.projects.some((p) => p.id === active))
          choose(s.projects[0].id)
      })
      .catch((e) => setError(message(e)))
  }, [])
  useLayoutEffect(() => {
    const theme = state?.settings.theme
    if (theme) localStorage.setItem('workspaceTheme', theme)
    document.documentElement.dataset.theme = theme ?? (localStorage.getItem('workspaceTheme') === 'light' ? 'light' : 'dark')
  }, [state?.settings.theme])
  if (!state)
    return <main className="inset">{error || 'Opening workspace…'}</main>
  const project = state.projects.find((p) => p.id === active)
  const register = () => setModal('register')
  const navigation = <ProjectSwitcher projects={state.projects} active={active} choose={choose} register={register} />
  const saveSettings = (settings: Settings) => setState(s => s && { ...s, settings })
  const preferences = <Preferences state={state} project={project} done={saveSettings} />
  function registered(p: Project, framework: string) {
    setState(
      (s) =>
        s && {
          ...s,
          projects: s.projects.some((x) => x.id === p.id)
            ? s.projects
            : [...s.projects, p],
        },
    )
    choose(p.id)
    setModal(framework ? 'setup:' + framework : '')
  }
  return (
    <>
      {project ? (
        <ProjectWorkspace
          key={active}
          projectOpen={projectOpen} setProjectOpen={setProjectOpen}
          project={project} projects={state.projects} openSetup={id => { choose(id); setModal('setup:' + (state.projects.find(p => p.id === id)?.framework || '')) }}
          updated={p => setState(s => s && { ...s, projects: s.projects.map(existing => existing.id === p.id ? p : existing) })}
          navigation={navigation} shell={shell} preferences={preferences}
          themeSwitch={<ThemeSwitch settings={state.settings} saved={saveSettings} />}
        />
      ) : (
        <Layout shell={shell} navigation={navigation}
          toolContent={shell.tool === 'Skills' ? <SkillsLibrary projects={state.projects} /> : shell.tool === 'Settings' ? <div className="page-card">{preferences}</div> :
            <p>Register a project to use {shell.tool === 'Git' ? 'Git' : 'workflows'}. <button onClick={register}>Register project</button></p>}
          workspace={
            <div className="onboarding">
              <span className="large-icon">
                <FolderOpen />
              </span>
              <h2>Set up a project</h2>
              <p>
                Bring your repository’s specifications into the workspace.
              </p>
              <Register
                settings={state.settings}
                done={registered}
              />
            </div>
          }
        />
      )}
      {modal === 'register' && (
        <Dialog title="Register project" close={() => setModal('')}>
          <Register settings={state.settings} done={registered} />
        </Dialog>
      )}
      {project && modal.startsWith('setup:') && <Dialog title="Framework setup" close={() => setModal('')}><FrameworkSetup project={project} initial={modal.slice(6)}
        preferences={() => { setModal(''); shell.setTool('Settings') }}
        selected={framework => setState(s => s && { ...s, projects: s.projects.map(p => p.id === project.id ? { ...p, framework } : p) })} /></Dialog>}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
