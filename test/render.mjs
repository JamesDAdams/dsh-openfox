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
// The stylesheet lives inside client.js; read it so its hover rules can be
// asserted before apply() runs.
const CLIENT_CSS = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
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
// A plain "always" transition is left unlabelled: the arrow says it already.
const conditioned = (step) =>
  (step.transitions ?? []).filter((transition) => {
    const when = transition?.when
    const unconditional = when === null || typeof when !== 'object' || when.type === 'always'
    return !unconditional || (typeof transition.subGroup === 'string' && transition.subGroup !== '')
  }).length
equal(
  'editor labels every conditioned transition',
  (editorHtml.match(/ofx-edge-label/g) ?? []).length,
  definition.steps.reduce((total, step) => total + conditioned(step), 0),
)
check(
  'an unconditional transition draws no label',
  !/class="ofx-edge-label"[^>]*>always</.test(editorHtml),
)
check('editor renders the start pill', editorHtml.includes('>Start<'))
check('editor renders the done pill', editorHtml.includes('>Done<'))
check('editor renders add step', editorHtml.includes('+ Add Step'))
check('editor renders the properties pane', editorHtml.includes('>Properties<'))
check('editor renders the parameters header', editorHtml.includes('PARAMETERS (0)'))
check('editor renders the footer', editorHtml.includes('Save &amp; Close'))
check('editor renders an entry badge', editorHtml.includes('ENTRY'))
check('editor renders the project scope option', editorHtml.includes('Project — .dsh/workflows'))
check('editor paints a marker per edge colour', editorHtml.includes('<marker'))
// metadata.description must be editable as a multi-line field, not a one-line input.
check('editor renders the description field', editorHtml.includes('Description'))
check('editor renders the description as a textarea', /<textarea[^>]*>[^<]*Standard build-verify loop/.test(editorHtml))
check('editor carries the bundled description', editorHtml.includes('Standard build-verify loop'))

// ── property help: every field explains itself through a small ⓘ tooltip ───
const { InfoTip, Field } = pure
check('InfoTip is exposed for testing', typeof InfoTip === 'function')
// No info => no glyph at all, so the label row stays clean.
equal('InfoTip renders nothing without text', renderToStaticMarkup(React.createElement(InfoTip, {})), '')
equal('InfoTip renders nothing for empty text', renderToStaticMarkup(React.createElement(InfoTip, { text: '' })), '')
const tipHtml = renderToStaticMarkup(React.createElement(InfoTip, { text: 'Explains the field.', open: false }))
check('InfoTip renders the ⓘ glyph', tipHtml.includes('ⓘ'))
// Hover (not click) reveals the explanation, and the reveal is CSS-driven so it
// cannot depend on JS events reaching the bundle.
check('InfoTip is a passive glyph', tipHtml.includes('role="img"'))
check('InfoTip carries the sentence for assistive tech', tipHtml.includes('aria-label="Explains the field."'))
check('InfoTip is keyboard focusable', tipHtml.includes('tabindex="0"'))
const tipOpenHtml = renderToStaticMarkup(React.createElement(InfoTip, { text: 'Explains the field.', open: true }))
check('InfoTip can be rendered open', tipOpenHtml.includes('ofx-info is-open'))
equal('InfoTip renders nothing without text', renderToStaticMarkup(React.createElement(InfoTip, { text: '' })), '')
equal('InfoTip renders nothing without info at all', renderToStaticMarkup(React.createElement(InfoTip, {})), '')

// `Field` always renders the sentence for a documented field: CSS hides it until
// the label row is hovered, so it is present in the DOM ready to be revealed.
const fieldTipHtml = renderToStaticMarkup(
  React.createElement(Field, { label: 'Max iter.', info: 'Caps the run.' }, React.createElement('input', null)),
)
check('Field keeps the ⓘ next to its label', fieldTipHtml.includes('Max iter.') && fieldTipHtml.includes('ofx-info'))
check('Field renders its control', fieldTipHtml.includes('<input'))
// The floating bubble is owned by TipLayer at the plugin root and portalled to
// <body>, beside the modal — that is what keeps it out of the modal's transform.
check('a single TipLayer renders the bubble', CLIENT_CSS.includes('function TipLayer'))
check('the bubble is portalled to the body', /createPortal\(h\(TipLayer, null\), document\.body\)/.test(CLIENT_CSS))
check('hovering the glyph publishes the tip', CLIENT_CSS.includes('onMouseOver: show'))
check('leaving the glyph clears the tip', CLIENT_CSS.includes('onMouseOut: hide'))
check('CSS floats the bubble above everything', /\.ofx-info-bubble\s*\{[^}]*z-index:\s*2147483647/s.test(CLIENT_CSS))
check('CSS anchors the bubble above the glyph', /\.ofx-info-bubble\s*\{[^}]*translate\(-50%,\s*-100%\)/s.test(CLIENT_CSS))
check('CSS lets the bubble wrap long sentences', /\.ofx-info-bubble\s*\{[^}]*white-space:\s*normal/s.test(CLIENT_CSS))
// A non-ASCII sentence must survive intact — that is what showed as "?" before.
const accentHtml = renderToStaticMarkup(
  React.createElement(Field, { label: 'Portée', info: 'Où la commande est stockée.' }, React.createElement('input', null)),
)
check('Field keeps accented text readable', accentHtml.includes('Où la commande est stockée.'))

const fieldHtml = renderToStaticMarkup(
  React.createElement(Field, { label: 'Max iter.', info: 'Caps the run.' }, React.createElement('input', null)),
)
check('Field shows its label alongside the tip', fieldHtml.includes('Max iter.') && fieldHtml.includes('ⓘ'))
check('Field keeps the label and tip on one row', fieldHtml.includes('ofx-field-label'))
check('Field still renders its control', fieldHtml.includes('<input'))

// The workflow header fields are the ones a first-time author reads first.
const headerTips = ['Name', 'Id', 'Description', 'Max iter.', 'Color']
for (const label of headerTips) {
  check(`header field "${label}" carries an info tooltip`, editorHtml.includes(label))
}
equal(
  'the workflow header renders one tip per documented field',
  (editorHtml.match(/class="ofx-info"/g) ?? []).length >= 5,
  true,
)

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
// Step properties are the densest form in the editor: each one must carry a tip.
for (const label of ['Name', 'Id', 'Type', 'Prompt', 'Phase', 'Sub-group']) {
  check(`step panel field "${label}" carries an info tooltip`, stepHtml.includes(label) && stepHtml.includes('ofx-info'))
}
check('step panel: sub-agent type has a tip', stepHtml.includes('Sub-Agent Type') && stepHtml.includes('ofx-info'))
// Every element of the workflow carries its own description field.
check('step panel: description field', stepHtml.includes('Description'))
check('step panel: description is a multi-line field', /<textarea[^>]*rows="2"/.test(stepHtml))

// A step description also shows on the flow block, and only when set.
const describedSteps = pure.normalizeDefinition({
  ...definition,
  steps: definition.steps.map((step, index) => (index === 0 ? { ...step, description: 'Ask where to work.' } : { ...step })),
})
const describedHtml = renderToStaticMarkup(
  React.createElement(components.FlowCanvas, { def: describedSteps, selection: null, onSelect: noop, onMove: noop, onConnect: noop, zoom: 1 }),
)
check('flow block renders a step description', describedHtml.includes('Ask where to work.'))
check('flow block marks the description element', describedHtml.includes('ofx-node-desc'))
equal(
  'a step without a description renders none',
  (describedHtml.match(/ofx-node-desc/g) ?? []).length,
  1,
)

// Serialization keeps it when set and drops it when blank.
const describedDoc = pure.buildDocument(describedSteps)
equal('buildDocument keeps a non-empty step description', describedDoc.steps[0].description, 'Ask where to work.')
check('buildDocument drops a blank step description', !('description' in describedDoc.steps[1]))

// A described block must be tall enough for its text: the block grew and the
// following row was pushed down, instead of the text overflowing the block.
const plainHeight = pure.nodeHeight({ id: 'a' })
const describedHeight = pure.nodeHeight({ id: 'a', description: 'One line.' })
check('a described block is taller', describedHeight > plainHeight, `${plainHeight} -> ${describedHeight}`)
equal('a block without a description keeps the base height', plainHeight, 62)
equal('a blank description does not grow the block', pure.nodeHeight({ id: 'a', description: '   ' }), plainHeight)

const describedLayout = pure.layoutWorkflow(pure.normalizeDefinition(describedSteps))
const plainLayout = pure.layoutWorkflow(pure.normalizeDefinition(definition))
const firstId = String(describedSteps.steps[0].id)
equal('layout reports the described block height', describedLayout.heights[firstId], describedHeight)
// The second level must start below the whole first block, not overlap it.
const secondLevelIds = Object.keys(describedLayout.positions).filter(
  (id) => describedLayout.positions[id].y > describedLayout.positions[firstId].y,
)
const nextTop = Math.min(...secondLevelIds.map((id) => describedLayout.positions[id].y))
check(
  'the next row clears the described block',
  nextTop >= describedLayout.positions[firstId].y + describedHeight,
  `next row at ${nextTop}, block ends at ${describedLayout.positions[firstId].y + describedHeight}`,
)
check('the described layout is taller overall', describedLayout.size.height > plainLayout.size.height)
check('the canvas grew to fit', describedLayout.size.height >= describedLayout.done.y)

// The description is shown in full: no clamp in the stylesheet, the whole text
// is in the markup, and a block grows with every wrapped line.
const descRule = (/\n\.ofx-node-desc \{([^}]*)\}/.exec(CLIENT_CSS) ?? [])[1] ?? ''
const nodeRule = (/\n\.ofx-node \{([^}]*)\}/.exec(CLIENT_CSS) ?? [])[1] ?? ''
check('the description rule exists', descRule !== '')
check('the description is not clamped to two lines', !/line-clamp|overflow:\s*hidden/.test(descRule), descRule)
check('the description wraps inside the block', /white-space:\s*normal/.test(descRule), descRule)
check('a block only sets a minimum height', /min-height:\s*62px/.test(nodeRule) && !/[^-]height:/.test(nodeRule), nodeRule)

const longDescription =
  'Sub-agent qui va vérifier si les critères d’acceptation ont bien été validés par le workflow complet.'
const longSteps = pure.normalizeDefinition({
  ...definition,
  steps: definition.steps.map((step, index) => (index === 0 ? { ...step, description: longDescription } : { ...step })),
})
const longHeight = pure.nodeHeight({ id: 'a', description: longDescription })
check(
  'a wrapped description grows the block by every line',
  longHeight >= 62 + 3 * 14,
  `${longHeight} for ${longDescription.length} characters`,
)
const longHtml = renderToStaticMarkup(
  React.createElement(components.FlowCanvas, { def: longSteps, selection: null, onSelect: noop, onMove: noop, onConnect: noop, zoom: 1 }),
)
check('the full description is rendered', longHtml.includes(longDescription))
check('the description is not cut with an ellipsis', !longHtml.includes('…'))
equal(
  'the block no longer pins its own height',
  /<div class="ofx-node[^"]*" style="[^"]*height:/.test(longHtml),
  false,
)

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
check('edge panel: goto', edgeHtml.includes('Go to'))
check('edge panel: delete', edgeHtml.includes('Delete the transition'))
for (const label of ['Condition', 'Go to', 'Required group (optional)']) {
  check(`edge panel field "${label}" carries an info tooltip`, edgeHtml.includes(label) && edgeHtml.includes('ofx-info'))
}

const emptyHtml = renderToStaticMarkup(
  React.createElement(components.PropertiesPanel, { def: normalized, selection: null, actions }),
)
check('empty panel: hint', emptyHtml.includes('Drag from the bottom port'))

// Guard against regressions: a Field rendered without `info` still shows its
// label, so count tip glyphs against label rows in every panel we render.
const labelRows = (html) => (html.match(/class="ofx-field-label"/g) ?? []).length
const tipGlyphs = (html) => (html.match(/class="ofx-info"/g) ?? []).length
for (const [name, html] of [['header', editorHtml], ['step panel', stepHtml], ['edge panel', edgeHtml]]) {
  check(
    `every labelled field in the ${name} carries a tooltip`,
    labelRows(html) > 0 && tipGlyphs(html) === labelRows(html),
    `${tipGlyphs(html)} tooltips for ${labelRows(html)} labelled fields`,
  )
}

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
// A dashed back edge must run beside the cards, not behind them: its two control
// points sit past the right edge of the rightmost block.
const backEdgePaths = [...canvasHtml.matchAll(/<path[^>]*stroke-dasharray="6 5"[^>]*>/g)].map((match) => {
  const path = /d="([^"]+)"/.exec(match[0])?.[1] ?? ''
  return path.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []
})
check('canvas: the back edge is drawn', backEdgePaths.length > 0)
const columnRight = Math.max(...Object.values(layout.positions).map((position) => position.x)) + 214
check(
  'a back edge is routed outside the column',
  backEdgePaths.every((points) => points[2] > columnRight && points[4] > columnRight),
  `${JSON.stringify(backEdgePaths)} vs right edge ${columnRight}`,
)
check('canvas: selected edge label', canvasHtml.includes('ofx-edge-label is-selected'))

// Condition labels: the whole condition is drawn (no ellipsis) and no label may
// sit on a block or on another label, however dense the graph is.
const edgeLabelRule = (/\n\.ofx-edge-label \{([^}]*)\}/.exec(CLIENT_CSS) ?? [])[1] ?? ''
check('the label rule exists', edgeLabelRule !== '')
check(
  'a condition label is never truncated',
  !/text-overflow|white-space:\s*nowrap|max-width/.test(edgeLabelRule),
  edgeLabelRule,
)

const longCondition = {
  type: 'metadata_all_in',
  key: 'review_findings',
  field: 'status',
  values: ['resolved', 'dismissed'],
}
const denseDefinition = pure.normalizeDefinition({
  entryStep: 'a',
  steps: [
    { id: 'a', name: 'A', type: 'agent', transitions: [{ goto: 'b', when: { type: 'always' } }] },
    {
      id: 'b',
      name: 'B',
      type: 'agent',
      transitions: [
        { goto: 'c', when: { type: 'step_result', result: 'success' } },
        { goto: 'c', when: { type: 'step_result', result: 'completed' } },
        { goto: 'c', when: { type: 'always' } },
        { goto: 'b', when: { type: 'always' } },
      ],
    },
    {
      id: 'c',
      name: 'C',
      type: 'sub_agent',
      description: 'A described block, so the rows below it start lower.',
      transitions: [
        { goto: 'd', when: { type: 'metadata_all_in', key: 'criteria', field: 'status', values: ['completed', 'passed'] } },
        { goto: '$done', when: longCondition },
      ],
    },
    {
      id: 'd',
      name: 'D',
      type: 'user',
      transitions: [
        { goto: 'b', when: { type: 'always' } },
        { goto: 'd', when: { type: 'always' } },
        // A sub-group gate is information: it keeps its label.
        { goto: '$done', when: { type: 'always' }, subGroup: 'publish' },
      ],
    },
  ],
})
const denseLayout = pure.layoutWorkflow(denseDefinition)
const denseHtml = renderToStaticMarkup(
  React.createElement(components.FlowCanvas, {
    def: denseDefinition,
    selection: null,
    onSelect: noop,
    onMove: noop,
    onConnect: noop,
    zoom: 1,
  }),
)
const boxes = (layout) => ({
  blocks: Object.entries(layout.positions).map(([id, position]) => ({
    id,
    x: position.x - 4,
    y: position.y - 4,
    w: 214 + 8,
    h: (layout.heights?.[id] ?? 62) + 8,
  })),
  pills: [
    { id: 'start', x: layout.start.x, y: layout.start.y, w: 92, h: 34 },
    { id: 'done', x: layout.done.x, y: layout.done.y, w: 92, h: 34 },
  ],
})
const denseBoxes = boxes(denseLayout)
const labelBoxes = [...denseHtml.matchAll(/<div class="ofx-edge-label[^"]*"[^>]*style="left:(-?\d+)px;top:(-?\d+)px;width:(\d+)px;height:(\d+)px"/g)].map(
  (match) => ({
    x: Number(match[1]) - Number(match[3]) / 2,
    y: Number(match[2]) - Number(match[4]) / 2,
    w: Number(match[3]),
    h: Number(match[4]),
  }),
)
equal('every conditioned transition carries a label', labelBoxes.length, 5)
check('an unconditional transition draws no label', !labelBoxes.length || !denseHtml.includes('>always<'))
check('a gated always transition keeps its label', denseHtml.includes('always · publish'))
const hits = (left, right) =>
  left.x < right.x + right.w && right.x < left.x + left.w && left.y < right.y + right.h && right.y < left.y + left.h
check(
  'no condition label sits on a block or a pill',
  labelBoxes.every((label) => ![...denseBoxes.blocks, ...denseBoxes.pills].some((obstacle) => hits(label, obstacle))),
  JSON.stringify(
    labelBoxes.filter((label) => [...denseBoxes.blocks, ...denseBoxes.pills].some((obstacle) => hits(label, obstacle))),
  ),
)
const labelCollisions = []
for (let left = 0; left < labelBoxes.length; left += 1) {
  for (let right = left + 1; right < labelBoxes.length; right += 1) {
    if (hits(labelBoxes[left], labelBoxes[right])) labelCollisions.push([left, right])
  }
}
check('no two condition labels overlap', labelCollisions.length === 0, JSON.stringify(labelCollisions))
check(
  'a long condition is drawn in full',
  denseHtml.includes('review_findings.status ∈ {resolved, dismissed}'),
)
check(
  'labels carry their text as a tooltip',
  denseHtml.includes('title="review_findings.status ∈ {resolved, dismissed}"'),
)

const menuHtml = renderToStaticMarkup(
  React.createElement(components.Menu, { sessionId: 'render-test', canProject: true, onClose: noop, onManage: noop }),
)
check('menu: loads', menuHtml.includes('Loading…'))
check('menu: footer', menuHtml.includes('Manage workflows'))

// ── i18n: one setting drives every label, tooltip and message ──────────────
const { i18n } = debug
check('the plugin exposes its dictionaries', i18n !== undefined && typeof i18n.t === 'function')
const enKeys = Object.keys(i18n.STRINGS.en).sort()
const frKeys = Object.keys(i18n.STRINGS.fr).sort()
equal('both languages declare the same keys', frKeys.join(','), enKeys.join(','))
check('French is fully translated', enKeys.every((key) => String(i18n.STRINGS.fr[key]).trim() !== ''))
// A real switch, not a mirror: these differ between the two languages.
i18n.setLanguage('en')
equal('english label', i18n.t('wf.save'), 'Save')
equal('english tooltip', i18n.t('info.maxIter').slice(0, 20), 'Safety cap on how ma')
i18n.setLanguage('fr')
equal('french label', i18n.t('wf.save'), 'Enregistrer')
check('french tooltip is translated', i18n.t('info.maxIter').startsWith('Plafond de sécurité'))
equal('language is remembered', i18n.current(), 'fr')
// Interpolation and fallbacks.
check('interpolation fills the placeholders', i18n.t('err.duplicateId', { id: 'build' }).includes('build'))
equal('an unknown key degrades to itself', i18n.t('nope.missing'), 'nope.missing')
i18n.setLanguage('en')

// The editor itself repaints: render it in French and in English.
i18n.setLanguage('fr')
const frHtml = renderToStaticMarkup(
  React.createElement(components.WorkflowEditor, {
    sessionId: 'render-test',
    initial: { id: 'default', scope: 'global', definition, canProject: true },
    onDone: noop,
    onCancel: noop,
  }),
)
i18n.setLanguage('en')
check('the editor renders in french', frHtml.includes('Enregistrer') && frHtml.includes('Propriétés'))
check('the french editor is not the english one', !frHtml.includes('Save &amp; Close'))
check('the editor renders in english', editorHtml.includes('Properties') && editorHtml.includes('Save'))

// The bar is ambient: with no fetched state it renders nothing at all.
const barHtml = renderToStaticMarkup(React.createElement(components.WorkflowBar, { sessionId: 'render-test' }))
equal('bar renders nothing before its first fetch', barHtml, '')

// ── apply() ───────────────────────────────────────────────────────────────
const injections = []
const registered = []
// The DSH locale service: the plugin must register its dictionaries there and
// follow the active language, so the shell's language switch drives OpenFox.
const localeListeners = new Set()
const localeRegistrations = []
const locale = {
  active: 'fr',
  getSnapshot: () => ({ active: locale.active, locales: [], revision: 0 }),
  subscribe: (listener) => {
    localeListeners.add(listener)
    return () => localeListeners.delete(listener)
  },
  register: (ns, dicts) => {
    localeRegistrations.push({ ns, dicts })
    return noop
  },
}
plugin.apply({
  effect: (fn) => {
    const dispose = fn()
    return typeof dispose === 'function' ? dispose : noop
  },
  get: (name) => (name === 'locale' ? locale : undefined),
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
check('the plugin injects the locale service', Array.isArray(plugin.inject) && plugin.inject.includes('locale'))
equal('apply registers the openfox dictionary namespace', localeRegistrations[0]?.ns, 'openfox')
check(
  'the registered dictionaries carry both languages',
  typeof localeRegistrations[0]?.dicts?.en === 'object' && typeof localeRegistrations[0]?.dicts?.fr === 'object',
)
// Clear the test override installed above: the plugin then follows DSH.
i18n.setLanguage('')
equal('the plugin follows the DSH language', i18n.t('wf.save'), 'Enregistrer')
locale.active = 'en'
for (const listener of [...localeListeners]) listener()
equal('a live DSH language switch repaints the copy', i18n.t('wf.save'), 'Save')
locale.active = 'fr'
i18n.setLanguage('')
const localeHtml = renderToStaticMarkup(
  React.createElement(components.WorkflowEditor, {
    sessionId: 'render-test',
    initial: { id: 'default', scope: 'global', definition, canProject: true },
    onDone: noop,
    onCancel: noop,
  }),
)
check('the editor follows the DSH locale without an override', localeHtml.includes('Propriétés'))
equal('apply registers in the composer slot', injections[0], 'conversation.input.right')
equal('apply registers the trigger', registered[0]?.meta?.id, 'openfox-menu')
check('apply registers a component', typeof registered[0]?.component === 'function')
equal('apply registers the workflow bar above the composer', injections[1], 'conversation.input.dock')
equal('apply registers the bar', registered[1]?.meta?.id, 'openfox-workflow-bar')
check('the bar is a component', typeof registered[1]?.component === 'function')
// The stylesheet is injected by apply(); read it from the source so the hover
// rules can be asserted before that runs.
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
