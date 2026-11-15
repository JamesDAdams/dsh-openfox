import fs from 'node:fs'
import path from 'node:path'

/** Command ids are slugs: they become the file stem and the `/openfox run <id>` key. */
export const COMMAND_SLUG = /^[a-z0-9][a-z0-9-]*$/

/**
 * A stored "command" is a reusable prompt: the OpenFox Commands tab is a library of
 * prompt templates, one JSON file per command, stored per scope.
 */
export function commandDirectory(scope, { cwd, globalDir }) {
  return scope === 'project' ? path.join(cwd, '.openfox', 'commands') : globalDir
}

export function parseCommand(text) {
  let def
  try {
    def = JSON.parse(text)
  } catch (error) {
    return { error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (def === null || typeof def !== 'object' || Array.isArray(def)) return { error: 'the document is not an object' }
  if (typeof def.id !== 'string' || !COMMAND_SLUG.test(def.id)) return { error: 'id must match [a-z0-9-]' }
  if (typeof def.prompt !== 'string' || def.prompt.trim() === '') return { error: 'prompt must be a non-empty string' }
  return { def }
}

function readDirectory(directory, tier) {
  const found = []
  const diagnostics = []
  let names
  try {
    names = fs.readdirSync(directory)
  } catch {
    return { found, diagnostics }
  }

  for (const name of names) {
    if (!name.endsWith('.command.json')) continue
    const file = path.join(directory, name)
    let text
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch (error) {
      diagnostics.push(`${tier}:${name}: unreadable (${error instanceof Error ? error.message : String(error)})`)
      continue
    }
    const parsed = parseCommand(text)
    if (parsed.error !== undefined) {
      diagnostics.push(`${tier}:${name}: skipped — ${parsed.error}`)
      continue
    }
    found.push({ tier, file, def: parsed.def })
  }
  return { found, diagnostics }
}

/** Merge global < project by command id. */
export function collectCommands({ cwd, globalDir }) {
  const tiers = [readDirectory(globalDir, 'global'), readDirectory(path.join(cwd, '.openfox', 'commands'), 'project')]
  const merged = new Map()
  const diagnostics = []
  for (const tier of tiers) {
    diagnostics.push(...tier.diagnostics)
    for (const item of tier.found) merged.set(item.def.id, item)
  }

  const commands = [...merged.values()].sort((left, right) =>
    String(left.def.name ?? left.def.id).localeCompare(String(right.def.name ?? right.def.id)),
  )
  return { commands, diagnostics }
}

export function summarizeCommand(item) {
  return {
    id: String(item.def.id),
    name: String(item.def.name ?? item.def.id),
    description: String(item.def.description ?? ''),
    tier: item.tier,
    file: item.file,
  }
}

export function findCommand(collection, id) {
  const wanted = String(id ?? '').trim()
  return collection.commands.find((item) => item.def.id === wanted)
}
