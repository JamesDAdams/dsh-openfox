/** Structured session data, mirroring OpenFox's `session_metadata` contract. */
export const SCHEMAS = {
  criteria: {
    description: 'Acceptance criteria that drive workflow transitions',
    fields: {
      id: 'string (auto-generated; numeric ids are accepted and normalised)',
      description: 'string — what needs to be done and how to verify it',
      status: 'pending | completed | passed | failed',
    },
  },
  todos: {
    description: 'Task tracking items for the builder',
    fields: {
      id: 'string (auto-generated)',
      description: 'string — task description',
      status: 'pending | in_progress | completed',
    },
  },
  review_findings: {
    description: 'Code review findings, opened by a reviewer and closed by the builder',
    fields: {
      id: 'string (auto-generated)',
      description: 'string — finding description',
      status: 'open | resolved | dismissed',
      severity: 'minor | major | critical (optional)',
    },
  },
}

const STATUS_MARKER = {
  passed: 'PASSED',
  completed: 'NEEDS VERIFICATION',
  failed: 'FAILED',
  pending: 'NOT COMPLETED',
}

export function normalizeId(id) {
  if (typeof id === 'number' && Number.isFinite(id)) return String(id)
  if (typeof id !== 'string') return undefined
  // Models quote ids as `#3` in replies; the list they read shows that marker.
  const trimmed = id.trim().replace(/^#+/, '')
  return trimmed === '' ? undefined : trimmed
}

export function entriesOf(state, key) {
  const list = state?.metadata?.[key]
  return Array.isArray(list) ? list : []
}

export function addEntry(state, key, { description, status, id, severity }) {
  const current = entriesOf(state, key)
  const requested = normalizeId(id)
  const newEntry = {
    id: requested ?? String(current.length + 1),
    description: String(description ?? ''),
    status: String(status ?? 'pending'),
  }
  if (severity !== undefined && severity !== '') newEntry.severity = String(severity)
  const updated = [...current, newEntry]
  state.metadata = { ...(state.metadata ?? {}), [key]: updated }
  return { entry: newEntry, total: updated.length }
}

export function updateEntry(state, key, id, patch) {
  const current = entriesOf(state, key)
  const target = normalizeId(id)
  const index = current.findIndex((entry) => String(entry?.id) === target)
  if (index === -1) return undefined
  const updated = current.map((entry, position) => {
    if (position !== index) return entry
    const next = { ...entry }
    if (patch.description !== undefined) next.description = String(patch.description)
    if (patch.status !== undefined) next.status = String(patch.status)
    if (patch.severity !== undefined) next.severity = String(patch.severity)
    return next
  })
  state.metadata = { ...(state.metadata ?? {}), [key]: updated }
  return updated[index]
}

export function removeEntry(state, key, id) {
  const current = entriesOf(state, key)
  const target = normalizeId(id)
  const updated = current.filter((entry) => String(entry?.id) !== target)
  if (updated.length === current.length) return false
  state.metadata = { ...(state.metadata ?? {}), [key]: updated }
  return true
}

export function replaceEntries(state, key, list) {
  state.metadata = { ...(state.metadata ?? {}), [key]: list }
}

/** `{{criteriaList}}` — one line per criterion with its OpenFox status marker. */
export function criteriaList(state) {
  const list = entriesOf(state, 'criteria')
  if (list.length === 0) return '(no acceptance criteria defined yet)'
  return list
    .map((entry) => {
      const marker = STATUS_MARKER[String(entry?.status ?? 'pending')] ?? String(entry?.status ?? 'pending').toUpperCase()
      const reason = entry?.reason ? ` — ${entry.reason}` : ''
      return `- #${entry?.id}: [${marker}] ${entry?.description ?? ''}${reason}`
    })
    .join('\n')
}

export function criteriaStats(state) {
  const list = entriesOf(state, 'criteria')
  const pending = list.filter((entry) => {
    const status = String(entry?.status ?? 'pending')
    return status !== 'passed'
  })
  return { count: list.length, pendingCount: pending.length }
}

export function schemaText(key) {
  const schema = SCHEMAS[key]
  if (schema === undefined) {
    return `No schema is declared for key "${String(key)}". Items always carry id, description and status.`
  }
  const fields = Object.entries(schema.fields)
    .map(([field, type]) => `  ${field}: ${type}`)
    .join('\n')
  return `key: ${key}\ndescription: ${schema.description}\nfields:\n${fields}`
}

export function knownKeys() {
  return Object.keys(SCHEMAS)
}
