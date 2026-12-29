import { usage, type Driver, type MessageInput, type NativeMessage, type RunHost, type RunInput } from './agent-wire.ts'
import { commandAction, toolAction, type Action } from './agent-activity.ts'
import { activityPath } from './repository.ts'

function claudeAction(root: string, block: NativeMessage): Action {
  const input = block.input
  switch (block.name) {
    case 'Read':
    case 'Edit':
    case 'Write': return { action: block.name + ' file', target: activityPath(root, input?.file_path) }
    case 'Grep':
    case 'Glob': return { action: 'Search files', target: activityPath(root, input?.path) }
    case 'Bash':
    case 'PowerShell': return commandAction(root, input?.command)
    case 'WebSearch': return { action: 'Search the web' }
    case 'WebFetch': return { action: 'Fetch web page' }
    case 'TodoWrite': return { action: 'Update task list' }
    default: return toolAction(block.name)
  }
}

export function claudeDriver(input: RunInput, host: RunHost): Driver {
  let streamed = false
  let textSeen = false
  const calls = new Map<string, { action: Action; edit?: string }>()
  let session = input.session
  function submit({ images, prompt }: MessageInput = input, written?: (ok: boolean) => void) {
    const content = images?.length ? [
      ...images.map(image => ({ type:'image',source:{ type:'base64',media_type:image.mimeType,data:image.bytes.toString('base64') } })),
      ...(prompt ? [{ type:'text',text:prompt }] : []),
    ] : prompt
    host.send({type:'user',message:{role:'user',content},parent_tool_use_id:null,session_id:session || ''}, written)
  }
  let awaitingCatalog = false
  async function permission(msg: NativeMessage) {
    const req = msg.request
    const tool = req.tool_name
    let response: NativeMessage = { behavior: 'deny', message: 'Declined by user.' }
    if (req.subtype === 'can_use_tool' && tool === 'AskUserQuestion') {
      const answers: Record<string, string> = {}
      for (const q of req.input.questions) {
        answers[q.question] = await host.ask(msg.request_id, q.header, q.question, (q.options ?? []).map((o: any) => o.label), true)
      }
      response = { behavior: 'allow', updatedInput: { ...req.input, answers } }
    } else if (req.subtype === 'can_use_tool' && (input.writable || ['Read', 'Glob', 'Grep'].includes(tool))) {
      const answer = await host.ask(msg.request_id, 'Allow ' + tool + '?', JSON.stringify(req.input, null, 2), ['Decline', 'Allow once'])
      if (answer === 'Allow once') response = { behavior: 'allow', updatedInput: req.input }
    }
    host.send({ type: 'control_response', response: { subtype: 'success', request_id: msg.request_id, response } })
  }
  return {
    args: ['-p', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages',
      '--permission-mode', 'manual', '--permission-prompts', 'host',
      ...(!input.writable ? ['--restricted', '--strict-mcp-config', '--tools', 'Read,Glob,Grep,AskUserQuestion'] : []),
      ...(input.model ? ['--model', input.model] : []), ...(input.effort ? ['--effort', input.effort] : []),
      ...(input.session ? ['--resume', input.session] : [])],
    start() {
      if (!input.skills?.length) return submit()
      awaitingCatalog = true
      host.send({type:'control_request',request_id:'skills',request:{subtype:'initialize'}})
    },
    receive(msg) {
      if (awaitingCatalog && msg.type === 'control_response' && msg.response?.request_id === 'skills') {
        awaitingCatalog = false
        const skill = input.skills![0]
        const commands = msg.response?.response?.commands?.filter((c: NativeMessage) => c.name === skill.name)
        if (!input.writable || commands?.length !== 1 || commands[0].description !== skill.description)
          return host.finish('Claude command resolution changed. Refresh the picker.')
        submit()
        return
      }
      if (msg.type === 'control_cancel_request') { host.withdraw(msg.request_id); return }
      if (msg.type === 'control_request') { void permission(msg).catch(() => {}); return }
      if (msg.type === 'system' && msg.subtype === 'init') { session = msg.session_id; host.session(session); host.settings(msg.model, msg.effort) }
      if (msg.type === 'stream_event') {
        const e = msg.event
        if (e.type === 'message_start') streamed = false
        if (e.delta?.type === 'text_delta') { streamed = true; textSeen = true; host.text(e.delta.text) }
      }
      if (msg.type === 'assistant' && !msg.error) {
        for (const block of msg.message.content ?? []) {
          if (block.type === 'text' && !streamed) { textSeen = true; host.text(block.text) }
          if (block.type === 'tool_use') {
            const action = claudeAction(input.cwd, block)
            host.event({ ...action, status: 'running' }, block.id)
            const edit = ['Write', 'Edit'].includes(block.name) ? block.input?.file_path : undefined
            if (block.id) calls.set(block.id, { action, edit })
          }
        }
      }
      if (msg.type === 'user' && Array.isArray(msg.message?.content)) {
        for (const result of msg.message.content) {
          if (result.type !== 'tool_result') continue
          const call = calls.get(result.tool_use_id)
          if (!call) continue
          if (call.edit && !result.is_error) {
            call.action.target = activityPath(input.cwd, call.edit)
            host.fileChange(call.edit, 'updated')
          }
          host.event({ ...call.action, status: result.is_error ? 'failed' : 'completed' }, result.tool_use_id)
          calls.delete(result.tool_use_id)
        }
      }
      if (msg.type === 'result') {
        usage(host, msg.usage?.input_tokens, msg.usage?.output_tokens)
        if (msg.is_error || msg.subtype !== 'success')
          return host.finish(/authenticat|log.?in|oauth|sign.?in/i.test(String(msg.result)) ? 'Claude sign-in is required. Use claude auth login.' : 'Claude could not complete this turn. Check native sign-in and model access.')
        if (!textSeen && msg.result) host.text(msg.result)
        host.finish()
      }
    },
    get followUpUnavailable() { return awaitingCatalog ? 'Waiting for Claude Code to start the turn…' : undefined },
    followUp: submit,
    cancel() { host.send({ type: 'control_request', request_id: 'interrupt', request: { subtype: 'interrupt' } }) },
  }
}
