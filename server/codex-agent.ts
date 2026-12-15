import path from 'node:path'
import { rpc, usage, type Driver, type RunInput, type RunHost, type NativeMessage } from './agent-wire.ts'

export function codexDriver(input: RunInput, host: RunHost): Driver {
  const wire = rpc(host, false)
  let thread = ''
  let turn = ''
  const deltas = new Set<string>()
  async function request(msg: NativeMessage) {
    const p = msg.params
    if (p?.threadId !== thread || (turn && p.turnId && p.turnId !== turn)) return wire.unsupported(msg.id)
    if (msg.method === 'item/tool/requestUserInput') {
      const answers: Record<string, { answers: string[] }> = {}
      for (const q of p.questions) {
        const answer = await host.ask(String(msg.id), q.header, q.question, (q.options ?? []).map((o: any) => o.label), !!q.isOther || !q.options?.length)
        answers[q.id] = { answers: [answer] }
      }
      return wire.respond(msg.id, { answers })
    }
    if (msg.method === 'item/permissions/requestApproval') {
      const requested = p.permissions ?? {}
      const allowed = input.writable && await host.ask(String(msg.id), 'Grant permissions for this turn?',
        [p.reason, p.cwd, JSON.stringify(requested, null, 2)].filter(Boolean).join('\n'), ['Decline', 'Grant for this turn']) === 'Grant for this turn'
      return wire.respond(msg.id, { permissions: allowed ? requested : {}, scope: 'turn' })
    }
    if (['item/commandExecution/requestApproval', 'item/fileChange/requestApproval'].includes(msg.method)) {
      const allowed = input.writable && (!p.availableDecisions || p.availableDecisions.includes('accept'))
      const description = [p.reason, p.command, p.cwd, p.grantRoot, p.networkApprovalContext && JSON.stringify(p.networkApprovalContext), p.additionalPermissions && JSON.stringify(p.additionalPermissions)].filter(Boolean).join('\n')
      const label = p.networkApprovalContext ? 'Approve network access?' : msg.method.includes('fileChange') ? 'Approve file changes?' : 'Approve command?'
      const answer = await host.ask(String(msg.id), label, description, allowed ? ['Decline', 'Allow once'] : ['Decline'])
      return wire.respond(msg.id, { decision: answer === 'Allow once' ? 'accept' : 'decline' })
    }
    wire.unsupported(msg.id)
  }
  return {
    args: ['app-server'],
    start() {
      wire.call('initialize', { clientInfo: { name: 'spec_manager', version: '1' }, capabilities: { experimentalApi: true } }, () => {
        wire.notify('initialized', {})
        const params = { cwd: input.cwd, sandbox: input.writable ? 'workspace-write' : 'read-only', approvalPolicy: input.writable ? 'on-request' : 'never', ...(input.model && { model: input.model }) }
        wire.call(input.session ? 'thread/resume' : 'thread/start', input.session ? { ...params, threadId: input.session, excludeTurns: true } : params, r => {
          thread = r.thread.id
          host.session(thread)
          host.settings(r.model, input.effort || r.reasoningEffort)
          const content = [
            ...(input.images ?? []).map(image => ({ type: 'image', url: 'data:' + image.mimeType + ';base64,' + image.bytes.toString('base64') })),
            ...(input.prompt ? [{ type: 'text', text: input.prompt }] : []),
            ...(input.skills ?? []).map(({name,path}) => ({ type:'skill',name,path })),
          ]
          const submit = () => wire.call('turn/start', { threadId: thread, input: content, ...(input.effort && { effort: input.effort }) }, r => { turn = r.turn.id })
          if (!input.skills?.length) submit()
          else wire.call('skills/list', { cwds:[input.cwd], forceReload:true }, result => {
            const catalog = result.data?.find((row: NativeMessage) => typeof row.cwd === 'string' && !path.relative(input.cwd,row.cwd))
            const ready = !catalog?.errors?.length && input.skills!.every(skill => catalog?.skills?.some((entry: NativeMessage) =>
              entry.enabled === true && entry.name === skill.name && typeof entry.path === 'string' && !path.relative(entry.path,skill.path)))
            if (ready) submit()
            else host.finish('Codex skill resolution changed. Refresh the picker before sending.')
          })
        })
      })
    },
    receive(msg) {
      if (wire.consume(msg)) return
      if (msg.id !== undefined && msg.method) {
        void request(msg).catch(() => {})
        return
      }
      const p = msg.params
      if (!p || p.threadId !== thread) return
      if (msg.method === 'serverRequest/resolved') host.withdraw(String(p.requestId))
      if (msg.method === 'turn/started' && !turn) turn = p.turn.id
      if (p.turnId && turn && p.turnId !== turn) return
      if (msg.method === 'item/agentMessage/delta') { deltas.add(p.itemId); host.text(p.delta) }
      if (msg.method === 'item/completed') {
        const i = p.item
        if (i.type === 'agentMessage' && !deltas.has(i.id)) host.text(i.text)
        if (i.type === 'commandExecution') host.event('Command · ' + i.status)
        if (i.type === 'fileChange') {
          if (!turn || p.turnId !== turn || i.status !== 'completed') host.event('File change · ' + (i.status || 'unconfirmed'))
          else for (const change of i.changes ?? []) {
            const kind = change?.kind
            if (kind?.type === 'add') host.fileChange(change.path, 'created')
            else if (kind?.type === 'delete') host.fileChange(change.path, 'deleted')
            else if (kind?.type === 'update' && !kind.move_path && !kind.movePath) host.fileChange(change.path, 'updated')
            else host.event('File change completed')
          }
        }
        if (i.type === 'mcpToolCall') host.event('Tool · ' + i.tool)
      }
      if (msg.method === 'thread/tokenUsage/updated') {
        const u = p.tokenUsage?.last
        usage(host, u?.inputTokens, u?.outputTokens)
      }
      if (msg.method === 'turn/completed' && p.turn.id === turn) host.finish(p.turn.status === 'completed' ? undefined : 'Codex turn ' + p.turn.status + '.')
    },
    cancel() { if (thread && turn) wire.call('turn/interrupt', { threadId: thread, turnId: turn }, () => {}) },
  }
}
