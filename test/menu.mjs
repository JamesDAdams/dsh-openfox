/**
 * Menu test: the workflow list must paint each row's own colour.
 *
 * The popover loads `/workflows` from the host, so this test mounts the real
 * component in jsdom with a stubbed fetch that answers like the API does.
 * Run: node test/menu.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const vendor = createRequire(path.join(here, 'vendor', 'index.js'))
const { JSDOM } = vendor('jsdom')
const React = vendor('react')

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
})
const win = dom.window
globalThis.window = win
globalThis.document = win.document
Object.defineProperty(globalThis, 'navigator', { value: win.navigator, configurable: true })
globalThis.MouseEvent = win.MouseEvent
globalThis.Event = win.Event
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const { createRoot } = vendor('react-dom/client')
const { act } = React

const failures = []
let checks = 0
const check = (name, condition, detail) => {
  checks += 1
  if (!condition) failures.push(`${name}${detail === undefined ? '' : ` — ${detail}`}`)
}
const equal = (name, actual, expected) =>
  check(name, actual === expected, `attendu ${JSON.stringify(expected)}, reçu ${JSON.stringify(actual)}`)

// ── the API payload the menu reads ────────────────────────────────────────
const WORKFLOWS = {
  cwd: '/tmp/ws',
  diagnostics: [],
  workflows: [
    {
      id: 'build-verify',
      name: 'Build & Verify',
      description: 'Standard loop.',
      tier: 'bundled',
      color: '#3b82f6',
      steps: 3,
      stepTypes: '3 agent',
      entryStep: 'build',
      maxIterations: 12,
      parameters: [],
      file: '/tmp/ws/.dsh/workflows/build-verify.workflow.json',
    },
    {
      id: 'jira',
      name: 'Jira',
      description: 'Jira flow.',
      tier: 'project',
      // No colour of its own: the tier colour must be used.
      color: '',
      steps: 2,
      stepTypes: '2 user',
      entryStep: 'setup',
      maxIterations: 5,
      parameters: [],
      file: '/tmp/ws/.dsh/workflows/jira.workflow.json',
    },
  ],
}

// The client decodes answers with response.text(), like the host serves them.
const respond = (url) => {
  const body = String(url).includes('/workflows') ? WORKFLOWS : { ok: true, language: 'en' }
  return { ok: true, status: 200, text: async () => JSON.stringify(body) }
}

const debug = {}
win.__OPENFOX_DEBUG__ = debug
win.__ModuleLoader__ = { load: (spec) => { sandbox.spec = spec } }
const sandbox = {
  window: win,
  document: win.document,
  navigator: win.navigator,
  console,
  setTimeout,
  clearTimeout,
  fetch: async (url) => respond(url),
  requestAnimationFrame: (fn) => win.requestAnimationFrame(fn),
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(fs.readFileSync(path.join(root, 'client.js'), 'utf8'), sandbox, { filename: 'client.js' })
const plugin = sandbox.spec.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return vendor('react-dom')
  throw new Error(`unexpected module "${name}"`)
})
check('factory loaded', typeof plugin?.apply === 'function')

const { components } = debug
const container = win.document.getElementById('root')
const rootNode = createRoot(container)
await act(async () => {
  rootNode.render(
    React.createElement(components.Menu, {
      sessionId: 'menu-test',
      canProject: true,
      onClose: () => {},
      onManage: () => {},
    }),
  )
})
// The list is fetched on mount; let the promise chain settle.
await act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
})

const rows = [...container.querySelectorAll('.ofx-row')]
check('the menu lists the workflows', rows.length === WORKFLOWS.workflows.length, `found ${rows.length} rows`)

const dotIn = (row) => row?.querySelector('.ofx-row-dot')
const dotColour = (row) => {
  const dot = dotIn(row)
  if (dot === null || dot === undefined) return null
  // jsdom normalises inline colours to rgb().
  return dot.getAttribute('style') ?? ''
}

const declared = dotColour(rows[0])
check('a workflow with a colour gets a dot', dotIn(rows[0]) !== undefined && dotIn(rows[0]) !== null)
check('the dot uses the workflow colour', /#3b82f6|rgb\(59,\s*130,\s*246\)/i.test(declared ?? ''), declared ?? '')
const fallback = dotColour(rows[1])
check('a workflow without a colour still gets a dot', dotIn(rows[1]) !== undefined && dotIn(rows[1]) !== null)
check(
  'the dot falls back to the tier colour',
  /#22c55e|rgb\(34,\s*197,\s*94\)/i.test(fallback ?? ''),
  fallback ?? '',
)

// Commands are not workflows: no workflow colour dot there.
await act(async () => {
  const tab = [...container.querySelectorAll('button')].find((button) => /Commands|Commandes/.test(button.textContent ?? ''))
  tab?.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
check('command rows carry no workflow dot', container.querySelectorAll('.ofx-row-dot').length <= 1)

if (failures.length > 0) {
  console.error(`${failures.length} / ${checks} checks failed:`)
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  process.exit(1)
}
console.log(`${checks} menu checks passed`)
