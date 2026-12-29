import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Layers, Plus, X } from 'lucide-react'
import type { Feature } from '../shared/workspace'
import { api, message, projectApi } from './api'

type Props = {
  project: string
  feature: Feature
  components: { name: string; features: Feature[] }[]
  saved(names: string[]): void
}

export function ComponentPicker({ project, feature, components, saved }: Props) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState<string[]>([])
  const selected = feature.components ?? []
  const label = selected.join(', ') || 'Add component'
  const counts = new Map(components.map(item => [item.name, item.features.length]))
  // Keep the last instance available to recheck until the picker closes.
  for (const name of removed) if (!counts.has(name)) counts.set(name, 0)
  const value = query.trim()
  const names = [...counts.keys()].sort((a, b) => a.localeCompare(b))
  const exact = names.find(name => name.toLowerCase() === value.toLowerCase())
  const create = !!value && !exact && !value.includes(',')

  useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current!, menu = panel.current!
    function position() {
      const rect = button.getBoundingClientRect()
      const top = rect.bottom + 6
      menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8)) + 'px'
      menu.style.top = top + 'px'
      menu.style.maxHeight = Math.max(0, window.innerHeight - top - 8) + 'px'
    }
    position()
    search.current?.focus({ preventScroll: true })
    const observer = new ResizeObserver(position)
    observer.observe(button)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }, [open])

  async function assign(component: string, assigned: boolean) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await api<{ components: string[] }>(projectApi(project) + '/features', 'PATCH',
        { key: feature.key, component, assigned })
      if (!assigned && panel.current?.matches(':popover-open')) setRemoved(previous => [...new Set([...previous, component])])
      saved(result.components)
      setQuery('')
      if (assigned && value && panel.current?.matches(':popover-open')) search.current?.focus({ preventScroll: true })
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button className="component-trigger" ref={trigger} popoverTarget={id} aria-expanded={open}
      aria-label={'Choose components · ' + label} title={error || label} aria-invalid={!!error}>
      <Layers /><span>{label}</span><ChevronDown />
    </button>
    <div className="component-picker" id={id} ref={panel} popover="auto" role="dialog" aria-label="Components"
      onToggle={event => {
        const visible = event.currentTarget.matches(':popover-open')
        setOpen(visible)
        if (!visible) { setQuery(''); setRemoved([]) }
      }}>
      <div className="component-picker-heading"><strong>Components</strong>
        <button className="icon-btn" aria-label="Close component picker" popoverTarget={id} popoverTargetAction="hide"><X /></button>
      </div>
      <input ref={search} placeholder="Find or create a component" aria-label="Find or create a component"
        maxLength={48} value={query} readOnly={busy} onChange={event => { setQuery(event.target.value); setError('') }}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          if (exact) void assign(exact, !selected.includes(exact))
          else if (create) void assign(value, true)
        }} />
      {error && <p role="alert">{error}</p>}
      <div className="component-results" aria-busy={busy}>
        {names.map((name, index) => name.toLowerCase().includes(value.toLowerCase()) &&
          <label key={name}>
            <input type="checkbox" checked={selected.includes(name)} aria-label={name} aria-disabled={busy}
              onChange={event => void assign(name, event.target.checked)} />
            <i aria-hidden="true" className={'component-dot tone-' + index % 4} />
            <span>{name}</span><small>{counts.get(name)}</small>
          </label>)}
        {create && <button className="icon-btn" disabled={busy} onClick={() => void assign(value, true)}>
          <Plus />Create “{value}”
        </button>}
        {value.includes(',') ? <p>Enter one component at a time.</p> :
          !counts.size && !value && <p>Type a name to create the first component.</p>}
      </div>
    </div>
  </>
}
