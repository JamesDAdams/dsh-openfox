import fs from 'node:fs'
import path from 'node:path'

const EMPTY = () => ({ version: 1, metadata: {}, run: null })

export function safeName(value) {
  const slug = String(value ?? '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .slice(0, 120)
  return slug === '' ? 'default' : slug
}

/**
 * Per-session persistence for one project. A workflow run and its session
 * metadata live in a single JSON document so a resumed turn sees both.
 */
export class OpenfoxStore {
  constructor(directory) {
    this.directory = directory
  }

  file(sessionId) {
    return path.join(this.directory, `${safeName(sessionId)}.json`)
  }

  read(sessionId) {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file(sessionId), 'utf8'))
      const metadata = parsed?.metadata
      return {
        version: 1,
        metadata: metadata !== null && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {},
        run: parsed?.run ?? null,
      }
    } catch {
      return EMPTY()
    }
  }

  write(sessionId, state) {
    fs.mkdirSync(this.directory, { recursive: true })
    const target = this.file(sessionId)
    const temp = `${target}.${process.pid}.tmp`
    fs.writeFileSync(temp, JSON.stringify(state, null, 2), 'utf8')
    fs.renameSync(temp, target)
    return state
  }

  /** Read-modify-write in one call; the result is what was persisted. */
  update(sessionId, mutate) {
    const state = this.read(sessionId)
    const returned = mutate(state)
    this.write(sessionId, state)
    return returned
  }
}
