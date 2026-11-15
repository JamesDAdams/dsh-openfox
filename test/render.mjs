/**
 * Headless render test for the OpenFox client plugin.
 *
 * The editor components live inside the client factory, so this test:
 *  1. evaluates client.js in a VM with a `window.__ModuleLoader__` stub,
 *  2. calls the captured factory with the vendored React,
 *  3. server-renders the editor, the flow canvas and the properties panel,
 *  4. drives `apply()` with a fake ctx to cover slot registration + CSS.
 *
 * Run: node test/render.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { validateWorkflow } from '../lib/workflows.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const vendor = createRequire(path.join(here, 'vendor', 'index.js'))
const React = vendor('react')
const { renderToStaticMarkup } = vendor('react-dom/server')

const failures = []
let checks = 0

function check(name, condition, detail) {
  checks += 1
  if (condition) return
  failures.push(`${name}${detail === undefined ? '' : ` — ${detail}`}`)
}

function equal(name, actual, expected) {
  check(name, actual === expected, `attendu ${JSON.stringify(expected)}, reçu ${JSON.stringify(actual)}`)
}

// ── load the client plugin ────────────────────────────────────────────────
const appendedStyles = []
const debug = {}
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  navigator: { clipboard: { writeText: async () => {} } },
  fetch: async () => {
    throw new Error('network is disabled in the render test')
  },
  requestAnimationFrame: (fn) => setTimeout(fn, 0),
  document: {
    createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
    head: { appendChild: (tag) => appendedStyles.push(tag) },
  },
  window: {
    __OPENFOX_DEBUG__: debug,
    __ModuleLoader__: {
      load: (spec) => {
        sandbox.spec = spec
      },
    },
  },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(fs.readFileSync(path.join(root, 'client.js'), 'utf8'), sandbox, { filename: 'client.js' })

check('module loader captured the plugin', typeof sandbox.spec === 'object' && sandbox.spec !== null)
equal('plugin id', sandbox.spec.id, 'dsh-openfox')

const plugin = sandbox.spec.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return { createPortal: (element) => element }
  throw new Error(`unexpected module "${name}"`)
})

check('factory returns apply', typeof plugin?.apply === 'function')
const { components, pure } = debug.components === undefined ? {} : debug
check('debug hook exposed components', components !== undefined && pure !== undefined)

// ── pure helpers ──────────────────────────────────────────────────────────
const definition = JSON.parse(fs.readFileSync(path.join(root, 'workflows', 'default.workflow.json'), 'utf8'))
const normalized = pure.normalizeDefinition(definition)
const layout = pure.layoutWorkflow(normalized)

check('layout covers every step', Object.keys(layout.positions).length === definition.steps.length)
equal('entry step sits at depth 0', layout.depth.work_location, 0)
check('verifier is below build', layout.positions.verify.y > layout.positions.build.y)
check('start pill is above the entry', layout.start.y + 34 <= layout.positions.work_location.y)
check(
  'done pill is below every block',
  layout.done.y >= Math.max(...Object.values(layout.positions).map((position) => position.y)) + 62,
)
check('canvas is sized for the graph', layout.size.width >= 560 && layout.size.height > layout.done.y)

equal('label: always', pure.conditionLabel({ type: 'always' }), 'always')
equal('label: step result', pure.conditionLabel({ type: 'step_result', result: 'run tests' }), 'result = "run tests"')
equal(
  'label: metadata in',
  pure.conditionLabel({ type: 'metadata_all_in', key: 'criteria', field: 'status', values: ['completed', 'passed'] }),
  'criteria.status ∈ {completed, passed}',
)
equal('label: sub-group gate', pure.conditionLabel({ type: 'always' }, { subGroup: 'build' }), 'always · build')

const document = pure.buildDocument(normalized)
equal('document keeps the id', document.metadata.id, 'default')
equal('document keeps every step', document.steps.length, definition.steps.length)
check('document carries positions', typeof document.layout?.nodes === 'object')
equal(
  'transitions survive serialization',
  document.steps.find((step) => step.id === 'work_location').transitions.length,
  2,
)
equal('the engine accepts the editor output', validateWorkflow(document), undefined)

check(
  'defaults maxIterations',
  pure.buildDocument({ metadata: { id: 'mini' }, steps: [{ id: 'a', transitions: [] }], entryStep: 'a' }).settings
    .maxIterations === 40,
)
for (const [name, draft] of [
  ['rejects a non-slug id', { metadata: { id: 'Bad Id' }, steps: [{ id: 'a' }], entryStep: 'a' }],
  ['rejects a dangling transition', { metadata: { id: 'ok' }, steps: [{ id: 'a', transitions: [{ goto: 'nope' }] }], entryStep: 'a' }],
  ['rejects an empty workflow', { metadata: { id: 'ok' }, steps: [], entryStep: 'a' }],
  ['rejects a missing entry step', { metadata: { id: 'ok' }, steps: [{ id: 'a' }], entryStep: 'b' }],
]) {
  let threw = false
  try {
    pure.buildDocument(draft)
  } catch {
    threw = true
  }
  check(name, threw)
}

// ── editor render ─────────────────────────────────────────────────────────
const noop = () => {}
const actions = {
  setStep: noop,
  setEntry: noop,
  renameStep: noop,
  removeStep: noop,
  addTransition: noop,
  removeTransition: noop,
  setTransition: noop,
}

const editorHtml = renderToStaticMarkup(
  React.createElement(components.WorkflowEditor, {
    sessionId: 'render-test',
    initial: { id: 'default', scope: 'global', definition, canProject: true },
    onDone: noop,
    onCancel: noop,
  }),
)

check('editor renders the workflow name', editorHtml.includes('Build &amp; Verify'))
equal('editor renders one block per step', (editorHtml.match(/class="ofx-node[ "]/g) ?? []).length, definition.steps.length)
equal(
  'editor renders one label per transition',
  (editorHtml.match(/ofx-edge-label/g) ?? []).length,
  definition.steps.reduce((total, step) => total + step.transitions.length, 0),
)
check('editor renders the start pill', editorHtml.includes('>Start<'))
check('editor renders the done pill', editorHtml.includes('>Done<'))
check('editor renders add step', editorHtml.includes('+ Add Step'))
check('editor renders the properties pane', editorHtml.includes('>Properties<'))
check('editor renders the parameters header', editorHtml.includes('PARAMETERS (0)'))
check('editor renders the footer', editorHtml.includes('Save &amp; Close'))
check('editor renders an entry badge', editorHtml.includes('ENTRY'))
check('editor renders the project scope option', editorHtml.includes('Project — .openfox/workflows'))
check('editor paints a marker per edge colour', editorHtml.includes('<marker'))

const stepHtml = renderToStaticMarkup(
  React.createElement(components.PropertiesPanel, {
    def: normalized,
    selection: { kind: 'step', id: 'verify' },
    actions,
  }),
)
check('step panel: sub-agent type', stepHtml.includes('Sub-Agent Type'))
check('step panel: prompt field', stepHtml.includes('Prompt'))
check('step panel: variable chip', stepHtml.includes('{{criteriaList}}'))
check('step panel: transitions header', stepHtml.includes('Transitions (2)'))
check('step panel: entry affordance', stepHtml.includes('Set as entry'))
check('step panel: delete', stepHtml.includes('>Delete<'))
check('step panel: transition summary', stepHtml.includes('criteria.status = &quot;passed&quot;'))

const agentHtml = renderToStaticMarkup(
  React.createElement(components.PropertiesPanel, {
    def: normalized,
    selection: { kind: 'step', id: 'build' },
    actions,
  }),
)
check('agent panel: agent field', agentHtml.includes('Agent'))
check('agent panel: nudge prompt', agentHtml.includes('Nudge prompt'))

const edgeHtml = renderToStaticMarkup(
  React.createElement(components.PropertiesPanel, {
    def: normalized,
    selection: { kind: 'edge', id: 'work_location', index: 0 },
    actions,
  }),
)
check('edge panel: header', edgeHtml.includes('>Transition<'))
check('edge panel: condition type list', edgeHtml.includes('every entry matches'))
check('edge panel: goto', edgeHtml.includes('Aller à'))
check('edge panel: delete', edgeHtml.includes('Supprimer la transition'))

const emptyHtml = renderToStaticMarkup(
  React.createElement(components.PropertiesPanel, { def: normalized, selection: null, actions }),
)
check('empty panel: hint', emptyHtml.includes('Glisse depuis le port du bas'))

const canvasHtml = renderToStaticMarkup(
  React.createElement(components.FlowCanvas, {
    def: normalized,
    selection: { kind: 'edge', id: 'verify', index: 0 },
    onSelect: noop,
    onMove: noop,
    onConnect: noop,
  }),
)
check('canvas: start edge path', canvasHtml.includes('stroke-opacity="0.5"'))
check('canvas: dashed back edge', canvasHtml.includes('stroke-dasharray="6 5"'))
check('canvas: selected edge label', canvasHtml.includes('ofx-edge-label is-selected'))

const menuHtml = renderToStaticMarkup(
  React.createElement(components.Menu, { sessionId: 'render-test', canProject: true, onClose: noop, onManage: noop }),
)
check('menu: loads', menuHtml.includes('Chargement…'))
check('menu: footer', menuHtml.includes('Gérer les workflows'))

// The bar is ambient: with no fetched state it renders nothing at all.
const barHtml = renderToStaticMarkup(React.createElement(components.WorkflowBar, { sessionId: 'render-test' }))
equal('bar renders nothing before its first fetch', barHtml, '')

// ── apply() ───────────────────────────────────────────────────────────────
const injections = []
const registered = []
plugin.apply({
  effect: (fn) => {
    const dispose = fn()
    return typeof dispose === 'function' ? dispose : noop
  },
  slots: {
    inject: (name, fn) => {
      injections.push(name)
      fn()
    },
    register: (meta, component) => {
      registered.push({ meta, component })
      return noop
    },
  },
})
equal('apply registers in the composer slot', injections[0], 'conversation.input.right')
equal('apply registers the trigger', registered[0]?.meta?.id, 'openfox-menu')
check('apply registers a component', typeof registered[0]?.component === 'function')
equal('apply registers the workflow bar above the composer', injections[1], 'conversation.input.dock')
equal('apply registers the bar', registered[1]?.meta?.id, 'openfox-workflow-bar')
check('the bar is a component', typeof registered[1]?.component === 'function')
check('apply injects the stylesheet', appendedStyles.length === 1 && appendedStyles[0].textContent.includes('.ofx-node'))
check('stylesheet styles the flow canvas', appendedStyles[0].textContent.includes('.ofx-canvas'))
check('stylesheet styles the properties pane', appendedStyles[0].textContent.includes('.ofx-props'))
check('stylesheet styles the workflow bar', appendedStyles[0].textContent.includes('.ofx-dock'))

// ── report ────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`${failures.length} / ${checks} checks failed:`)
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  process.exit(1)
}
console.log(`${checks} render checks passed`)
