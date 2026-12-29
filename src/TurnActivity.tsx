import { useState } from 'react'
import { Activity, Check, ChevronDown, CircleAlert, CircleDashed, LoaderCircle } from 'lucide-react'
import type { AgentActivity, Turn } from '../shared/workspace'

function unfinished(event: AgentActivity | string) {
  return typeof event !== 'string' && (event.status === 'running' || event.status === 'pending')
}

function ActivityRow({ event, turn }: { event: AgentActivity | string; turn: Turn }) {
  if (typeof event === 'string') return <li><CircleDashed /><span>{event}</span></li>
  const status = unfinished(event) && turn.status !== 'running'
    ? turn.status === 'cancelled' ? 'cancelled' : 'unconfirmed'
    : event.status
  const Icon = status === 'completed' ? Check : status === 'running' ? LoaderCircle :
    status === 'failed' || status === 'declined' ? CircleAlert : CircleDashed
  return <li data-state={status}>
    <Icon aria-hidden="true" />
    <span>{event.action}{event.target && <> <code>{event.target}</code></>}</span>
    <small>{status}</small>
  </li>
}

export function TurnActivity({ turn }: { turn: Turn }) {
  const [expanded, setExpanded] = useState(false)
  const running = turn.status === 'running'
  const actions = turn.events.filter((event): event is AgentActivity | string =>
    typeof event === 'string' ? !/^(Tokens|Session mode) · /.test(event) : 'action' in event)
  if (!running && !actions.length) return null

  // Keep long-running calls visible even if shorter parallel calls finish first.
  const recent = running ? actions.toSorted((a, b) => Number(unfinished(a)) - Number(unfinished(b))) : actions
  const limit = running ? 3 : 1
  const visible = expanded ? actions : recent.slice(-limit)
  const waiting = !!turn.requests?.length
  const progress = waiting ? 'Waiting for your response' : turn.currentStep || (!actions.some(unfinished) ? 'Working…' : '')
  return <div className="turn-activity">
    <div className="activity-heading">
      <Activity aria-hidden="true" /> Agent activity
      {actions.length > limit && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show less' : 'Show all (' + actions.length + ')'} <ChevronDown />
      </button>}
    </div>
    <ol aria-label="Agent actions" aria-live="polite">
      {visible.map((event, index) => <ActivityRow key={index} event={event} turn={turn} />)}
      {running && progress && <li data-state={waiting ? 'waiting' : 'running'}>
        {waiting ? <CircleAlert /> : <LoaderCircle />}<span>{progress}</span>
      </li>}
    </ol>
  </div>
}
