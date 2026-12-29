import { Archive, Check, ChevronDown, MessageSquare } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Chat } from '../shared/workspace'

export function ConversationPicker({ id, context, chats, current, agent, loading, disabled, choose }: {
  id: string
  context: 'Feature' | 'Project'
  chats: Chat[]
  current?: Chat
  agent: string
  loading: boolean
  disabled: boolean
  choose(id: string): void
}) {
  const listId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [active, setActive] = useState<string>()
  const prefix = useRef({ text: '', time: 0 })
  const open = !!active
  const status = (chat: Chat) => chat.archived ? 'Archived' : chat.agent !== agent ? chat.agent : ''

  useLayoutEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setActive(undefined)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  useLayoutEffect(() => {
    if (active) document.getElementById(listId + active)?.scrollIntoView({block:'nearest'})
  }, [active, listId])

  function select(value: string) {
    prefix.current.text = ''
    setActive(undefined)
    trigger.current?.focus({preventScroll:true})
    // Explicitly choosing the default chat should also remember it across reloads.
    choose(value)
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    const index = chats.findIndex(chat => chat.id === (active ?? current?.id))
    switch (event.key) {
      case 'Escape':
        if (!open) return
        setActive(undefined)
        break
      case 'Enter': case ' ':
        if (!active) return
        select(active)
        break
      case 'ArrowDown': setActive(chats[Math.min(index + 1, chats.length - 1)].id); break
      case 'ArrowUp': setActive(chats[Math.max(index - 1, 0)].id); break
      case 'Home': setActive(chats[0].id); break
      case 'End': setActive(chats[chats.length - 1].id); break
      default: {
        if (event.key.length !== 1) return
        const now = event.timeStamp
        const text = (now - prefix.current.time < 700 ? prefix.current.text : '') + event.key.toLowerCase()
        prefix.current = { text, time: now }
        const match = chats.find(chat => chat.title.toLowerCase().startsWith(text))
        if (match) setActive(match.id)
      }
    }
    event.preventDefault()
  }

  return <div className="conversation-picker" ref={root}>
    <button type="button" ref={trigger} id={id} className="conversation-trigger" role="combobox"
      data-chat={context === 'Feature' ? current?.id : undefined} aria-current={context === 'Feature' && current ? true : undefined}
      aria-label={context + ' conversation'} aria-describedby={id + '-title'} aria-expanded={open} aria-controls={listId}
      aria-activedescendant={active ? listId + active : undefined} value={current?.id ?? ''}
      title={current?.title} disabled={disabled || loading || !current}
      onKeyDown={navigate} onBlur={() => setActive(undefined)}
      onClick={event => {
        event.currentTarget.focus({preventScroll:true})
        prefix.current.text = ''
        setActive(open ? undefined : current?.id)
      }}>
      <MessageSquare />
      <span id={id + '-title'}>{current?.title ?? (loading ? 'Loading…' : 'No conversations')}</span>
      {current && status(current) && <small>{status(current)}</small>}
      <ChevronDown />
    </button>
    <div id={listId} role="listbox" aria-label={context + ' conversations'} hidden={!open}
      onMouseDown={event => event.preventDefault()}>
      {open && chats.map(chat => {
        const Icon = chat.archived ? Archive : MessageSquare
        return <div key={chat.id} id={listId + chat.id} role="option" title={chat.title}
          aria-selected={chat.id === current?.id} data-active={chat.id === active || undefined}
          onClick={() => select(chat.id)}>
          <Icon /><span>{chat.title}</span>
          {status(chat) && <small>{status(chat)}</small>}
          {chat.id === current?.id && <Check />}
        </div>
      })}
    </div>
  </div>
}
