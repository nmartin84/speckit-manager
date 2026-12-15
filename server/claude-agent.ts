import { usage, type Driver, type NativeMessage, type RunHost, type RunInput } from './agent-wire.ts'

export function claudeDriver(input: RunInput, host: RunHost): Driver {
  let streamed = false
  let textSeen = false
  const edits = new Map<string, string>()
  function submit() {
    const content = input.images?.length ? [
      ...input.images.map(image => ({ type:'image',source:{ type:'base64',media_type:image.mimeType,data:image.bytes.toString('base64') } })),
      ...(input.prompt ? [{ type:'text',text:input.prompt }] : []),
    ] : input.prompt
    host.send({type:'user',message:{role:'user',content},parent_tool_use_id:null,session_id:input.session || ''})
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
      if (msg.type === 'system' && msg.subtype === 'init') { host.session(msg.session_id); host.settings(msg.model, msg.effort) }
      if (msg.type === 'stream_event') {
        const e = msg.event
        if (e.type === 'message_start') streamed = false
        if (e.delta?.type === 'text_delta') { streamed = true; textSeen = true; host.text(e.delta.text) }
      }
      if (msg.type === 'assistant' && !msg.error) {
        for (const block of msg.message.content ?? []) {
          if (block.type === 'text' && !streamed) { textSeen = true; host.text(block.text) }
          if (block.type === 'tool_use') {
            host.event('Tool · ' + block.name)
            if (block.name === 'Read' && block.input?.file_path) host.event('File · ' + block.input.file_path)
            if (block.id && ['Write', 'Edit'].includes(block.name) && typeof block.input?.file_path === 'string')
              edits.set(block.id, block.input.file_path)
          }
        }
      }
      if (msg.type === 'user' && Array.isArray(msg.message?.content)) {
        for (const result of msg.message.content) {
          if (result.type !== 'tool_result') continue
          const path = edits.get(result.tool_use_id)
          if (path && !result.is_error) host.fileChange(path, 'updated')
          edits.delete(result.tool_use_id)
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
    cancel() { host.send({ type: 'control_request', request_id: 'interrupt', request: { subtype: 'interrupt' } }) },
  }
}
