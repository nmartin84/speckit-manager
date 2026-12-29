import { useCallback, useEffect, useState } from 'react'
import { taskFileFor, taskLinks, type TaskLink } from '../shared/task-threads'
import type { Feature } from '../shared/workspace'
import { api, projectApi, type DocumentVersion } from './api'

export type TaskThreads = ReturnType<typeof useTaskThreads>

export function useTaskThreads(project: string, feature: Feature | undefined, displayed: string | undefined,
  openDocument: (path: string) => void) {
  const file = taskFileFor(feature)
  const [selected, setPin] = useState<string>()
  const [suggestedStage, setSuggestedStage] = useState<string>()
  const [jump, setJump] = useState<{ file: string; id: string }>()
  const [index, setIndex] = useState<{ file: string; tasks: TaskLink[] }>()
  const publish = useCallback((file: string, tasks: TaskLink[]) => setIndex({ file, tasks }), [])
  const tasks = file && index?.file === file ? index.tasks : []
  // The mounted reader publishes its saved version. Only poll separately when
  // a discussion stays pinned while the reader is showing another document.
  const backgroundFile = selected && file !== displayed ? file : undefined
  useEffect(() => {
    if (!backgroundFile) return
    let alive = true, revision = ''
    let timer: ReturnType<typeof setTimeout>
    async function refresh(path: string) {
      try {
        const disk = await api<DocumentVersion>(projectApi(project) + '/document?path=' + encodeURIComponent(path))
        if (alive && disk.revision !== revision) {
          publish(path, taskLinks(disk.content))
          revision = disk.revision
        }
      } catch {
        if (alive) { publish(path, []); revision = '' }
      }
      if (alive) timer = setTimeout(() => refresh(path), 4000)
    }
    void refresh(backgroundFile)
    return () => { alive = false; clearTimeout(timer) }
  }, [backgroundFile, project, publish])
  function locate(id: string) {
    if (!file) return
    setJump({ file, id })
    openDocument(file)
  }
  return { file, tasks, selected, suggestedStage, setSuggestedStage,
    loading: !!file && index?.file !== file, setPin, publish, locate, jump, setJump }
}
