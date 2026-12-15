import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Settings2,
  Check,
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  HardDrive,
  LockKeyhole,
  Plus,
  Search,
  SlidersHorizontal,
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
import { isRepositoryHref } from '../shared/repository-link'
import { DocumentPane, hasDocumentDraft } from './DocumentPane'
import { SystemHealth } from './SystemHealth'
import { GitWorkspace } from './GitWorkspace'
import { FeatureChanges } from './GitChanges'
import { Register } from './Register'
import { AgentChat, type PreparedRequest } from './AgentChat'
import { AgentSettings } from './AgentSettings'
import { StageNavigation, WorkflowControls } from './WorkflowControls'
import type { Feature, GuidedStage, NativeFramework, Workspace } from '../shared/workspace'
import { artifactTabs } from '../shared/specification'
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

function featureLabel(feature: Feature) {
  const folder = feature.key.slice(feature.key.indexOf(':') + 1)
  if (feature.name !== folder) return feature.name
  const label = leaf(folder).replace(/^\d+-/, '').replaceAll('-', ' ')
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function ProjectWorkspace({
  project, projects, openSetup,
  updated,
  navigation,
  shell,
  preferences,
}: {
  project: Project
  projects: Project[]
  openSetup(project:string):void
  updated: (project: Project) => void
  navigation: React.ReactNode
  shell: ReturnType<typeof useShellNavigation>
  preferences: React.ReactNode
}) {
  const [file, setFile] = useState(() => localStorage.getItem('file:' + project.id) || '')
  const [artifact, setArtifact] = useState('')
  function select(path: string) {
    setArtifact('')
    setFile(path)
    localStorage.setItem('file:' + project.id, path)
  }
  const [files, setFiles] = useState<string[]>([])
  const [frameworks, setFrameworks] = useState<NativeFramework[]>([])
  const [reviews, setReviews] = useState<Record<string,string>>({})
  const [reviewTarget, setReviewTarget] = useState<{ file: string }>()
  const [frameworkReady, setFrameworkReady] = useState<boolean | null>(null)
  const [control, setControl] = useState('')
  const scopeKey = 'scope:' + project.id
  const [scope, setScope] = useState(localStorage.getItem(scopeKey) ?? '')
  const initialized = useRef(false)
  const [initialRequest, setInitialRequest] = useState<PreparedRequest>()
  const [feedbackTurn, setFeedbackTurn] = useState<{ chat: string; turn: string }>()
  const [settingsScope, setSettingsScope] = useState<string | null>(null)
  const [projectSkills, setProjectSkills] = useState(false)
  const [remediation,setRemediation] = useState<{stage:string;packageId?:string}>()
  function openSettings(key: string) {
    if (!key) { shell.navigate('Settings'); return }
    setSettingsScope(key)
  }
  const [settingsVersion, setSettingsVersion] = useState(0)
  const [chatNavigation, setChatNavigation] = useState<HTMLDivElement | null>(null)
  const [environment, setEnvironment] = useState<EnvironmentReport>()
  const [environmentError, setEnvironmentError] = useState(false)
  const checkingSetup = control === 'Framework setup'
  const checkingPreferences = shell.page === 'Settings'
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
  const [linkError, setLinkError] = useState('')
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
            const initial = savedScope === null
              ? features.find(f => f.documents.includes(selected.current)) ?? features[0]
              : features.find(f => f.key === savedScope)
            setScope(initial?.key ?? '')
            localStorage.setItem(scopeKey, initial?.key ?? '')
            if (!selected.current || (savedScope && !initial) || (savedScope === null && initial && !initial.documents.includes(selected.current))) {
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
          if (alive) setReviews(workspace.reviews ?? {})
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
  const feature = frameworks.flatMap(framework => framework.features).find(f => f.key === scope)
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
  function reviewStatus(item: Feature) {
    const reviewed = [...item.documents, ...(item.linked || [])].map(path => reviews[path]).filter(Boolean)
    return (item.review !== 'Draft' && item.review) || reviewed.find(status => status !== 'Approved') || reviewed[0] || 'Draft'
  }
  function openFeature(key: string, request?: PreparedRequest) {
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
  const workflowControls = (activeFramework ? [activeFramework] : frameworks).map(f =>
    <WorkflowControls key={f.name + ':' + scope} project={project.id} framework={f} feature={feature}
      saved={assigned => { refreshWorkflow(v => v + 1); if (assigned) shell.navigate('Workspace') }} />)
  const setup = <button onClick={() => setControl('Framework setup')}>{frameworkReady === false ? 'Resume setup' : 'Framework setup'}</button>
  const workflow = activeFramework?.workflows?.find(w => w.id === feature?.guidance?.workflow)
  const projectFramework = frameworks.find(f => f.name === project.framework)
  const openPreferences = () => { setControl(''); shell.navigate('Settings') }
  function agentSaved(p: Project) { updated(p); setSettingsVersion(v => v + 1) }
  const status = feature ? reviewStatus(feature) : file && reviews[file]
  const reviewFile = feature && [...feature.documents, ...(feature.linked ?? [])].find(p =>
    reviews[p] && reviews[p] !== 'Approved' && reviews[p] !== 'Draft')
  return <>
    <Layout shell={shell} onPaneClick={event => {
      if (event.defaultPrevented || event.button > 1 || !(event.target instanceof Element)) return
      const anchor = event.target.closest<HTMLAnchorElement>('.markdown a[href]')
      if (!anchor) return
      const href = anchor.getAttribute('href')!
      if (!isRepositoryHref(href)) return
      event.preventDefault()
      setLinkError('')
      const source = anchor.closest('.documents-panel') ? displayed : undefined
      void api(apiBase + '/open-file', 'POST', { href, source }).catch(e => setLinkError(message(e)))
    }}
      navigation={<>
        {navigation}
        <div className="nav-group">
          <div className="group-label">Features</div>
          <button className={'nav-row ' + (!scope ? 'active' : '')} data-scope="" aria-current={!scope || undefined}
            onClick={() => openFeature('')}><Folder />Project chat</button>
          {frameworks.flatMap(f => f.features.map(item => {
            const folder = leaf(item.key.slice(item.key.indexOf(':') + 1))
            const number = f.name !== 'SpecDD' && /^(\d+)-/.exec(folder)?.[1]
            const status = reviewStatus(item)
            return <button key={item.key} data-scope={item.key} title={item.name + ' · ' + status}
              aria-current={scope === item.key || undefined} className={'nav-row ' + (scope === item.key ? 'active' : '')}
              onClick={() => openFeature(item.key)}>{number ? <code>{number}</code> : <Folder />}<span>{featureLabel(item)}</span>
              <i className="review-mark" data-status={status} aria-label={status} /></button>
          }))}
          {!frameworks.some(f => f.features.length) && <p className="hint">{loaded ? 'No features discovered.' : 'Loading features…'}</p>}
          {canCreateFeature && <button className="nav-row" onClick={() => setControl('New feature')}><Plus />New feature</button>}
          {feature && <button className="nav-row" onClick={() => setControl('Feature details')}><Folder />Feature details</button>}
        </div>
        <div ref={setChatNavigation} />
        {Object.entries(reviews).some(([path]) => !feature || feature.documents.includes(path) || feature.linked?.includes(path)) &&
          <div className="nav-group"><div className="group-label">Document reviews</div>
            {Object.entries(reviews).filter(([path]) => !feature || feature.documents.includes(path) || feature.linked?.includes(path)).map(([path, status]) =>
              <button className="nav-row" key={path} title={path} onClick={() => { setReviewTarget({ file: path }); openDocument(path) }}>
                <FileText /><span>{leaf(path)}</span><small>{status}</small>
              </button>)}</div>}
        <div className="sidebar-foot">
          <small className="readiness" title={toolIssues.map(t => t.label + ' · ' + t.status).join('\n')}>{project.agent} · {readiness}</small>
          <button className="nav-row" onClick={() => setControl('Framework setup')}><HardDrive />Framework &amp; dependencies</button>
          <button className="nav-row" onClick={() => openSettings('')}><Settings2 />Project settings</button>
        </div>
      </>}
      header={<div className="workspace-header">
        <header className="feature-head">
          <div className="breadcrumb"><span>{project.name}</span><ChevronRight size={12} />{feature ? 'Features' : 'Workspace'}</div>
          <div className="feature-title"><h1 title={feature?.name ?? project.name}>{feature ? featureLabel(feature) : project.name}</h1>
            {feature && <button onClick={() => openSettings(scope)}><Settings2 />Feature settings</button>}</div>
          <div className="feature-meta">
            {status && <span className={'chip ' + (status === 'Approved' ? 'success' : status === 'Draft' ? '' : 'pending')}>{status}</span>}
            {branch && <span className="branch" title={branch}><GitBranch size={13} />{branch}</span>}
            <span>{project.agent}</span>
            {(activeFramework || project.framework) && <span>{activeFramework?.name || project.framework}</span>}
          </div>
        </header>
        <section className="workflow-rail" aria-label="Feature workflow">
          <div className="rail-heading"><strong className="group-label">Feature workflow</strong>
            {!!frameworks.length && <button className="chip" title={workflow?.label} aria-label="Workflow selection" onClick={() => openSettings(scope)}>{workflow?.label || 'Workflow selection'}</button>}
            {feature?.guidance && <><span className="guided-indicator">Guided progression</span>
              <button className="icon-btn" title="Edit workflows" aria-label="Edit workflows" onClick={() => shell.navigate('Workflows')}><SlidersHorizontal /></button></>}</div>
          {feature?.guidance && activeFramework ? <StageNavigation key={feature.key + ':' + feature.guidance.workflow} feature={feature}
            review={path => { setReviewTarget({ file: path }); openDocument(path) }}
            updateStage={async (stage, operation) => {
              await api(apiBase + '/workflows', 'POST', { operation, framework: activeFramework.name,
                scope, expected: feature.guidance!.workflow, stage: stage.id, token: stage.keepTasksToken })
              refreshWorkflow(v => v + 1)
            }} prepare={prepareStage} manageSkills={stage => { setRemediation({stage:stage.label,packageId:stage.missingPackage}); setProjectSkills(true); shell.navigate('Settings') }} /> : <div className="rail-empty">{!loaded ? 'Loading workspace…' : frameworkReady === false ? 'Framework setup is incomplete.' :
            canCreateFeature ? 'Select or create a feature to view its workflow.' : 'Complete framework setup to create features.'}
            {loaded && (!canCreateFeature || frameworkReady === false) && setup}</div>}
        </section>
        {error && <p role="alert">{error}</p>}
        {linkError && <p role="alert">{linkError}</p>}
      </div>}
      workspace={<>
        {loaded && <AgentChat key={scope + ':' + project.agent} project={project} scope={scope} settingsVersion={settingsVersion} frameworks={frameworks}
          navigation={chatNavigation} reveal={() => shell.reveal('chat')} configure={() => openSettings(scope)}
          files={files} openDocument={openDocument} feedbackTurn={feedbackTurn}
          reviewAction={reviewFile ? { file: reviewFile, status: reviews[reviewFile] } : undefined}
          openRevision={path => { setReviewTarget({ file: path }); openDocument(path) }}
          initialRequest={initialRequest} consumed={() => setInitialRequest(undefined)}
          openFeature={openFeature} changed={() => refreshWorkflow(v => v + 1)} />}
      </>}
      documents={<>
        <div className="pane-heading"><FileText /><h2>{feature ? 'Feature documents' : 'Project documents'}</h2>
          <button className="icon-btn" title="Search documents" aria-label="Search documents" onClick={() => { setQuery(''); setBrowsing(true) }}><Search /></button>
          <button className="icon-btn" title="New document" aria-label="New document" onClick={() => { setTemplate(''); setCreating(true) }}><FilePlus2 /></button>
        </div>
        <div className="tabs">
          {tabs.map(t => <button key={t.label} aria-pressed={t === currentTab} className={t === currentTab ? 'chosen' : ''}
            title={t.paths.join('\n') || t.name} onClick={() => t.paths.length ? select(t.paths.includes(file) ? file : t.paths[0]) : setArtifact(t.label)}>
            {t.label}</button>)}
          {feature && <button aria-pressed={showingChanges} className={showingChanges ? 'chosen' : ''}
            onClick={() => setArtifact('Changes')}>Changes</button>}
          {documentTabs
            .map((f) => (
              <button
                key={f}
                className={f === displayed ? 'chosen' : ''}
                onClick={() => select(f)}
              >
                {leaf(f)}
              </button>
            ))}
          {!files.length && <span>Document workspace</span>}
        </div>
        {currentTab && currentTab.paths.length > 1 && <select className="artifact-picker" aria-label={currentTab.label + ' file'}
          value={displayed} onChange={e => select(e.target.value)}>{currentTab.paths.map(p => <option key={p}>{p}</option>)}</select>}
        {showingChanges ? shell.page === 'Workspace' && <FeatureChanges key={feature.key} project={project.id} feature={feature} initialFile={file} /> :
          currentTab && !displayed ? <>{feature?.key.startsWith('speckit:') && <div className="path" aria-label="Expected document path">
          <FileText size={14} /><span>{feature.key.slice('speckit:'.length)}/{currentTab.name}</span></div>}
          <div className="empty-doc"><h2>{currentTab.label}</h2>
          <p>{currentTab.name} has not been generated.</p><p>{currentTab.stage?.reason || 'No preparation stage in the assigned workflow.'}</p>
          {currentTab.stage?.prompt && <button onClick={() => prepareStage(currentTab.stage!)}>Prepare {currentTab.label.toLowerCase()}</button>}
        </div></> : displayed ? (
          <DocumentPane key={displayed} id={project.id} file={displayed}
            scope={artifact ? scope : reviewScope} reviewTarget={reviewTarget?.file === displayed ? reviewTarget : undefined}
            changed={() => refreshWorkflow(v => v+1)} opened={(chat, targetScope, turn) => {
              localStorage.setItem('chat:' + project.id + ':' + targetScope, chat)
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
      </>}
      secondary={shell.page === 'Skills' ? <SkillsLibrary projects={projects} openSetup={openSetup} /> : shell.page === 'Settings' ? <>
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
        shell.page === 'Git' ? <div className="page-card"><GitWorkspace project={project.id} name={project.name} feature={feature}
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
        framework={frameworks.find(f => f.features.includes(feature))!} saved={() => { setSettingsVersion(v => v + 1); setControl('') }} />}
    </Dialog>}
    {settingsScope && settingsScope === feature?.key && activeFramework && <Dialog title="Feature settings" close={() => setSettingsScope(null)}>
      <p><strong>{feature.name}</strong><br />Project framework · {project.framework || 'Unassigned'}
        {activeFramework.name !== project.framework && <><br />Feature framework · {activeFramework.name}</>}</p>
      <p className="inherited-agent"><LockKeyhole size={16} /> {project.agent} · Inherited from project settings</p>
      <p className="hint">Each section saves independently. Closing discards its unsaved edits.</p>
      <AgentSettings project={project} scope={settingsScope} done={agentSaved} />
      <WorkflowControls compact project={project.id} framework={activeFramework} feature={feature} saved={() => refreshWorkflow(v => v + 1)} />
      <details><summary>Feature details</summary><FeatureDetails project={project} feature={feature} files={files} framework={activeFramework}
        saved={() => refreshWorkflow(v => v + 1)} /></details>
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

function ProjectList({
  projects,
  active,
  choose,
  register,
}: {
  projects: Project[]
  active: string
  choose: (id: string) => void
  register: () => void
}) {
  return (
    <div className="nav-group">
      <div className="group-label">
        Projects
        <button
          aria-label="Register another project"
          className="icon-btn"
          onClick={register}
        >
          <Plus size={15} />
        </button>
      </div>
      {projects.map((p) => (
        <button
          key={p.id}
          onClick={() => choose(p.id)}
          aria-current={active === p.id ? 'true' : undefined}
          aria-label={p.name}
          className={'nav-row ' + (active === p.id ? 'active' : '')}
        >
          <FolderOpen size={15} />
          <span>{p.name}{active === p.id && <small>{p.framework || 'No configured framework'}</small>}</span>
        </button>
      ))}
      {!projects.length && (
        <button className="nav-row" onClick={register}>
          <Plus size={15} />
          Register project
        </button>
      )}
    </div>
  )
}

function App() {
  const [state, setState] = useState<State>()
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
  useEffect(() => {
    document.documentElement.dataset.theme = state?.settings.theme || 'dark'
  }, [state?.settings.theme])
  if (!state)
    return <main className="inset">{error || 'Opening workspace…'}</main>
  const project = state.projects.find((p) => p.id === active)
  const register = () => setModal('register')
  const navigation = <ProjectList projects={state.projects} active={active} choose={choose} register={register} />
  const preferences = <Preferences state={state} project={project} done={settings => setState(s => s && { ...s, settings })} />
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
          project={project} projects={state.projects} openSetup={id => { choose(id); setModal('setup:' + (state.projects.find(p => p.id === id)?.framework || '')) }}
          updated={p => setState(s => s && { ...s, projects: s.projects.map(existing => existing.id === p.id ? p : existing) })}
          navigation={navigation} shell={shell} preferences={preferences}
        />
      ) : (
        <Layout shell={shell} navigation={navigation}
          secondary={shell.page === 'Skills' ? <SkillsLibrary projects={state.projects} /> : shell.page === 'Settings' ? <div className="page-card">{preferences}</div> :
            <p>Register a project to use {shell.page === 'Git' ? 'Git' : 'workflows'}. <button onClick={register}>Register project</button></p>}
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
        preferences={() => { setModal(''); shell.navigate('Settings') }}
        selected={framework => setState(s => s && { ...s, projects: s.projects.map(p => p.id === project.id ? { ...p, framework } : p) })} /></Dialog>}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
