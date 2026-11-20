import fs from 'node:fs'
import path from 'node:path'

export function validateWorkflow(def) {
  if (def === null || typeof def !== 'object' || Array.isArray(def)) return 'the document is not an object'
  const id = def?.metadata?.id
  if (typeof id !== 'string' || id.trim() === '') return 'missing metadata.id'
  if (!Array.isArray(def.steps) || def.steps.length === 0) return 'steps must be a non-empty array'
  if (typeof def.entryStep !== 'string' || def.entryStep === '') return 'missing entryStep'
  const ids = new Set()
  for (const step of def.steps) {
    if (step === null || typeof step !== 'object') return 'a step is not an object'
    if (typeof step.id !== 'string' || step.id === '') return 'a step is missing its id'
    if (ids.has(step.id)) return `duplicate step id "${step.id}"`
    ids.add(step.id)
    if (!Array.isArray(step.transitions)) return `step "${step.id}" has no transitions array`
  }
  const known = new Set(['agent', 'sub_agent', 'shell', 'user', 'parallel'])
  for (const step of def.steps) {
    if (!known.has(step.type)) return `step "${step.id}" has unknown type "${String(step.type)}"`
  }
  if (!ids.has(def.entryStep)) return `entryStep "${def.entryStep}" does not name a step`
  return undefined
}

export function parseWorkflow(text) {
  let def
  try {
    def = JSON.parse(text)
  } catch (error) {
    return { error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}` }
  }
  const problem = validateWorkflow(def)
  return problem === undefined ? { def } : { error: problem }
}

export function summarize(def) {
  const steps = Array.isArray(def?.steps) ? def.steps : []
  const counts = {}
  for (const step of steps) counts[step?.type] = (counts[step?.type] ?? 0) + 1
  const types = Object.entries(counts)
    .map(([type, count]) => `${count} ${type}`)
    .join(', ')
  return {
    id: String(def?.metadata?.id ?? ''),
    name: String(def?.metadata?.name ?? def?.metadata?.id ?? ''),
    description: String(def?.metadata?.description ?? ''),
    // Carried so the list can paint the workflow's own colour instead of the tier's.
    color: String(def?.metadata?.color ?? ''),
    version: String(def?.metadata?.version ?? ''),
    entryStep: String(def?.entryStep ?? ''),
    steps: steps.length,
    stepTypes: types,
    parameters: Array.isArray(def?.metadata?.parameters) ? def.metadata.parameters : [],
    maxIterations: Number(def?.settings?.maxIterations) || 50,
  }
}

function readDirectory(directory, tier) {
  const found = []
  const diagnostics = []
  if (typeof directory !== 'string' || directory === '') return { found, diagnostics }

  let names
  try {
    names = fs.readdirSync(directory)
  } catch {
    return { found, diagnostics }
  }

  for (const name of names) {
    if (!name.endsWith('.workflow.json')) continue
    const file = path.join(directory, name)
    let text
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch (error) {
      diagnostics.push(`${tier}:${name}: unreadable (${error instanceof Error ? error.message : String(error)})`)
      continue
    }
    const parsed = parseWorkflow(text)
    if (parsed.error !== undefined) {
      diagnostics.push(`${tier}:${name}: skipped — ${parsed.error}`)
      continue
    }
    found.push({ tier, file, def: parsed.def })
  }
  return { found, diagnostics }
}

/**
 * Merge the three OpenFox tiers by `metadata.id`, lowest first:
 * bundled < user < project. A higher tier replaces the whole workflow.
 */
export function collectWorkflows({ cwd, userDir, bundledDir, includeBundled = true, includeProject = true }) {
  const tiers = []
  if (includeBundled) tiers.push(readDirectory(bundledDir, 'bundled'))
  tiers.push(readDirectory(userDir, 'user'))
  if (includeProject) tiers.push(readDirectory(path.join(cwd, '.dsh', 'workflows'), 'project'))

  const merged = new Map()
  const diagnostics = []
  for (const tier of tiers) {
    diagnostics.push(...tier.diagnostics)
    for (const item of tier.found) merged.set(item.def.metadata.id, item)
  }

  const workflows = [...merged.values()].sort((left, right) =>
    String(left.def?.metadata?.name ?? left.def?.metadata?.id ?? '').localeCompare(
      String(right.def?.metadata?.name ?? right.def?.metadata?.id ?? ''),
    ),
  )
  return { workflows, diagnostics }
}

export function findWorkflow(collection, id) {
  const wanted = String(id ?? '').trim()
  return collection.workflows.find((item) => item.def.metadata.id === wanted)
}

export function stepById(def, id) {
  return (def?.steps ?? []).find((step) => step.id === id)
}
