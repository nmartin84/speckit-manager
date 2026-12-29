import type { Feature } from './workspace.ts'

export function componentIndex(features: Feature[]) {
  const index = new Map<string, { name: string; features: Feature[] }>()
  for (const feature of features) {
    for (const name of feature.components ?? []) {
      const key = name.toLowerCase()
      const entry = index.get(key)
      if (entry) entry.features.push(feature)
      else index.set(key, { name, features: [feature] })
    }
  }
  return index
}
