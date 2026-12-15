import { rpc, usage, type Driver, type NativeMessage, type RunHost, type RunInput } from './agent-wire.ts'

export function devinDriver(input: RunInput, host: RunHost): Driver {
  const wire = rpc(host, true)
  let session = ''
  let prompting = false
  const skill = input.skills?.[0]
  const catalogs = new Map<string,NativeMessage[]>()
  let waiting: (() => void) | undefined
  let catalogTimer: ReturnType<typeof setTimeout> | undefined
  function withCatalog(send: () => void) {
    if (!skill) return send()
    const check = () => {
      waiting = undefined
      clearTimeout(catalogTimer)
      const matches = catalogs.get(session)?.filter(c => c.name === skill.name) ?? []
      if (matches.length !== 1 || matches[0].description !== skill.description ||
          matches[0]._meta?.['cognition.ai/category'] !== 'Skills')
        return host.finish('Devin did not confirm the selected skill in this session. Refresh the Skills picker.')
      send()
    }
    if (catalogs.has(session)) return check()
    waiting = check
    catalogTimer = setTimeout(check,5000)
    catalogTimer.unref()
  }
  // ACP permission requests may refer to an earlier tool call by ID alone.
  // Keep its arguments in memory only until this call finishes.
  const calls = new Map<string, NativeMessage>()
  function toolDetails(update: NativeMessage) {
    const previous = calls.get(update.toolCallId)
    return { title: update.title ?? previous?.title, rawInput: update.rawInput ?? previous?.rawInput,
      locations: update.locations ?? previous?.locations, kind: update.kind ?? previous?.kind,
      content: update.content ?? previous?.content }
  }
  return {
    args: ['--permission-mode', 'auto', 'acp', ...(input.model ? ['--model', input.model] : [])],
    start() {
      wire.call('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'spec-manager', version: '1' } }, init => {
        if (init.protocolVersion !== 1) return host.finish('Unsupported Devin ACP protocol version.')
        if (input.images?.length && !init.agentCapabilities?.promptCapabilities?.image)
          return host.finish('This Devin CLI does not support image prompts. Use an image-capable agent or send a text message.')
        const resume = !!input.session
        if (resume && !init.agentCapabilities?.loadSession && !init.agentCapabilities?.sessionCapabilities?.resume)
          return host.finish('This Devin version cannot resume the saved session.')
        const method = resume ? (init.agentCapabilities?.sessionCapabilities?.resume ? 'session/resume' : 'session/load') : 'session/new'
        wire.call(method, { cwd: input.cwd, mcpServers: [], ...(resume && { sessionId: input.session }) }, r => {
          session = r.sessionId || input.session
          host.session(session)
          const modelOption = r.configOptions?.find((o: any) => o.category === 'model')
          const model = r.models?.currentModelId || modelOption?.currentValue
          const mode = input.writable ? 'accept-edits' : 'ask'
          const prompt = () => withCatalog(() => {
            prompting = true
            host.settings(input.model || model)
            const content = [
              ...(input.images ?? []).map(image => ({ type: 'image', mimeType: image.mimeType, data: image.bytes.toString('base64') })),
              ...(input.prompt ? [{ type: 'text', text: input.prompt }] : []),
            ]
            wire.call('session/prompt', { sessionId: session, prompt: content }, result => {
              usage(host, result.usage?.inputTokens, result.usage?.outputTokens)
              host.finish(result.stopReason === 'end_turn' ? undefined : 'Devin stopped: ' + String(result.stopReason))
            })
          })
          const selectModel = () => {
            host.event('Session mode · ' + mode)
            if (!input.model || model === input.model) return prompt()
            if (modelOption) wire.call('session/set_config_option', { sessionId: session, configId: modelOption.id, value: input.model }, prompt)
            else wire.call('session/set_model', { sessionId: session, modelId: input.model }, prompt)
          }
          if (r.modes?.currentModeId === mode) selectModel()
          else wire.call('session/set_mode', { sessionId: session, modeId: mode }, selectModel)
        })
      })
    },
    receive(msg) {
      if (wire.consume(msg)) return
      const p = msg.params
      if (skill && !prompting && msg.method === 'session/update' && p?.update?.sessionUpdate === 'available_commands_update') {
        const commands = p.update.availableCommands
        if (typeof p.sessionId === 'string' && Array.isArray(commands)) {
          catalogs.set(p.sessionId,commands)
          if (p.sessionId === session) waiting?.()
        }
        return
      }
      if (msg.method === 'session/request_permission' && p.sessionId === session) {
        const options = p.options.filter((o: any) => (input.writable && o.kind === 'allow_once') || o.kind === 'reject_once')
        const labels = options.map((o: any) => String(o.name))
        const tool = toolDetails(p.toolCall)
        const description = [tool.title, JSON.stringify(tool.rawInput, null, 2), tool.locations?.map((l: any) => l.path).join('\n')].filter(Boolean).join('\n')
        void host.ask(String(msg.id), 'Devin tool permission', description || 'Devin supplied no further details for this tool call.',
          [...labels, 'Cancel request']).then(answer => {
          const opt = options[labels.indexOf(answer)]
          wire.respond(msg.id, { outcome: opt ? { outcome: 'selected', optionId: opt.optionId } : { outcome: 'cancelled' } })
        }).catch(() => {})
      } else if (msg.id !== undefined && msg.method) wire.unsupported(msg.id)
      else if (prompting && p?.sessionId === session && msg.method === 'session/update') {
        const u = p.update
        if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') host.text(u.content.text)
        if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
          if (u.toolCallId) {
            const details = toolDetails(u)
            if (u.status === 'completed' && details.kind === 'edit') {
              for (const item of details.content ?? []) {
                if (item.type === 'diff' && typeof item.newText === 'string')
                  host.fileChange(item.path, item.oldText === null ? 'created' : 'updated')
              }
            }
            if (['completed','failed'].includes(u.status)) calls.delete(u.toolCallId)
            else calls.set(u.toolCallId,details)
          }
          host.event('Tool · ' + (u.kind || 'action') + ' · ' + (u.status || 'started'))
          for (const loc of u.locations ?? []) if (loc.path) host.event('File · ' + loc.path)
        }
        if (u.sessionUpdate === 'current_model_update') host.settings(u.currentModelId)
      }
    },
    cancel() { clearTimeout(catalogTimer); waiting = undefined; if (session) wire.notify('session/cancel', { sessionId: session }) },
  }
}
