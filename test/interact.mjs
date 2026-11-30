/**
 * Interaction test for the OpenFox visual workflow editor.
 *
 * Mounts the real client components in jsdom and drives them the way a user
 * does: select a block, drag it, connect from a port, add a step, edit a prompt.
 * Run: node test/interact.mjs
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

// react-dom probes `document` at module load, so it must come after the globals.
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

// The canvas reports block heights with a ResizeObserver. jsdom has none and no
// layout engine, so the test supplies one and drives it by hand: that is how a
// browser announces the height a full description needs.
const layoutObservers = []
class TestResizeObserver {
  constructor(callback) {
    this.callback = callback
    this.targets = new Set()
    layoutObservers.push(this)
  }

  observe(target) {
    this.targets.add(target)
  }

  unobserve(target) {
    this.targets.delete(target)
  }

  disconnect() {
    this.targets.clear()
  }
}

// Report measured heights for the blocks of one canvas, the way a browser would
// after the text reflowed.
const reportBlockHeights = async (host, heights) => {
  await act(async () => {
    for (const observer of layoutObservers) {
      const entries = []
      for (const [id, height] of Object.entries(heights)) {
        for (const target of observer.targets) {
          if (host.contains(target) && target.dataset.ofxStep === id) {
            entries.push({ target, borderBoxSize: [{ blockSize: height }] })
          }
        }
      }
      if (entries.length > 0) observer.callback(entries)
    }
  })
}

// ── load the plugin with jsdom as its own window ──────────────────────────
const debug = {}
win.__OPENFOX_DEBUG__ = debug
win.__ModuleLoader__ = {
  load: (spec) => {
    sandbox.spec = spec
  },
}
const sandbox = {
  window: win,
  document: win.document,
  navigator: win.navigator,
  console,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: (fn) => win.requestAnimationFrame(fn),
  ResizeObserver: TestResizeObserver,
  fetch: async () => {
    throw new Error('network is disabled in the interaction test')
  },
}
sandbox.globalThis = sandbox
vm.createContext(sandbox)
vm.runInContext(fs.readFileSync(path.join(root, 'client.js'), 'utf8'), sandbox, { filename: 'client.js' })
const plugin = sandbox.spec.factory((name) => {
  if (name === 'react') return React
  if (name === 'react-dom') return { createPortal: (element) => element }
  throw new Error(`unexpected module "${name}"`)
})
check('factory loaded', typeof plugin?.apply === 'function')

const { components } = debug
const definition = JSON.parse(fs.readFileSync(path.join(root, 'workflows', 'default.workflow.json'), 'utf8'))
const initial = { id: 'default', scope: 'global', definition, canProject: true }

const container = win.document.getElementById('root')
const rootNode = createRoot(container)
let saved = null
await act(async () => {
  rootNode.render(
    React.createElement(
      React.Fragment,
      null,
      React.createElement(components.WorkflowEditor, {
        sessionId: 'interact',
        initial,
        onDone: () => {
          saved = 'done'
        },
        onCancel: () => {
          saved = 'cancel'
        },
      }),
      // The bubble lives at the plugin root in the real app; mount it here too.
      React.createElement(debug.pure.TipLayer, null),
    ),
  )
})

const nodes = () => [...container.querySelectorAll('.ofx-node')]
const nodeByName = (name) =>
  nodes().find((node) => node.querySelector('.ofx-node-name')?.textContent === name)

equal('every step is drawn', nodes().length, definition.steps.length)
check('start pill drawn', container.textContent.includes('Start'))
check('done pill drawn', container.textContent.includes('Done'))

// ── selecting a block opens its properties ────────────────────────────────
const verifier = nodeByName('Verifier')
check('verifier block found', verifier !== undefined)
await act(async () => {
  verifier.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, clientX: 400, clientY: 400 }))
  win.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }))
})
const nameInput = () => container.querySelector('.ofx-props-body input')
equal('properties show the selected step', nameInput()?.value, 'Verifier')
check('properties show the prompt', container.querySelector('.ofx-textarea.is-mid') !== null)
check('properties show the entry affordance', container.textContent.includes('Set as entry'))

// ── dragging a block persists a position ──────────────────────────────────
const route = nodeByName('Where to work')
const before = { x: parseFloat(route.style.left), y: parseFloat(route.style.top) }
await act(async () => {
  route.dispatchEvent(
    new win.MouseEvent('mousedown', { bubbles: true, clientX: before.x + 20, clientY: before.y + 20 }),
  )
})
await act(async () => {
  win.dispatchEvent(new win.MouseEvent('mousemove', { bubbles: true, clientX: before.x + 130, clientY: before.y + 90 }))
})
await act(async () => {
  win.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }))
})
const after = nodeByName('Where to work')
check('dragging moves the block', parseFloat(after.style.left) > before.x, `${before.x} → ${after.style.left}`)
check('dragging keeps it below the start row', parseFloat(after.style.top) >= 84)

// ── a port drag creates a transition ──────────────────────────────────────
const summarise = nodeByName('Summarize')
const summarisePosition = { x: parseFloat(summarise.style.left), y: parseFloat(summarise.style.top) }
const outPort = route.querySelector('.ofx-port.is-out')
check('out port exists', outPort !== null)
await act(async () => {
  outPort.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, clientX: before.x + 40, clientY: before.y }))
})
await act(async () => {
  win.dispatchEvent(
    new win.MouseEvent('mousemove', {
      bubbles: true,
      clientX: summarisePosition.x + 40,
      clientY: summarisePosition.y + 20,
    }),
  )
})
await act(async () => {
  win.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }))
})
const routePanel = () => container.querySelector('.ofx-props-body')
check(
  'port drag appends a transition',
  (container.textContent.match(/Transitions \((\d+)\)/g) ?? []).includes('Transitions (3)'),
  container.textContent.match(/Transitions \((\d+)\)/g)?.join(' | '),
)
check('route panel still open', routePanel() !== null)

// ── editing a prompt updates the textarea ─────────────────────────────────
await act(async () => {
  const target = nodeByName('Verifier')
  target.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, clientX: 500, clientY: 500 }))
  win.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }))
})
const promptArea = container.querySelector('.ofx-textarea.is-mid')
check('prompt textarea present for a sub-agent step', promptArea !== null)
const promptValue = 'Condensed prompt'
await act(async () => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(promptArea), 'value').set
  setter.call(promptArea, promptValue)
  promptArea.dispatchEvent(new win.Event('input', { bubbles: true }))
})
equal('prompt edits are controlled', container.querySelector('.ofx-textarea.is-mid')?.value, promptValue)

// ── inserting a template chip ─────────────────────────────────────────────
const chip = [...container.querySelectorAll('.ofx-chip')].find((entry) => entry.textContent === '{{criteriaList}}')
check('variable chip present', chip !== undefined)
await act(async () => {
  chip.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
check(
  'chip appends the variable',
  container.querySelector('.ofx-textarea.is-mid')?.value.includes('{{criteriaList}}'),
  container.querySelector('.ofx-textarea.is-mid')?.value,
)

// ── adding a step ─────────────────────────────────────────────────────────
// The new block is wired from the selected block, so re-select the router first.
await act(async () => {
  const anchor = nodeByName('Where to work')
  anchor.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, clientX: 30, clientY: 30 }))
  win.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }))
})
equal('the router is selected again', container.querySelector('.ofx-props-body input')?.value, 'Where to work')

const addStep = [...container.querySelectorAll('button')].find((button) => button.textContent === '+ Add Step')
check('add step button', addStep !== undefined)
const beforeAdd = nodes().length
// Count the drawn curves, not the labels: an unconditional transition has none.
const edgeLabels = () => container.querySelectorAll('.ofx-edge-hit').length
const beforeEdges = edgeLabels()
await act(async () => {
  addStep.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
equal('add step appends a block', nodes().length, beforeAdd + 1)
equal('the new block is selected', container.querySelector('.ofx-props-body input')?.value, 'New step')
equal('add step wires the block in and out', edgeLabels(), beforeEdges + 2)
check('the new block is drawn', nodeByName('New step') !== undefined)

// ── editing a transition from the properties pane ─────────────────────────
const transitionTitle = container.querySelector('.ofx-trans-title')
check('transition row present', transitionTitle !== null)
await act(async () => {
  transitionTitle.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
check('transition editor opens', container.textContent.includes('Condition'))
check('transition editor lists goto targets', container.textContent.includes('$done — finish'))

// ── JSON round-trip ───────────────────────────────────────────────────────
const jsonButton = [...container.querySelectorAll('button')].find((button) => button.textContent === 'JSON view')
check('json toggle present', jsonButton !== undefined)
await act(async () => {
  jsonButton.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
const jsonArea = container.querySelector('.ofx-textarea')
check('json view renders the document', jsonArea !== null && jsonArea.value.includes('"entryStep"'))
let parsed = null
try {
  parsed = JSON.parse(jsonArea.value)
} catch {
  parsed = null
}
check('json view is valid json', parsed !== null)
equal('json keeps the new step', parsed?.steps?.length, beforeAdd + 1)
check('json keeps the dragged position', parsed?.layout?.nodes?.work_location !== undefined)
equal(
  'json keeps the edited prompt',
  parsed?.steps?.find((step) => step.id === 'verify')?.prompt,
  'Condensed prompt{{criteriaList}}',
)
const routeDocument = parsed?.steps?.find((step) => step.id === 'work_location')
equal('json keeps the port transition', routeDocument?.transitions?.length, 4)
check(
  'the port transition targets the drop block',
  (routeDocument?.transitions ?? []).some((transition) => transition.goto === 'summarize'),
  JSON.stringify(routeDocument?.transitions?.map((transition) => transition.goto)),
)
check(
  'the added block is wired from the selection',
  (routeDocument?.transitions ?? []).some((transition) => transition.goto === 'step'),
  JSON.stringify(routeDocument?.transitions?.map((transition) => transition.goto)),
)
const backButton = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Block view')
await act(async () => {
  backButton.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
})
equal('back to blocks', nodes().length, beforeAdd + 1)

// ── property help: hovering the ⓘ floats the explanation ───────────────────
const tipButtons = [...container.querySelectorAll('.ofx-info')]
check('the properties form exposes ⓘ controls', tipButtons.length > 0, `found ${tipButtons.length}`)
check('no bubble floats before hovering', container.querySelector('.ofx-info-bubble') === null)
const firstTip = tipButtons[0]
await act(async () => {
  firstTip.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true }))
})
const bubble = container.querySelector('.ofx-info-bubble')
check('hovering ⓘ floats the explanation', bubble !== null)
check('the bubble carries a real sentence', (bubble?.textContent ?? '').trim().length > 0, bubble?.textContent ?? '')
check('the bubble is marked as a tooltip', bubble?.getAttribute('role') === 'tooltip')
check('the bubble is positioned above the glyph', /left:.*px/.test(bubble?.getAttribute('style') ?? ''))
await act(async () => {
  firstTip.dispatchEvent(new win.MouseEvent('mouseout', { bubbles: true }))
})
check('leaving ⓘ removes the bubble', container.querySelector('.ofx-info-bubble') === null)

// ── a step description is drawn in full and grows its block ───────────────
// The description is no longer clamped: the whole sentence reaches the DOM, the
// block has no fixed height, and the height the browser measures pushes the row
// below down so the text never sits on top of another block.
const longDescription =
  'Sous-agent qui vérifie que les critères d’acceptation ont bien été validés, puis consigne le verdict dans les métadonnées de la session.'
const describedDefinition = debug.pure.normalizeDefinition({
  ...definition,
  steps: definition.steps.map((step) =>
    step.id === 'verify' ? { ...step, description: longDescription } : { ...step },
  ),
})
const flowHost = win.document.createElement('div')
win.document.body.appendChild(flowHost)
const flowRoot = createRoot(flowHost)
await act(async () => {
  flowRoot.render(
    React.createElement(components.FlowCanvas, {
      def: describedDefinition,
      selection: null,
      onSelect: () => {},
      onMove: () => {},
      onConnect: () => {},
      zoom: 1,
    }),
  )
})
const flowBlock = (id) => [...flowHost.querySelectorAll('.ofx-node')].find((node) => node.dataset.ofxStep === id)
const styleTop = (element) => parseFloat(/top:\s*(-?[\d.]+)px/.exec(element?.getAttribute('style') ?? '')?.[1] ?? 'NaN')

const describedBlock = flowBlock('verify')
check('the described block is drawn', describedBlock !== undefined)
equal(
  'the whole description is in the block',
  describedBlock?.querySelector('.ofx-node-desc')?.textContent,
  longDescription,
)
equal(
  'the block does not pin its own height',
  /(^|;)\s*height:/.test(describedBlock?.getAttribute('style') ?? ''),
  false,
)

const nextRowBefore = styleTop(flowBlock('code_review'))
await reportBlockHeights(flowHost, { verify: 240 })
const nextRowAfter = styleTop(flowBlock('code_review'))
check(
  'the measured description height pushes the next row down',
  nextRowAfter > nextRowBefore,
  `${nextRowBefore} → ${nextRowAfter}`,
)
check(
  'the next row clears the measured block',
  nextRowAfter >= styleTop(flowBlock('verify')) + 240,
  `next row at ${nextRowAfter}, block ends at ${styleTop(flowBlock('verify')) + 240}`,
)

await act(async () => {
  flowRoot.unmount()
})
flowHost.remove()

if (failures.length > 0) {
  console.error(`${failures.length} / ${checks} checks failed:`)
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  process.exit(1)
}
console.log(`${checks} interaction checks passed`)
