// Keep line terminators so changes to the final newline and CRLF are visible.
export function revisionDiff(previous: string, current: string) {
  const lines = (text: string) => text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []
  const a = lines(previous), b = lines(current)
  let first = 0, endA = a.length, endB = b.length
  while (first < endA && first < endB && a[first] === b[first]) first++
  while (endA > first && endB > first && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
  const rows: { kind: 'added' | 'removed' | 'context'; text: string }[] = []
  function append(kind: typeof rows[number]['kind'], line: string) {
    const prefix = { added: '+ ', removed: '− ', context: '  ' }[kind]
    const display = prefix + line.replace(/[\r\n]+$/, '') +
      (line.endsWith('\r\n') ? ' ␍' : !/[\r\n]$/.test(line) ? ' ⟨no final newline⟩' : '') + '\n'
    const last = rows.at(-1)
    if (last?.kind === kind) last.text += display
    else rows.push({ kind, text: display })
  }
  for (let i = Math.max(0, first - 3); i < first; i++) append('context', a[i])
  const height = endA - first, width = endB - first
  // For large rewrites show the changed block in full with bounded memory.
  if ((height + 1) * (width + 1) > 1_000_000) {
    for (let i = first; i < endA; i++) append('removed', a[i])
    for (let j = first; j < endB; j++) append('added', b[j])
  } else {
    const stride = width + 1, lengths = new Uint32Array((height + 1) * stride)
    for (let i = height - 1; i >= 0; i--) for (let j = width - 1; j >= 0; j--) {
      const k = i * stride + j
      lengths[k] = a[first+i] === b[first+j] ? 1 + lengths[k+stride+1] : Math.max(lengths[k+stride], lengths[k+1])
    }
    let i = 0, j = 0
    while (i < height || j < width) {
      const k = i * stride + j
      if (i < height && j < width && a[first+i] === b[first+j]) { append('context', a[first+i++]); j++ }
      else if (i < height && (j === width || lengths[k+stride] >= lengths[k+1])) append('removed', a[first+i++])
      else append('added', b[first+j++])
    }
  }
  for (let i = endA; i < Math.min(a.length, endA+3); i++) append('context', a[i])
  return rows
}
