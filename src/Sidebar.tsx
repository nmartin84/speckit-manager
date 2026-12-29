import { useEffect, useRef, useState } from 'react'
import { Box, Check, ChevronsUpDown, Plus } from 'lucide-react'
import type { Project } from './api'

function ProjectLabel({ project, current }: { project: Project; current?: boolean }) {
  return <>
    {current ? <img src="/favicon.svg" alt="" width="29" height="29" /> : <Box className="project-icon" />}
    <span>{project.name}<small>{project.framework || 'No configured framework'}</small></span>
  </>
}

export function ProjectSwitcher({ projects, active, choose, register }: {
  projects: Project[]
  active: string
  choose(id: string): void
  register(): void
}) {
  const [open, setOpen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const current = projects.find(p => p.id === active)
  useEffect(() => {
    if (!open) return
    function outside(event: Event) {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  function dismiss() {
    setOpen(false)
    trigger.current?.focus()
  }
  if (!current) return <div className="nav-group">
    <button className="nav-row" onClick={register}><Plus />Register project</button>
  </div>
  return <div ref={container} className="project-switcher" onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); dismiss() }
    if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.project-options button'))
      const index = rows.indexOf(event.target as HTMLButtonElement)
      const next = event.key === 'ArrowDown' ? index + 1 : (index < 0 ? rows.length : index) - 1
      rows[(next + rows.length) % rows.length].focus()
    }
  }}>
    <button ref={trigger} className="nav-row project-trigger" aria-label={'Switch project, ' + current.name}
      title={current.name} aria-expanded={open} aria-controls="project-options" onClick={() => setOpen(!open)}>
      <ProjectLabel project={current} current /><ChevronsUpDown />
    </button>
    <div id="project-options" className="project-options" role="group" aria-label="Projects" hidden={!open}>
      {projects.map(p => <button key={p.id} className={'nav-row' + (p.id === active ? ' active' : '')}
        aria-label={p.name} title={p.root} aria-current={p.id === active || undefined}
        onClick={() => { dismiss(); choose(p.id) }}>
        <ProjectLabel project={p} />{p.id === active && <Check />}
      </button>)}
      <button className="nav-row" onClick={() => { dismiss(); register() }}><Plus />Register another project</button>
    </div>
  </div>
}
