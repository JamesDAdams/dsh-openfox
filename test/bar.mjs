/**
 * WorkflowBar test: the launch button above the composer, and the user-gate buttons.
 *
 * Mounts the real component in jsdom with a stubbed fetch, so the whole
 * click → POST → refresh cycle is exercised.
 * Run: node test/bar.mjs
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

// ── stub fetch: /session answers with `state`, the POSTs record and mutate it ──
const state = { criteria: [], run: null, launcher: { id: 'default', name: 'Build & Verify', color: '#3b82f6' } }
const calls = []
let offline = false

const respond = (payload) => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify(payload),
  json: async () => payload,
})

const fetchStub = async (url, options = {}) => {
  const target = String(url)
  calls.push({ url: target, method: options.method ?? 'GET', body: options.body === undefined ? null : JSON.parse(options.body) })
  if (offline) throw new Error('network down')
  if (target.includes('/api/dsh-openfox/session')) return respond({ ok: true, ...state })
  if (target.includes('/api/dsh-openfox/start')) {
    state.run = {
      action: 'agent',
      status: 'running',
      workflow: { id: 'default', name: 'Build & Verify', color: '#3b82f6' },
      step: { id: 'build', name: 'Implement', type: 'agent' },
      choices: [],
      progress: { iterations: 0, maxIterations: 12, criteria: { count: 1, pendingCount: 1 } },
      reason: '',
    }
    return respond({ ok: true, run: state.run })
  }
  if (target.includes('/api/dsh-openfox/step')) {
    state.run = {
      action: 'user',
      status: 'running',
      workflow: { id: 'default', name: 'Build & Verify', color: '#3b82f6' },
      step: { id: 'work_location', name: 'Where to work', type: 'user' },
      choices: [],
      progress: { iterations: 1, maxIterations: 12, criteria: { count: 1, pendingCount: 1 } },
      reason: '',
    }
    return respond({ ok: true, run: state.run })
  }
  if (target.includes('/api/dsh-openfox/abort')) {
    state.run = null
    return respond({ ok: true, run: null })
  }
  throw new Error(`unexpected request ${target}`)
}

// ── load the plugin with jsdom as its own window ──────────────────────────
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
  requestAnimationFrame: (fn) => win.requestAnimationFrame(fn),
  fetch: fetchStub,
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(fs.readFileSync(path.join(root, 'client.js'), 'utf8'), sandbox, { filename: 'client.js' })
sandbox.spec.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return { createPortal: (element) => element }
  throw new Error(`unexpected module "${name}"`)
})

// The launch action is user-facing copy: pin French so the assertions below
// also cover a translated label, independent of the machine's language.
debug.i18n.setLanguage('fr')

const container = win.document.getElementById('root')
const reactRoot = createRoot(container)
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })

const bar = () => container.querySelector('.ofx-dock')
const buttons = () => [...container.querySelectorAll('.ofx-dock button')]
const buttonByText = (text) => buttons().find((button) => button.textContent.includes(text))

await act(async () => {
  reactRoot.render(React.createElement(debug.components.WorkflowBar, { sessionId: 'session-1' }))
})
await settle()

// 1. No criteria, no run: the bar stays invisible.
equal('no criteria and no run renders nothing', bar(), null)

// 2. Criteria in the todo, no run: OpenFox's launch button appears.
state.criteria = [{ id: 'c1', description: 'space must be reached', status: 'completed' }]
await act(async () => { win.dispatchEvent(new win.Event('focus')) })
await settle()
check('criteria reveal the launch button', bar() !== null)
check('the launch button names the workflow', (buttonByText('Lancer')?.textContent ?? '').includes('Build & Verify'))

const before = calls.length
await act(async () => {
  buttonByText('Lancer').dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
await settle()
const startCall = calls.slice(before).find((call) => call.url.includes('/start'))
check('clicking launches the workflow', startCall !== undefined)
equal('launch posts the workflow id', startCall?.body?.id, 'default')
equal('launch posts the session', startCall?.body?.session, 'session-1')

// 3. The run is now active: the bar shows the workflow and the step, no gate buttons.
check('an active run shows the workflow name', (bar()?.textContent ?? '').includes('Build & Verify'))
check('an active run shows the step', (bar()?.textContent ?? '').includes('Implement'))
check('an active run offers no gate choice', buttonByText('Lancer') === undefined)
check('an active run offers exit', buttonByText('✕') !== undefined)

// 4. A user gate renders one button per transition result.
state.run = {
  action: 'user',
  status: 'running',
  workflow: { id: 'default', name: 'Build & Verify', color: '#3b82f6' },
  step: { id: 'work_location', name: 'Where to work', type: 'user' },
  choices: [
    { id: 'Work in current workspace', label: 'Work in current workspace' },
    { id: 'Start a new workspace', label: 'Start a new workspace' },
  ],
  progress: { iterations: 1, maxIterations: 12, criteria: { count: 1, pendingCount: 1 } },
  reason: '',
}
await act(async () => { win.dispatchEvent(new win.Event('focus')) })
await settle()
check('the gate shows one button per choice', buttonByText('Work in current workspace') !== undefined)
check('the gate shows the second choice', buttonByText('Start a new workspace') !== undefined)

const mark = calls.length
await act(async () => {
  buttonByText('Start a new workspace').dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
await settle()
const stepCall = calls.slice(mark).find((call) => call.url.includes('/step'))
check('the gate button posts the chosen result', stepCall !== undefined)
equal('the gate posts the step result', stepCall?.body?.result, 'Start a new workspace')

// 5. Exit aborts the run and the bar disappears once no criteria remain.
state.criteria = []
state.run = {
  action: 'agent',
  status: 'running',
  workflow: { id: 'default', name: 'Build & Verify', color: '#3b82f6' },
  step: { id: 'build', name: 'Implement', type: 'agent' },
  choices: [],
  progress: null,
  reason: '',
}
await act(async () => { win.dispatchEvent(new win.Event('focus')) })
await settle()
const exitMark = calls.length
await act(async () => {
  buttonByText('✕').dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
await settle()
check('exit posts to the abort route', calls.slice(exitMark).some((call) => call.url.includes('/abort')))
equal('the bar disappears after the run ends', bar(), null)

// 6. A failing backend must never break the composer.
state.criteria = [{ id: 'c1', description: 'x', status: 'pending' }]
offline = true
await act(async () => { win.dispatchEvent(new win.Event('focus')) })
await settle()
equal('an unreachable backend hides the bar', bar(), null)
offline = false

// 7. A planner session can still launch: the host forces the builder preset.
state.readOnly = true
state.message = 'Cette session tourne avec le preset « OpenFox planner ».'
state.run = null
state.criteria = [{ id: 'c1', description: 'x', status: 'pending' }]
await act(async () => { win.dispatchEvent(new win.Event('focus')) })
await settle()
check('a planner session still offers the launch button', buttonByText('Lancer') !== undefined)
const beforeForced = calls.length
await act(async () => {
  buttonByText('Lancer').dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
await settle()
check(
  'launching from a planner session posts the start',
  calls.slice(beforeForced).some((call) => call.url.includes('/start')),
)
state.readOnly = false
state.message = ''

// 8. The dock slot does not guarantee the session id: the composer trigger provides it.
state.criteria = [{ id: 'c1', description: 'x', status: 'pending' }]
state.run = null
const dockContainer = win.document.createElement('div')
win.document.body.appendChild(dockContainer)
const dockRoot = createRoot(dockContainer)
await act(async () => {
  dockRoot.render(React.createElement(debug.components.WorkflowBar, {}))
})
await settle()
check('a bar without a session prop still renders', dockContainer.querySelector('.ofx-dock') !== null)
check(
  'it polls the remembered session',
  calls.some((call) => call.url.includes('/session') && call.url.includes('session=session-1')),
)
await act(async () => { dockRoot.unmount() })

await act(async () => { reactRoot.unmount() })

if (failures.length > 0) {
  console.error(`${failures.length} / ${checks} checks failed:`)
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  process.exit(1)
}
console.log(`${checks} workflow-bar checks passed`)
