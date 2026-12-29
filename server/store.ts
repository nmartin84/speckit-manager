import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { RequestError } from './repository.ts'
import type { ChatImage } from './chat-images.ts'
import { inspectFeature } from './frameworks.ts'
import { validateToolPaths } from './environment.ts'
import type { ToolPaths } from '../shared/environment.ts'
import type { Feature, FeatureStatus, FollowUp, ModelChoice, NativeFramework, Selection, TurnEvent } from '../shared/workspace.ts'

function processAlive(value: unknown) {
  const pid = Number(value)
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  if (pid === process.pid) return true
  try { process.kill(pid, 0); return true }
  catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH' }
}

export class WorkspaceStore {
  db: DatabaseSync
  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, root TEXT NOT NULL UNIQUE, name TEXT NOT NULL, agent TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS preferences (id INTEGER PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS skill_packages (
        id TEXT PRIMARY KEY, category TEXT NOT NULL, project TEXT NOT NULL, latest TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS skill_revisions (
        packageId TEXT NOT NULL, id TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY(packageId,id)
      );
      CREATE TABLE IF NOT EXISTS skill_assignments (
        project TEXT NOT NULL, packageId TEXT NOT NULL, revision TEXT NOT NULL, pinned INTEGER NOT NULL, hidden INTEGER NOT NULL,
        PRIMARY KEY(project,packageId)
      );
      CREATE TABLE IF NOT EXISTS skill_picker_preferences (
        project TEXT NOT NULL, agent TEXT NOT NULL, destination TEXT NOT NULL, PRIMARY KEY(project,agent,destination)
      );
      CREATE TABLE IF NOT EXISTS skill_receipts (
        destination TEXT PRIMARY KEY, project TEXT NOT NULL, agent TEXT NOT NULL, scope TEXT NOT NULL, packageId TEXT NOT NULL, revision TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS skill_operations (
        destination TEXT PRIMARY KEY, operation TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tool_installations (tool TEXT PRIMARY KEY, owner INTEGER NOT NULL, worker_pid INTEGER);
      CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        scope TEXT NOT NULL, agent TEXT NOT NULL, title TEXT NOT NULL, session TEXT
      );
      CREATE INDEX IF NOT EXISTS chat_scope ON chats(project,scope,agent);
      CREATE TABLE IF NOT EXISTS turns (
        id TEXT PRIMARY KEY, chat TEXT NOT NULL REFERENCES chats(id),
        project TEXT NOT NULL REFERENCES projects(id), prompt TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', owner INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS active_project ON turns(project) WHERE status='running';
      CREATE TABLE IF NOT EXISTS turn_images (
        turn TEXT NOT NULL REFERENCES turns(id), position INTEGER NOT NULL,
        mime TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(turn,position)
      );
      CREATE TABLE IF NOT EXISTS feature_settings (
        project TEXT NOT NULL REFERENCES projects(id), scope TEXT NOT NULL,
        model TEXT NOT NULL, effort TEXT NOT NULL, PRIMARY KEY(project,scope)
      );
      CREATE TABLE IF NOT EXISTS native_features (
        project TEXT NOT NULL REFERENCES projects(id), scope TEXT NOT NULL, snapshot TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '{}', PRIMARY KEY(project,scope)
      );
      CREATE TABLE IF NOT EXISTS framework_setup (
        project TEXT PRIMARY KEY REFERENCES projects(id), owner INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workflow_definitions (
        project TEXT NOT NULL, framework TEXT NOT NULL, id TEXT NOT NULL, label TEXT NOT NULL,
        stages TEXT NOT NULL, PRIMARY KEY(project,id)
      );
      CREATE TABLE IF NOT EXISTS workflow_selections (
        project TEXT NOT NULL, scope TEXT NOT NULL, framework TEXT NOT NULL, workflow TEXT NOT NULL,
        PRIMARY KEY(project,scope,framework)
      );
      CREATE TABLE IF NOT EXISTS workflow_versions (
        project TEXT NOT NULL, template TEXT NOT NULL, version INTEGER NOT NULL, workflow TEXT NOT NULL,
        name TEXT NOT NULL, PRIMARY KEY(project,template,version), UNIQUE(project,workflow)
      );
      CREATE TABLE IF NOT EXISTS custom_stage_progress (
        project TEXT NOT NULL, scope TEXT NOT NULL, workflow TEXT NOT NULL, stage TEXT NOT NULL,
        inputs TEXT, skipped INTEGER NOT NULL DEFAULT 0, inherited_turn TEXT REFERENCES turns(id),
        PRIMARY KEY(project,scope,workflow,stage)
      );
      CREATE TABLE IF NOT EXISTS stage_progress (
        project TEXT NOT NULL, scope TEXT NOT NULL, framework TEXT NOT NULL, stage TEXT NOT NULL,
        inputs TEXT, skipped INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(project,scope,framework,stage)
      );
      CREATE TABLE IF NOT EXISTS workflow_reviews (
        project TEXT NOT NULL, document TEXT NOT NULL, open_comments INTEGER NOT NULL DEFAULT 0,
        approval_required INTEGER NOT NULL DEFAULT 0, approved_revision TEXT,
        PRIMARY KEY(project,document)
      );
      CREATE TABLE IF NOT EXISTS document_reviews (
        project TEXT NOT NULL, document TEXT NOT NULL, revision TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'Draft', baseline TEXT, PRIMARY KEY(project,document)
      );
      CREATE TABLE IF NOT EXISTS document_snapshots (
        project TEXT NOT NULL, document TEXT NOT NULL, revision TEXT NOT NULL, content TEXT NOT NULL,
        PRIMARY KEY(project,document,revision)
      );
      CREATE TABLE IF NOT EXISTS document_history (
        sequence INTEGER PRIMARY KEY, project TEXT NOT NULL, document TEXT NOT NULL,
        revision TEXT NOT NULL, observed TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS history_path ON document_history(project,document,sequence);
      CREATE TABLE IF NOT EXISTS review_comments (
        id TEXT PRIMARY KEY, project TEXT NOT NULL, document TEXT NOT NULL, revision TEXT NOT NULL,
        kind TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, start INTEGER NOT NULL, line INTEGER NOT NULL,
        excerpt TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL, position INTEGER,
        turn TEXT REFERENCES turns(id)
      );
      CREATE INDEX IF NOT EXISTS comments_path ON review_comments(project,document);
      CREATE TABLE IF NOT EXISTS feature_creations (
        turn TEXT PRIMARY KEY REFERENCES turns(id), project TEXT NOT NULL, framework TEXT NOT NULL,
        name TEXT NOT NULL, description TEXT NOT NULL, target TEXT NOT NULL, baseline TEXT NOT NULL,
        artifact TEXT, scope TEXT
      );
    `)
    this.transaction(() => {
      const columns = {
        stage_progress: { accepted_task_inputs: 'TEXT' },
        document_history: { approved: 'TEXT' },
        framework_setup: { worker_pid: 'INTEGER' },
        projects: { model: "TEXT DEFAULT ''", effort: "TEXT DEFAULT ''", writable: 'INTEGER DEFAULT 0', framework: "TEXT NOT NULL DEFAULT ''" },
        chats: { archived: 'INTEGER DEFAULT 0', stage: "TEXT DEFAULT ''", initial: 'INTEGER DEFAULT 0', task_id: 'TEXT' },
        turns: { worker_pid: 'INTEGER', started_at: 'TEXT', model: "TEXT DEFAULT ''", effort: "TEXT DEFAULT ''", stage: "TEXT DEFAULT ''", mode: "TEXT DEFAULT ''", events: "TEXT DEFAULT '[]'", workflow: "TEXT NOT NULL DEFAULT ''", stage_inputs: "TEXT NOT NULL DEFAULT ''", deleted_workflow_label: 'TEXT',
          follow_ups: "TEXT NOT NULL DEFAULT '[]'" },
      }
      for (const [table, fields] of Object.entries(columns)) {
        const existing = this.db.prepare('PRAGMA table_info(' + table + ')').all().map(c => c.name)
        for (const [name, definition] of Object.entries(fields))
          if (!existing.includes(name)) this.db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' ' + definition)
      }
      this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS initial_chat ON chats(project,scope,agent) WHERE initial=1')
      this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS task_chat ON chats(project,scope,agent,task_id) WHERE task_id IS NOT NULL AND archived=0')
    })
    for (const { owner } of this.db.prepare("SELECT DISTINCT owner FROM turns WHERE status='running'").all()) {
      if (!processAlive(owner))
        this.db.prepare("UPDATE turns SET status='interrupted', detail='Server stopped during execution.' WHERE status='running' AND owner=?").run(owner)
    }
  }

  transaction<T>(operation: () => T) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      this.db.exec('COMMIT')
      return result
    } catch (e) { this.db.exec('ROLLBACK'); throw e }
  }

  assertIdle(project: string, ownSkillDestination = '') {
    const pending = this.db.prepare(`SELECT 1 FROM skill_operations AS op, json_each(op.operation,'$.affected') AS affected
      WHERE affected.value=? AND op.destination<>? LIMIT 1`).get(project,ownSkillDestination)
    if (pending) throw new RequestError(409,'A skill installation is running or needs recovery in this project.')
    const setup = this.db.prepare('SELECT owner,worker_pid FROM framework_setup WHERE project=?').get(project)
    if (setup) {
      if (processAlive(setup.owner)) throw new RequestError(409, 'A Git or setup operation is running in this project.')
      if (processAlive(setup.worker_pid)) throw new RequestError(409, 'The previous setup process is still exiting. Check again before retrying.')
      this.db.prepare('DELETE FROM framework_setup WHERE project=? AND owner=?').run(project,setup.owner)
    }
    for (const row of this.db.prepare("SELECT id,worker_pid FROM turns WHERE project=? AND status='interrupted' AND worker_pid IS NOT NULL").all(project)) {
      if (processAlive(row.worker_pid)) throw new RequestError(409, 'The interrupted agent process is still exiting. Retry after it finishes.')
      this.db.prepare('UPDATE turns SET worker_pid=NULL WHERE id=?').run(row.id)
    }
    if (this.db.prepare("SELECT 1 FROM turns WHERE project=? AND status='running'").get(project))
      throw new RequestError(409, 'Another conversation is running in this project.')
  }

  claimInstallation(tool: string) {
    this.transaction(() => {
      const lock = this.db.prepare('SELECT owner,worker_pid FROM tool_installations WHERE tool=?').get(tool)
      if (lock && (processAlive(lock.owner) || processAlive(lock.worker_pid)))
        throw new RequestError(409,'This CLI installation is already running. Check again when it finishes.')
      this.db.prepare('INSERT OR REPLACE INTO tool_installations(tool,owner) VALUES(?,?)').run(tool,process.pid)
    })
  }

  syncFeatures(project: string, frameworks: NativeFramework[], branch: string, completed: Set<string>) {
    const root = String(this.project(project).root)
    const creations = this.db.prepare("SELECT c.*,t.status FROM feature_creations c JOIN turns t ON c.turn=t.id WHERE c.project=? ORDER BY t.rowid").all(project)
    for (const row of creations) {
      const fw = frameworks.find(f => f.name === row.framework)
      if (!fw || row.status !== 'complete' || row.scope === '') continue
      let artifact = String(row.artifact || '')
      let key = String(row.scope || '')
      const sdd = fw.name === 'SpecDD'
      const candidates = fw.features.flatMap(f => f.documents.filter(d => sdd ? d.toLowerCase().endsWith('.sdd') : d.endsWith('/spec.md')).map(d => ({ key: f.key, document: d })))
      if (row.scope === null) {
        if (!completed.has(String(row.turn))) continue
        const before = new Set(JSON.parse(String(row.baseline)))
        const added = candidates.filter(c => !before.has(c.document) && (!row.target || row.target === c.document))
        if (added.length === 1) {
          artifact = added[0].document
          key = sdd ? 'specdd:file:' + artifact : added[0].key
        }
        this.db.prepare('UPDATE feature_creations SET artifact=?,scope=? WHERE turn=?').run(artifact, key, row.turn)
        const note = artifact ? 'Created ' + artifact : 'No unique new native specification was found. Review the repository changes.'
        this.db.prepare('UPDATE turns SET detail=? WHERE id=?').run(note, row.turn)
      }
      if (!artifact) continue
      let f = fw.features.find(f => f.key === key)
      if (sdd && !f && candidates.some(c => c.document === artifact)) {
        const group = fw.features.find(f => f.documents.includes(artifact))!
        group.documents = group.documents.filter(d => d !== artifact)
        fw.features = fw.features.filter(f => f.documents.length)
        f = { key, name: String(row.name), documents: [artifact] }
        fw.features.push(f)
      }
      if (f) {
        f.name = String(row.name)
        f.description = String(row.description)
        f.stage = sdd ? 'create' : 'specify'
        if (!row.scope && branch) f.branch = branch
      }
    }
    const select = this.db.prepare('SELECT snapshot,details FROM native_features WHERE project=? AND scope=?')
    const save = this.db.prepare('INSERT INTO native_features(project,scope,snapshot) VALUES(?,?,?) ON CONFLICT(project,scope) DO UPDATE SET snapshot=excluded.snapshot')
    for (const fw of frameworks) for (const f of fw.features) {
      const row = select.get(project, f.key)
      const previous = row ? JSON.parse(String(row.snapshot)) : {}
      const details = row ? JSON.parse(String(row.details)) : {}
      const folder = f.key.slice(f.key.indexOf(':') + 1).split('/').at(-1)
      f.branch = details.branch ?? (f.branch || (folder === branch ? branch : previous.branch || ''))
      f.name = details.name || f.name
      f.description = details.description ?? f.description ?? ''
      f.review = details.review || 'Draft'
      f.stage = details.stage ?? f.stage ?? ''
      f.linked = details.linked || []
      f.components = details.components ?? []
      inspectFeature(root, f, fw.name === 'SpecDD')
      const snapshot = JSON.stringify({ ...f, workflow: fw.name, version: fw.workflowVersion })
      if (row?.snapshot !== snapshot) save.run(project, f.key, snapshot)
    }
  }

  saveFeature(project: string, scope: string, details: Pick<Feature, 'name'|'description'|'branch'|'review'|'stage'|'linked'|'components'>) {
    this.assertIdle(project)
    const result = this.db.prepare('UPDATE native_features SET details=? WHERE project=? AND scope=?').run(JSON.stringify(details), project, scope)
    if (!result.changes) throw new RequestError(404, 'Feature no longer exists.')
  }

  saveFeatureStatus(project: string, scope: string, review: FeatureStatus) {
    this.assertIdle(project)
    const result = this.db.prepare("UPDATE native_features SET details=json_set(details,'$.review',?) WHERE project=? AND scope=?")
      .run(review, project, scope)
    if (!result.changes) throw new RequestError(404, 'Feature no longer exists.')
  }

  saveFeatureComponents(project: string, scope: string, components: string[]) {
    this.assertIdle(project)
    const result = this.db.prepare("UPDATE native_features SET details=json_set(details,'$.components',json(?)) WHERE project=? AND scope=?")
      .run(JSON.stringify(components), project, scope)
    if (!result.changes) throw new RequestError(404, 'Feature no longer exists.')
  }

  ensureDefaults(project: string, scopes: string[], agent: string) {
    const existing = new Set(this.db.prepare('SELECT scope FROM chats WHERE project=? AND agent=? AND initial=1').all(project, agent).map(row => row.scope))
    const create = this.db.prepare("INSERT OR IGNORE INTO chats(id,project,scope,agent,title,initial) VALUES(?,?,?,?,'General',1)")
    for (const scope of scopes) if (!existing.has(scope)) create.run(randomUUID(), project, scope, agent)
  }

  validateInheritedEfforts(project: string, model: string, models: ModelChoice[]) {
    const levels = models.find(m => m.id === model)?.efforts ?? []
    const overrides = this.db.prepare("SELECT scope,effort FROM feature_settings WHERE project=? AND model='' AND effort!=''").all(project)
    for (const row of overrides) if (!levels.includes(String(row.effort)))
      throw new RequestError(409, 'Update the inherited reasoning override for ' + row.scope + ' before changing the project model.')
  }

  chats(project: string, scope: string, agent: string) {
    return this.db.prepare('SELECT id,title,scope,agent,archived,stage,task_id AS taskId FROM chats WHERE project=? AND scope=? ORDER BY (agent=?) DESC, archived, rowid').all(project, scope, agent)
  }

  taskChat(project: string, scope: string, agent: string, taskId: string) {
    return this.transaction(() => {
      this.db.prepare('INSERT OR IGNORE INTO chats(id,project,scope,agent,title,task_id) VALUES(?,?,?,?,?,?)')
        .run(randomUUID(), project, scope, agent, taskId + ' · Task discussion', taskId)
      return this.db.prepare('SELECT id,title,scope,agent,archived,stage,task_id AS taskId FROM chats WHERE project=? AND scope=? AND agent=? AND task_id=? AND archived=0')
        .get(project, scope, agent, taskId)
    })
  }

  createChat(project: string, scope: string, agent: string, title: string) {
    const id = randomUUID()
    this.db.prepare('INSERT INTO chats(id,project,scope,agent,title) VALUES(?,?,?,?,?)').run(id, project, scope, agent, title)
    return { id, scope, agent, title, archived: 0, stage: '' }
  }

  editChat(project: string, id: string, input: Record<string, unknown>) {
    if (this.chat(project, id).agent !== this.project(project).agent)
      throw new RequestError(409, 'Conversations from a previous project agent are read-only.')
    const { title, stage, archived } = input
    if (typeof title !== 'string' || !title.trim() || title.length > 120 || typeof stage !== 'string' || stage.length > 120 || typeof archived !== 'boolean')
      throw new RequestError(400, 'Enter a title and optional workflow stage, each up to 120 characters.')
    this.assertIdle(project)
    if (!archived && this.db.prepare(`SELECT 1 FROM chats a JOIN chats b ON a.project=b.project AND a.scope=b.scope AND a.agent=b.agent
      AND a.task_id=b.task_id WHERE a.id=? AND b.id<>a.id AND b.archived=0`).get(id))
      throw new RequestError(409, 'Archive the active discussion for this task before restoring this one.')
    this.db.prepare('UPDATE chats SET title=?,stage=?,archived=? WHERE project=? AND id=?').run(title.trim(), stage.trim(), +archived, project, id)
    return { id, title: title.trim(), stage: stage.trim(), archived: +archived }
  }

  selections(project: string, scope: string) {
    const row = this.project(project)
    const feature = scope ? this.db.prepare('SELECT model,effort FROM feature_settings WHERE project=? AND scope=?').get(project, scope) : null
    const defaults = { model: String(row.model), effort: String(row.effort) }
    const override = { model: String(feature?.model ?? ''), effort: String(feature?.effort ?? '') }
    const effective = { model: override.model || defaults.model, effort: override.effort || (override.model && override.model !== defaults.model ? '' : defaults.effort) }
    return { defaults, override, effective }
  }

  configureAgent(project: string, scope: string, agent: string, expected: string, selected: Selection, writable: boolean, confirmed: boolean) {
    return this.transaction(() => {
      this.assertIdle(project)
      if (this.project(project).agent !== expected) throw new RequestError(409, 'The project agent changed. Reopen settings.')
      if (scope) {
        if (agent !== expected) throw new RequestError(400, 'Change the agent in project settings.')
        this.db.prepare('INSERT OR REPLACE INTO feature_settings VALUES(?,?,?,?)').run(project, scope, selected.model, selected.effort)
      } else {
        if (agent !== expected) {
          if (!confirmed) throw new RequestError(409, 'Confirm the agent change and reset of feature overrides.')
          this.db.prepare('DELETE FROM feature_settings WHERE project=?').run(project)
          this.ensureDefaults(project, [''], agent)
        }
        this.db.prepare('UPDATE projects SET agent=?,model=?,effort=?,writable=? WHERE id=?').run(agent, selected.model, selected.effort, +writable, project)
      }
      return this.project(project)
    })
  }

  chat(project: string, id: string) {
    const chat = this.db.prepare('SELECT * FROM chats WHERE project=? AND id=?').get(project, id)
    if (!chat) throw new RequestError(404, 'Unknown conversation.')
    return chat
  }

  history(chat: string) {
    return this.db.prepare(`SELECT t.id,prompt,reply,status,detail,model,effort,t.stage,mode,events,c.agent,t.workflow,t.started_at AS startedAt,f.scope AS createdScope,
      t.deleted_workflow_label AS deletedWorkflowLabel, t.follow_ups AS followUps, (SELECT count(*) FROM turn_images WHERE turn=t.id) AS imageCount
      FROM turns t JOIN chats c ON c.id=t.chat LEFT JOIN feature_creations f ON f.turn=t.id WHERE chat=? ORDER BY t.rowid`).all(chat)
      .map(row => {
        const followUps: FollowUp[] = JSON.parse(String(row.followUps))
        return { ...row, id: String(row.id), status: String(row.status), events: JSON.parse(String(row.events)), followUps,
          imageCount: followUps[0]?.imageStart ?? Number(row.imageCount) }
      })
  }

  turnImage(project: string, chat: string, turn: string, position: number) {
    const image = this.db.prepare(`SELECT mime,data FROM turn_images i JOIN turns t ON t.id=i.turn
      WHERE t.project=? AND t.chat=? AND i.turn=? AND i.position=?`).get(project, chat, turn, position)
    if (!image) throw new RequestError(404, 'Unknown chat image.')
    return { mime: String(image.mime), data: image.data as Uint8Array }
  }

  beginTurn(project: string, chat: string, prompt: string, settings: Selection, stage: string, mode: string, images: ChatImage[] = []) {
    this.assertIdle(project)
    const id = randomUUID()
    const inserted = this.db.prepare("INSERT INTO turns(id,project,chat,prompt,status,owner,model,effort,stage,mode,started_at) VALUES(?,?,?,?,'running',?,?,?,?,?,?) ON CONFLICT(project) WHERE status='running' DO NOTHING").run(id, project, chat, prompt, process.pid, settings.model, settings.effort, stage, mode, new Date().toISOString())
    if (!inserted.changes) throw new RequestError(409, 'Another conversation is running in this project.')
    this.saveImages(id, images, 0)
    return id
  }

  private saveImages(id: string, images: ChatImage[], start: number) {
    if (!images.length) return
    const insert = this.db.prepare('INSERT INTO turn_images(turn,position,mime,data) VALUES(?,?,?,?)')
    images.forEach((image, position) => insert.run(id, start + position, image.mimeType, image.bytes))
  }

  appendFollowUp(id: string, message: FollowUp, images: ChatImage[], reply: string) {
    this.transaction(() => {
      this.saveImages(id, images, message.imageStart)
      this.db.prepare("UPDATE turns SET follow_ups=json_insert(follow_ups, '$[#]', json(?)), reply=? WHERE id=?")
        .run(JSON.stringify(message), reply, id)
    })
  }

  saveSession(chat: string, session: string) {
    this.db.prepare('UPDATE chats SET session=? WHERE id=?').run(session, chat)
  }

  // The document review service publishes these facts in the same transaction as its review changes.
  setWorkflowReview(project: string, document: string, review: { openComments: number; approvalRequired: boolean; approvedRevision: string | null }) {
    this.db.prepare('INSERT OR REPLACE INTO workflow_reviews VALUES(?,?,?,?,?)')
      .run(project, document, review.openComments, +review.approvalRequired, review.approvedRevision)
  }

  updateTurn(id: string, status: string, reply: string, detail: string) {
    this.db.prepare("UPDATE turns SET status=?,reply=?,detail=?,worker_pid=CASE WHEN ?='running' THEN worker_pid END WHERE id=?").run(status, reply, detail, status, id)
  }

  turnMetadata(id: string, selected: Selection, events: TurnEvent[]) {
    this.db.prepare('UPDATE turns SET model=?,effort=?,events=? WHERE id=?').run(selected.model, selected.effort, JSON.stringify(events), id)
  }

  projects() {
    return this.db.prepare('SELECT * FROM projects ORDER BY rowid').all()
  }

  toolPaths(): ToolPaths {
    const row = this.db.prepare('SELECT value FROM preferences WHERE id=2').get()
    return row ? JSON.parse(String(row.value)) : {}
  }

  setToolPaths(input: unknown) {
    const paths = validateToolPaths(input)
    this.db.prepare('INSERT OR REPLACE INTO preferences VALUES (2, ?)').run(JSON.stringify(paths))
    return paths
  }

  project(id: string) {
    const item = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
    if (!item) throw new RequestError(404, 'Unknown project.')
    return item
  }

  register(root: string, name: unknown, agent = String(this.preferences().agent), framework = '', defaults: Selection = { model: '', effort: '' }) {
    const existing = this.db
      .prepare('SELECT * FROM projects WHERE root = ?')
      .get(root)
    if (existing) return existing
    const id = randomUUID()
    const label =
      typeof name === 'string' && name.trim()
        ? name.trim()
        : path.basename(root) || root
    this.db
      .prepare('INSERT INTO projects(id,root,name,agent,framework,model,effort) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, root, label, agent, framework, defaults.model, defaults.effort)
    return this.project(id)
  }

  preferences() {
    const row = this.db
      .prepare('SELECT value FROM preferences WHERE id=1')
      .get()
    return row
      ? JSON.parse(String(row.value))
      : { theme: 'dark', directory: '', agent: 'Codex', logging: false }
  }

  configure(input: Record<string, unknown>) {
    if (
      !['dark', 'light'].includes(String(input.theme)) ||
      !['Codex', 'Claude Code', 'Devin CLI'].includes(String(input.agent)) ||
      typeof input.directory !== 'string' ||
      (input.directory && !path.isAbsolute(input.directory)) ||
      typeof input.logging !== 'boolean'
      || (input.installation !== undefined && !['isolated','manual'].includes(String(input.installation)))
    ) {
      throw new RequestError(
        400,
        'Check your settings. The default directory must be an absolute path.',
      )
    }
    const { theme, directory, agent, logging } = input
    this.db
      .prepare('INSERT OR REPLACE INTO preferences VALUES (1, ?)')
      .run(JSON.stringify({ theme, directory, agent, logging, installation: input.installation ?? this.preferences().installation ?? 'isolated' }))
    return this.preferences()
  }
}
