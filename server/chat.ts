import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { mentionsSkill, usesSlashSkills, type SkillBinding } from '../shared/skills.ts'
import { effectiveInventory, stageInventory } from './skill-inventory.ts'
import type { Decision, TurnEvent } from '../shared/workspace.ts'
import type { RunHost } from './agent-wire.ts'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { localExecution, type ExecutionProvider } from './execution.ts'
import { changedFilePath, RequestError } from './repository.ts'
import { WorkspaceStore } from './store.ts'
import { agentAdapter } from './agents.ts'
import { readChatImages, type ChatImage } from './chat-images.ts'
import { prepareTurn, projectWorkspace, type ActionRequest } from './feature-workspace.ts'
import { finishedInputs } from './workflows.ts'
import { currentReview, reviewDetails, submitComments } from './document-review.ts'

export async function checkScope(store: WorkspaceStore, project: string, scope: unknown) {
  if (scope === '') return
  if (typeof scope !== 'string') throw new RequestError(400, 'Choose a project or feature.')
  const { frameworks } = await projectWorkspace(store, project)
  for (const framework of frameworks) {
    const feature = framework.features.find(f => f.key === scope)
    if (feature) return feature
  }
  throw new RequestError(409, 'This feature is no longer present in the repository.')
}

type Pending = { nativeId: string; decision: Decision; resolve(value: string): void; reject(reason: Error): void }
type ActiveRun = {
  id: string; cancel(): void; pending: Map<string, Pending>; currentStep?: string
  readonly followUpUnavailable?: string
  followUp(prompt: string, images: ChatImage[]): Promise<void>
}

function validateMessage(prompt: unknown, images: ChatImage[]): asserts prompt is string {
  if (typeof prompt !== 'string' || (!prompt.trim() && !images.length) || prompt.length > 32000)
    throw new RequestError(400, 'Enter a message of up to 32,000 characters or paste an image.')
}

export class ChatService {
  store: WorkspaceStore
  provider: ExecutionProvider
  active = new Map<string, ActiveRun>()
  constructor(store: WorkspaceStore, provider = localExecution) {
    this.store = store
    this.provider = provider
  }

  async submitReview(project: string, document: string, data: Record<string, unknown>) {
    const { frameworks } = await projectWorkspace(this.store, project)
    const owners = frameworks.flatMap(f => f.features).filter(f => f.documents.includes(document) || f.linked?.includes(document))
    if (data.scope && !owners.some(f => f.key === data.scope))
      throw new RequestError(409, 'The document no longer belongs to the selected feature. Refresh the workspace.')
    const feature = owners.find(f => f.key === data.scope) ?? (owners.length === 1 ? owners[0] : undefined)
    if (owners.length && !feature) throw new RequestError(409, 'Select the feature for this shared document.')
    const scope = feature?.key ?? ''
    const agent = String(this.store.project(project).agent)
    const chats = this.store.chats(project, scope, agent).filter(c => c.agent === agent && !c.archived)
    const chat = chats.find(c => c.id === data.chat && !c.taskId) ?? chats.find(c => !c.taskId)
    if (!chat) throw new RequestError(409, 'Create an active conversation for this review.')
    const chatId = String(chat.id)
    const key: [string,string] = [project, document]
    const stage = String(chat.stage || feature?.stage || 'Document review')
    const turn = await this.start(project, chatId, 'Review document feedback.', undefined, { feedback: () => {
      const disk = currentReview(this.store, key, data)
      const comments = reviewDetails(this.store, key).comments.filter(c => c.status !== 'Resolved')
      if (!comments.length) throw new RequestError(409, 'Add an outstanding comment before submitting feedback.')
      const request = { project: { id: project, name: this.store.project(project).name },
        feature: feature ? { key: scope, name: feature.name } : null, stage, path: document, revision: disk.revision,
        comments: comments.map(c => ({ id: c.id, kind: c.kind, comment: c.body,
          requestedModification: c.kind === 'Change request' ? c.body : undefined,
          revision: c.revision, originalLine: c.line, start: c.start, excerpt: c.excerpt, before: c.before, after: c.after,
          currentPosition: c.position, status: c.status })) }
      return { prompt: 'Address the following review feedback on the specified document. Answer questions in chat. ' +
        'Apply requested edits within the configured permissions. Verify outdated passages before editing.\n\n' + JSON.stringify(request, null, 2),
        stage, submitted: (id: string) => submitComments(this.store, key, comments.map(c => c.id), id, disk.revision) }
    } })
    return { chat: chatId, scope, turn: turn.id }
  }

  async start(project: string, chatId: string, prompt: unknown = '', action?: ActionRequest,
    options: { images?: unknown; skills?: SkillBinding[]; feedback?: () => { prompt: string; stage: string; submitted(id: string): void } } = {}) {
    const images = readChatImages(options.images)
    validateMessage(prompt, images)
    const projectRow = this.store.project(project)
    const cwd = String(projectRow.root)
    const agent = String(projectRow.agent)
    const adapter = agentAdapter(agent)
    const initial = this.store.chat(project, chatId)
    if (options.skills !== undefined && (!Array.isArray(options.skills) || options.skills.length > 16 || options.skills.some(s =>
      !s || typeof s.name !== 'string' || typeof s.destination !== 'string' || typeof s.fingerprint !== 'string')))
      throw new RequestError(400,'Invalid skill selection.')
    const draft = prompt
    const selected = (options.skills ?? []).filter(s => mentionsSkill(draft,s.name,agent))
    if (new Set(selected.map(s => s.name)).size !== selected.length) throw new RequestError(409,'Choose one copy for each mention.')
    if (selected.length) await effectiveInventory(this.store,project,String(initial.scope))
    const prepared = await prepareTurn(this.store, project, String(initial.scope), prompt, action, !!selected.length && !action,
      initial.task_id ? String(initial.task_id) : undefined)
    for (const binding of prepared.skillBindings ?? []) {
      if (binding.required && !selected.some(s => s.destination === binding.destination && s.fingerprint === binding.fingerprint))
        throw new RequestError(409,'Prepare the stage again with required skill ' + binding.name + '.')
    }
    if (prepared.manual && images.length) throw new RequestError(400, 'Remove the images before confirming a manual review.')
    const context = prepared.context
    const { chat, settings, writable, id, turnPrompt, stage, nativeSkills } = this.store.transaction(() => {
      const current = this.store.project(project)
      const chat = this.store.chat(project, chatId)
      if (current.agent !== agent || chat.agent !== agent || chat.archived)
        throw new RequestError(409, 'Choose an active conversation for the current project agent.')
      const settings = this.store.selections(project, String(chat.scope)).effective
      if (prepared.stage && !prepared.readOnly && !current.writable) throw new RequestError(409, 'Workspace edits were disabled.')
      const copies = selected.length ? stageInventory(this.store,project,String(chat.scope)).copies : []
      if (agent === 'Claude Code' && selected.length && (prepared.readOnly || selected.length > 1 || images.length))
        throw new RequestError(409,'Use a single text-only Claude slash invocation with workspace edits enabled.')
      if (agent === 'Devin CLI' && selected.length && (selected.length > 1 || images.length))
        throw new RequestError(409,'Use a single text-only Devin slash invocation.')
      const nativeSkills = selected.map(s => {
        const copy = copies.find(c => c.callable && !c.hidden && c.destination === s.destination && c.name === s.name && c.fingerprint === s.fingerprint)
        if (!copy) throw new RequestError(409,'Skill availability or feature settings changed. Refresh the picker.')
        return { name:s.name,path:path.join(s.destination,'SKILL.md'),description:agent === 'Claude Code' ? copy.description + ' (' + copy.scope + ')' : copy.description }
      })
      const writable = !!current.writable && !prepared.readOnly
      const mode = prepared.manual ? 'Manual review' : writable ? 'Workspace edits enabled' : 'Read-only tools'
      const bundle = options.feedback?.()
      const turnPrompt = bundle?.prompt ?? prompt
      const stage = bundle?.stage || prepared.stage || String(chat.stage)
      const id = this.store.beginTurn(project, chatId, turnPrompt, settings, stage, mode, images)
      bundle?.submitted(id)
      if (prepared.workflow && prepared.framework) {
        const binding = this.store.db.prepare('SELECT workflow FROM workflow_selections WHERE project=? AND scope=? AND framework=?').get(project, prepared.bindingScope ?? chat.scope, prepared.framework)
        if (binding?.workflow !== prepared.workflow) throw new RequestError(409, 'Workflow changed. Prepare the request again.')
        this.store.db.prepare('UPDATE turns SET workflow=?,stage_inputs=? WHERE id=?').run(prepared.workflow, prepared.inputs || '', id)
        const custom = this.store.db.prepare('SELECT 1 FROM workflow_versions WHERE project=? AND workflow=?').get(project, prepared.workflow)
        if (custom) this.store.db.prepare('UPDATE custom_stage_progress SET skipped=0 WHERE project=? AND scope=? AND workflow=? AND stage=?').run(project, chat.scope, prepared.workflow, prepared.stage)
        else this.store.db.prepare('UPDATE stage_progress SET skipped=0 WHERE project=? AND scope=? AND framework=? AND stage=?').run(project, chat.scope, prepared.framework, prepared.stage)
      }
      if (prepared.stage && chat.scope) this.store.db.prepare(
        "UPDATE native_features SET details=json_set(details,'$.stage',?) WHERE project=? AND scope=?"
      ).run(prepared.stage, project, chat.scope)
      const c = prepared.creation
      if (c) this.store.db.prepare('INSERT INTO feature_creations(turn,project,framework,name,description,target,baseline) VALUES(?,?,?,?,?,?,?)')
        .run(id, project, c.framework, c.name, c.description, c.target, JSON.stringify(c.baseline))
      if (prepared.manual) this.store.updateTurn(id, 'complete', '', 'Manual checkpoint confirmed.')
      return { chat, settings, writable, id, turnPrompt, stage, nativeSkills }
    })
    if (prepared.manual) return { id }
    const stageContext = stage && 'Workflow stage: ' + stage
    const parts = usesSlashSkills(agent) && nativeSkills.length ? [turnPrompt.trimStart(),context,stageContext] : [context,stageContext,turnPrompt.trim() && turnPrompt]
    let child: ChildProcessWithoutNullStreams
    let reply = ''
    let detail = ''
    let done = false
    let cancelled = false
    let imageStart = images.length
    let sending: ((ok: boolean) => void) | undefined
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    let killTimer: ReturnType<typeof setTimeout> | undefined
    const events: TurnEvent[] = []
    // Native IDs correlate updates within this turn only. Never persist them.
    const activityIndexes = new Map<string, number>()
    const pending = new Map<string, Pending>()
    const persist = () => {
      flushTimer = undefined
      this.store.updateTurn(id, 'running', reply, '')
      this.store.turnMetadata(id, settings, events)
    }
    const changed = () => { flushTimer ??= setTimeout(persist, 120) }
    const finish = (error = '') => {
      if (done) return
      done = true
      sending?.(false)
      detail = error
      for (const p of pending.values()) p.reject(new Error('Run ended.'))
      pending.clear()
      child.stdin.end()
      killTimer = setTimeout(() => child.kill('SIGKILL'), 1500)
    }
    const host: RunHost = {
      send(value, written) {
        if (done || !child.stdin.writable) return written?.(false)
        child.stdin.write(JSON.stringify(value) + '\n', written && (error => written(!error)))
      },
      session: session => {
        if (typeof session !== 'string' || !session || session.length > 256) throw new Error('Invalid session')
        this.store.saveSession(chatId, session)
      },
      settings(model, effort) {
        if (typeof model === 'string') settings.model = model
        if (typeof effort === 'string') settings.effort = effort
        changed()
      },
      text(text) { if (typeof text === 'string') { reply += text; changed() } },
      currentStep: step => {
        const run = this.active.get(chatId)
        if (run?.id === id) run.currentStep = typeof step === 'string' ? step.trim().slice(0, 256) : undefined
      },
      event(value, nativeId) {
        const index = nativeId ? activityIndexes.get(nativeId) : undefined
        if (index !== undefined) events[index] = value
        else {
          if (events.length >= 512) return
          if (nativeId) activityIndexes.set(nativeId, events.length)
          events.push(typeof value === 'string' ? value.slice(0, 1024) : value)
        }
        changed()
      },
      fileChange(reported, operation) {
        if (events.length >= 512) return
        const path = changedFilePath(cwd, reported, operation === 'deleted')
        if (!path) return host.event('File ' + operation + ' · Document unavailable')
        if (events.some(e => typeof e !== 'string' && 'operation' in e && e.path === path && e.operation === operation)) return
        events.push({ path, operation })
        changed()
      },
      ask(nativeId, label, description, options, freeText = false) {
        return new Promise((resolve, reject) => {
          if (done) return reject(new Error('Run ended.'))
          const key = randomUUID()
          const decision = { id: key, label, description, options, freeText }
          pending.set(key, { nativeId, decision, resolve, reject })
        })
      },
      withdraw(nativeId) {
        for (const [key, p] of pending) if (p.nativeId === nativeId) {
          pending.delete(key)
          p.reject(new Error('Native request withdrawn.'))
        }
      },
      finish,
    }
    const driver = adapter.driver({ ...settings, cwd, session: String(chat.session ?? ''), prompt: parts.filter(Boolean).join('\n\n'), writable, images,
      skills:nativeSkills }, host)
    try { child = this.provider.startAgent(adapter.tool, driver.args, cwd, this.store.toolPaths(), String(chat.scope).startsWith('speckit:') ? String(chat.scope).slice(8) : undefined) }
    catch (error) {
      this.store.updateTurn(id, 'failed', '', 'Could not start the project agent.')
      throw error
    }
    if (child.pid) this.store.db.prepare('UPDATE turns SET worker_pid=? WHERE id=?').run(child.pid,id)
    this.active.set(chatId, {
      id, pending,
      get followUpUnavailable() {
        if (done || !child.stdin.writable) return 'This turn is ending. Send your draft after it finishes.'
        if (sending) return 'A message is already being sent.'
        return driver.followUpUnavailable
      },
      followUp: (prompt, attachments) => new Promise<void>((resolve, reject) => {
        const message = { prompt, sentAt: new Date().toISOString(), replyOffset: reply.length,
          imageStart, imageCount: attachments.length }
        const sent = (ok: boolean) => {
          if (sending !== sent) return
          sending = undefined
          clearTimeout(timeout)
          if (!ok) return reject(new RequestError(409, 'Could not confirm delivery to this turn. Check the conversation before retrying.'))
          try {
            this.store.appendFollowUp(id, message, attachments, reply)
            imageStart += attachments.length
            resolve()
          } catch { reject(new RequestError(500, 'The message was sent but could not be saved.')) }
        }
        const timeout = setTimeout(() => sent(false), 15000)
        sending = sent
        try { driver.followUp({ prompt, images: attachments }, sent) }
        catch { sent(false) }
      }),
      cancel() {
        if (done) return
        cancelled = true
        driver.cancel?.()
        finish('Cancelled by user.')
      },
    })
    let buffer = ''
    let bytes = 0
    const record = (line: string) => {
      if (done || !line.trim()) return
      try { driver.receive(JSON.parse(line)) } catch { finish('Agent returned an invalid protocol message.') }
    }
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      if (done) return
      bytes += Buffer.byteLength(chunk)
      if (bytes > 32 * 1024 * 1024) return finish('Agent exceeded the output limit.')
      const lines = (buffer + chunk).split('\n')
      buffer = lines.pop()!
      lines.forEach(record)
    })
    // Do not log raw protocol frames, native diagnostics, permission arguments or answers.
    child.stderr.resume()
    child.stdin.on('error', () => {})
    child.on('error', () => finish('Could not launch the configured agent executable.'))
    child.on('close', () => {
      if (buffer) record(buffer)
      const success = done && !detail
      finish('Agent exited before completing the turn. Check System health and native sign-in.')
      clearTimeout(killTimer)
      clearTimeout(flushTimer)
      this.active.delete(chatId)
      this.store.turnMetadata(id, settings, events)
      if (success && prepared.inputFiles && prepared.refreshInputs) {
        this.store.db.prepare('UPDATE turns SET stage_inputs=? WHERE id=?').run(finishedInputs(cwd, prepared.inputFiles), id)
      }
      this.store.updateTurn(id, cancelled ? 'cancelled' : success ? 'complete' : 'failed', reply, detail)
      if (prepared.stage) void projectWorkspace(this.store, project).catch(() => { /* Reconciled again on the next workspace read. */ })
    })
    driver.start()
    return { id }
  }

  history(chat: string) {
    const run = this.active.get(chat)
    return this.store.history(chat).map(turn => {
      if (!run || turn.id !== run.id) return { ...turn, requests: [],
        followUpUnavailable: turn.status === 'running' ? 'This turn is running on another server.' : undefined }
      return { ...turn, followUpUnavailable: run.followUpUnavailable, currentStep: run.currentStep, requests: [...run.pending.values()].map(p => p.decision) }
    })
  }

  async followUp(project: string, chatId: string, input: Record<string, unknown>) {
    const chat = this.store.chat(project, chatId)
    const run = this.active.get(chatId)
    if (!run || run.id !== input.turn || chat.archived || chat.agent !== this.store.project(project).agent)
      throw new RequestError(409, 'This turn is no longer active here.')
    if (run.followUpUnavailable) throw new RequestError(409, run.followUpUnavailable)
    const images = readChatImages(input.images)
    const prompt = input.prompt ?? ''
    validateMessage(prompt, images)
    if (input.action || input.skills || /^[/\$](?:prompts:)?(?:speckit|specdd)[.-]/.test(prompt.trimStart()))
      throw new RequestError(409, 'Send commands, stages and skills in a separate turn.')
    await run.followUp(prompt, images)
  }

  answer(chat: string, input: Record<string, unknown>) {
    const run = this.active.get(chat)
    const key = String(input.request)
    const entry = run?.pending.get(key)
    if (!run || run.id !== input.turn || !entry) throw new RequestError(409, 'This request is no longer pending.')
    if (typeof input.answer !== 'string' || !input.answer.trim() || input.answer.length > 32000 ||
        (!entry.decision.freeText && !entry.decision.options.includes(input.answer)))
      throw new RequestError(400, 'Choose an available response.')
    run.pending.delete(key)
    entry.resolve(input.answer)
  }

  cancel(chat: string, turn: unknown) {
    const run = this.active.get(chat)
    if (!run || run.id !== turn) throw new RequestError(409, 'This turn is no longer active here.')
    run.cancel()
  }

  shutdown() {
    for (const run of this.active.values()) run.cancel()
  }
}
