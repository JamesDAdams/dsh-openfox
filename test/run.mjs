import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { OpenfoxStore } from '../lib/store.js'
import { collectWorkflows, validateWorkflow, summarize } from '../lib/workflows.js'
import { WorkflowRunner, awaitsHuman } from '../lib/executor.js'
import { criteriaList, criteriaStats, addEntry, updateEntry, entriesOf, normalizeId } from '../lib/metadata.js'
import { activeRole, criteriaViolation } from '../lib/guard.js'
import { render } from '../lib/template.js'
import { evaluate } from '../lib/conditions.js'
import { todoItemsFromCriteria, publishTodos } from '../lib/todos.js'
import { personaFor, presetForAgentId } from '../lib/personas.js'
import { LANGUAGES, resolveLanguage } from '../lib/i18n.js'
import { commandDirectory } from '../lib/commands.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.dirname(here)
const bundledDir = path.join(root, 'workflows')

/** Engine fixture only: the shipped package no longer bundles a plan ??? build workflow. */
const PLAN_BUILD = {
  metadata: { id: 'plan-build', name: 'Plan ??? Build', description: 'test fixture', version: '1.0.0' },
  entryStep: 'plan',
  settings: { maxIterations: 30 },
  startCondition: { type: 'always' },
  steps: [
    {
      id: 'plan',
      name: 'Plan',
      type: 'agent',
      phase: 'build',
      agentId: 'openfox-planner',
      subGroup: 'plan',
      prompt: 'Plan the task: {{task}}',
      nudgePrompt: 'Keep planning. {{reason}}',
      transitions: [{ when: { type: 'always' }, goto: 'approve' }],
    },
    {
      id: 'approve',
      name: 'Approve the plan',
      type: 'user',
      phase: 'waiting',
      subGroup: 'plan',
      transitions: [
        { when: { type: 'step_result', result: 'start build' }, goto: 'build' },
        { when: { type: 'step_result', result: 'revise plan' }, goto: 'plan' },
        { when: { type: 'always' }, goto: 'build' },
      ],
    },
    {
      id: 'build',
      name: 'Implement',
      type: 'agent',
      phase: 'build',
      agentId: 'openfox-builder',
      subGroup: 'build',
      prompt: 'Implement and mark criteria completed.',
      nudgePrompt: 'Keep going. {{reason}}.\n\n{{stepOutput.content}}',
      transitions: [
        { when: { type: 'metadata_all_in', key: 'criteria', field: 'status', values: ['completed', 'passed'] }, goto: 'verify' },
        { when: { type: 'always' }, goto: 'build' },
      ],
    },
    {
      id: 'verify',
      name: 'Verify',
      type: 'sub_agent',
      phase: 'verification',
      subAgentType: 'verifier',
      subGroup: 'verify',
      prompt: '## Criteria\n{{criteriaList}}',
      transitions: [
        { when: { type: 'metadata_all_match', key: 'criteria', field: 'status', value: 'passed' }, goto: 'summarize' },
        { when: { type: 'always' }, goto: 'build', subGroup: 'verify' },
      ],
    },
    {
      id: 'summarize',
      name: 'Summarize',
      type: 'agent',
      phase: 'done',
      agentId: 'openfox-builder',
      subGroup: 'summarize',
      prompt: 'Summarize.',
      transitions: [{ when: { type: 'always' }, goto: '$done' }],
    },
  ],
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfox-test-'))
const projectDir = path.join(temp, 'project')
fs.mkdirSync(projectDir, { recursive: true })

const results = []
function test(name, fn) {
  try {
    fn()
    results.push(`ok   ${name}`)
  } catch (error) {
    results.push(`FAIL ${name}\n     ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}

async function testAsync(name, fn) {
  try {
    await fn()
    results.push(`ok   ${name}`)
  } catch (error) {
    results.push(`FAIL ${name}\n     ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}

/* ---------------------------------------------------------------- modules */

test('bundled workflows are valid and discoverable', () => {
  const collection = collectWorkflows({ cwd: projectDir, userDir: '', bundledDir })
  assert.equal(collection.workflows.length, 1, 'expected the bundled OpenFox default workflow')
  assert.deepEqual(collection.diagnostics, [])
  assert.equal(collection.workflows[0].def.metadata.id, 'default')
  for (const item of collection.workflows) {
    assert.equal(validateWorkflow(item.def), undefined, `${item.def.metadata.id} must validate`)
  }
  const summary = summarize(collection.workflows[0].def)
  assert.ok(summary.steps > 0)
  assert.ok(summary.stepTypes.length > 0)
})

test('the bundled workflow is OpenFox default.workflow.json', () => {
  const collection = collectWorkflows({ cwd: projectDir, userDir: '', bundledDir })
  const def = collection.workflows[0].def
  // Same ids, order, types and gates as co-l/openfox src/server/workflows/defaults.
  assert.deepEqual(
    def.steps.map((step) => step.id),
    ['work_location', 'setup_workspace', 'build', 'verify', 'code_review', 'finalize', 'summarize'],
  )
  assert.deepEqual(
    def.steps.map((step) => step.type),
    ['user', 'agent', 'agent', 'sub_agent', 'sub_agent', 'agent', 'agent'],
  )
  assert.equal(def.metadata.name, 'Build & Verify')
  assert.equal(def.metadata.version, '1.3.2')
  assert.equal(def.entryStep, 'work_location')
  assert.equal(def.settings.maxIterations, 12)
  assert.deepEqual(
    def.steps.find((step) => step.id === 'work_location').transitions.map((transition) => transition.when.result),
    ['Work in current workspace', 'Start a new workspace'],
  )
  assert.deepEqual(
    def.steps.find((step) => step.id === 'verify').transitions.map((transition) => transition.goto),
    ['code_review', 'build'],
  )
  assert.equal(def.steps.find((step) => step.id === 'verify').transitions[1].subGroup, 'verify')
  assert.deepEqual(
    def.steps.find((step) => step.id === 'finalize').transitions[0].when,
    { type: 'metadata_all_in', key: 'review_findings', field: 'status', values: ['resolved', 'dismissed'] },
  )
  assert.equal(def.steps.find((step) => step.id === 'summarize').transitions[0].goto, '$done')
  assert.equal(def.steps.find((step) => step.id === 'code_review').subGroup, 'code review')
})

test('the sub-agent personas are OpenFox defaults', () => {
  assert.equal(personaFor('verifier').id, 'openfox-verifier')
  assert.equal(personaFor('verifier').name, 'Verifier')
  assert.equal(personaFor('code_reviewer').name, 'Code Reviewer')
  assert.equal(personaFor('code review').id, 'openfox-code-reviewer')
  assert.equal(personaFor('explorer').name, 'Explorer')
  assert.equal(personaFor('unknown-role'), undefined)
  assert.equal(personaFor(''), undefined)
  assert.match(personaFor('verifier').text, /openfox_criteria/)
  assert.match(personaFor('code_reviewer').text, /review_findings/)
  assert.match(personaFor('explorer').text, /grep/)
  // The workflow's steps resolve to the preset that carries that persona.
  assert.equal(presetForAgentId('openfox-builder'), 'openfox-builder')
  assert.equal(presetForAgentId('builder'), 'openfox-builder')
  assert.equal(presetForAgentId('planner'), 'openfox-planner')
  assert.equal(presetForAgentId('verifier'), 'openfox-verifier')
  assert.equal(presetForAgentId('code_reviewer'), 'openfox-code-reviewer')
  assert.equal(presetForAgentId('explorer'), 'openfox-explorer')
  assert.equal(presetForAgentId(''), undefined)
  assert.equal(presetForAgentId(undefined), undefined)
})

test('the patch declares every OpenFox agent preset', () => {
  const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8')
  for (const id of [
    'openfox-planner',
    'openfox-builder',
    'openfox-verifier',
    'openfox-code-reviewer',
    'openfox-explorer',
  ]) {
    assert.ok(patch.includes(`id: ${id}`), `missing preset ${id}`)
  }
  assert.match(patch, /id: preset-openfox-verifier/)
  assert.match(patch, /id: preset-openfox-code-reviewer/)
  assert.match(patch, /id: preset-openfox-explorer/)
})

test('project commands live under .dsh like workflows', () => {
  const cwd = '/tmp/some-workspace'
  const globalDir = '/home/user/.dsh/openfox/commands'
  // Same tier root as workflows: <workspace>/.dsh/...
  assert.equal(commandDirectory('project', { cwd, globalDir }), path.join(cwd, '.dsh', 'commands'))
  assert.equal(commandDirectory('global', { cwd, globalDir }), globalDir)
})

test('the workflow summary carries its colour for the list', () => {
  const withColour = { metadata: { id: 'c', color: '#22c55e' }, entryStep: 'a', steps: [{ id: 'a', transitions: [] }] }
  assert.equal(summarize(withColour).color, '#22c55e')
  // No colour declared: an empty string, so the client falls back to the tier.
  const without = { metadata: { id: 'd' }, entryStep: 'a', steps: [{ id: 'a', transitions: [] }] }
  assert.equal(summarize(without).color, '')
})

test('the UI language setting resolves to a shipped dictionary', () => {
  assert.deepEqual(LANGUAGES, ['en', 'fr'])
  assert.equal(resolveLanguage('en'), 'en')
  assert.equal(resolveLanguage('fr'), 'fr')
  // Case and whitespace are tolerated, anything unknown follows the DSH UI language.
  assert.equal(resolveLanguage(' FR '), 'fr')
  assert.equal(resolveLanguage('de'), 'auto')
  assert.equal(resolveLanguage(''), 'auto')
  assert.equal(resolveLanguage(undefined), 'auto')
})

test('the summary always exposes a string description for the card', () => {
  // The ManageModal card renders summary.description directly, so it must never
  // be undefined/null — an absent description becomes ''.
  const bare = { metadata: { id: 'bare' }, entryStep: 'a', steps: [{ id: 'a', transitions: [] }] }
  assert.equal(summarize(bare).description, '')
  assert.equal(typeof summarize(bare).description, 'string')
  const withDescription = { ...bare, metadata: { id: 'bare', description: 'Shown in the card.' } }
  assert.equal(summarize(withDescription).description, 'Shown in the card.')
  // A description-less workflow still resolves a usable name fallback.
  assert.equal(summarize(bare).name, 'bare')
})

test('project tier overrides a bundled workflow by id', () => {
  const dir = path.join(projectDir, '.dsh', 'workflows')
  fs.mkdirSync(dir, { recursive: true })
  const override = {
    metadata: { id: 'default', name: 'Overridden', description: 'project copy', version: '9.9.9' },
    entryStep: 'only',
    settings: { maxIterations: 5 },
    steps: [{ id: 'only', name: 'Only', type: 'user', phase: 'build', transitions: [{ when: { type: 'always' }, goto: '$done' }] }],
  }
  fs.writeFileSync(path.join(dir, 'default.workflow.json'), JSON.stringify(override), 'utf8')
  const collection = collectWorkflows({ cwd: projectDir, userDir: '', bundledDir })
  const plan = collection.workflows.find((item) => item.def.metadata.id === 'default')
  assert.equal(plan.def.metadata.name, 'Overridden')
  assert.equal(plan.tier, 'project')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('invalid files are skipped with a diagnostic', () => {
  const dir = path.join(projectDir, '.dsh', 'workflows')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'broken.workflow.json'), '{ not json', 'utf8')
  fs.writeFileSync(path.join(dir, 'empty.workflow.json'), JSON.stringify({ metadata: { id: 'empty' }, steps: [] }), 'utf8')
  const collection = collectWorkflows({ cwd: projectDir, userDir: '', bundledDir })
  assert.equal(collection.diagnostics.length, 2)
  assert.equal(collection.workflows.length, 1, 'only bundled workflows survive')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('a user gate never wakes the model', () => {
  assert.equal(awaitsHuman({ action: 'user', status: 'running' }), true)
  assert.equal(awaitsHuman({ action: 'agent', status: 'running' }), false)
  assert.equal(awaitsHuman({ action: 'sub_agent', status: 'running' }), false)
  assert.equal(awaitsHuman({ action: 'done', status: 'done' }), false)
  assert.equal(awaitsHuman(null), false)
  assert.equal(awaitsHuman(undefined), false)
})

test('conditions follow OpenFox semantics', () => {
  const metadata = { criteria: [{ id: '1', status: 'completed' }, { id: '2', status: 'passed' }] }
  assert.equal(evaluate({ type: 'always' }, { metadata }), true)
  assert.equal(evaluate({ type: 'step_result', result: 'go' }, { result: 'go' }), true)
  assert.equal(evaluate({ type: 'step_result', result: 'go' }, { result: 'no' }), false)
  assert.equal(
    evaluate({ type: 'metadata_all_in', key: 'criteria', field: 'status', values: ['completed', 'passed'] }, { metadata }),
    true,
  )
  assert.equal(evaluate({ type: 'metadata_all_match', key: 'criteria', field: 'status', value: 'passed' }, { metadata }), false)
  // empty list => vacuous truth
  assert.equal(evaluate({ type: 'metadata_all_match', key: 'criteria', field: 'status', value: 'passed' }, { metadata: {} }), true)
})

test('templates resolve builtins, params and step output', () => {
  const context = {
    values: { workdir: 'C:/repo', criteriaCount: '3', stepOutput: { result: 'success', stdout: 'ok' } },
    params: { task: 'add login', taskOverridesBuiltin: 'x' },
  }
  assert.equal(render('in {{workdir}}', context), 'in C:/repo')
  assert.equal(render('{{stepOutput.stdout}}', context), 'ok')
  assert.equal(render('{{task}}', context), 'add login')
  assert.equal(render('{{missing}}', context), '')
  assert.equal(render('{{params}}', context), 'task=add login, taskOverridesBuiltin=x')
})

test('criteria formatting matches the OpenFox markers', () => {
  const state = { metadata: {}, run: null }
  addEntry(state, 'criteria', { description: 'login works' })
  addEntry(state, 'criteria', { description: 'logout works' })
  updateEntry(state, 'criteria', '1', { status: 'completed' })
  const list = criteriaList(state)
  assert.match(list, /\[NEEDS VERIFICATION\] login works/)
  assert.match(list, /\[NOT COMPLETED\] logout works/)
  updateEntry(state, 'criteria', '2', { status: 'passed' })
  assert.match(criteriaList(state), /\[PASSED\] logout works/)
  assert.deepEqual(criteriaStats(state), { count: 2, pendingCount: 1 })
})

test('criteria map onto native todo statuses', () => {
  const state = { metadata: {}, run: null }
  addEntry(state, 'criteria', { description: 'login works' })
  addEntry(state, 'criteria', { description: 'logout works' })
  addEntry(state, 'criteria', { description: 'dark mode persists' })
  updateEntry(state, 'criteria', '1', { status: 'completed' })
  updateEntry(state, 'criteria', '2', { status: 'passed' })
  updateEntry(state, 'criteria', '3', { status: 'failed' })

  assert.deepEqual(todoItemsFromCriteria(state), [
    { content: 'login works', status: 'in_progress' },
    { content: 'logout works', status: 'completed' },
    { content: 'dark mode persists', status: 'pending' },
  ])
})

test('publishTodos writes the native todo/write event', () => {
  const calls = []
  const agent = { session: { append: (type, data) => calls.push({ type, data }) } }
  const state = { metadata: {}, run: null }
  addEntry(state, 'criteria', { description: 'only criterion' })

  assert.equal(publishTodos(agent, state), true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].type, 'todo/write')
  assert.deepEqual(calls[0].data.todos, [{ content: 'only criterion', status: 'pending' }])

  // No agent, no criteria, or an append failure: silent, never throws.
  assert.equal(publishTodos(undefined, state), false)
  assert.equal(publishTodos(agent, { metadata: {}, run: null }), false)
  assert.equal(publishTodos({ session: { append: () => { throw new Error('closed') } } }, state), false)
  assert.equal(calls.length, 1)
})

/* ------------------------------------------------------- criteria ownership */

/** The OpenFox default workflow, whose steps carry the roles the gates know. */
function bundledDefinition() {
  return collectWorkflows({ cwd: projectDir, userDir: '', bundledDir }).workflows[0].def
}

/** A persisted document with one pending criterion and a run waiting on `stepId`. */
function runWaitingOn(stepId, type = 'agent', status = 'running') {
  return {
    metadata: { criteria: [{ id: '1', description: 'tp space orbits the body', status: 'pending' }] },
    run: {
      workflowId: 'default',
      workflowName: 'Build & Verify',
      currentStepId: stepId,
      status,
      awaiting: status === 'running' ? { stepId, type } : null,
      definition: bundledDefinition(),
    },
  }
}

test('the builder may only mark a criterion completed', () => {
  const state = runWaitingOn('build')
  assert.equal(activeRole(state).role, 'builder')
  assert.equal(activeRole(state).stepId, 'build')
  // The one allowed write.
  assert.equal(criteriaViolation(state, { action: 'update', key: 'criteria', id: '1', status: 'completed' }), undefined)
  // Everything else that would reshape the contract is refused.
  assert.match(criteriaViolation(state, { action: 'add', key: 'criteria', description: 'extra' }), /frozen/)
  assert.match(criteriaViolation(state, { action: 'remove', key: 'criteria', id: '1' }), /frozen/)
  assert.match(criteriaViolation(state, { action: 'remove', key: 'todos', id: '1' }), /frozen/)
  assert.match(criteriaViolation(state, { action: 'update', key: 'criteria', id: '1', description: 'rewritten' }), /rewrite/)
  assert.match(criteriaViolation(state, { action: 'update', key: 'criteria', id: '1', status: 'passed' }), /verifier/)
  assert.match(criteriaViolation(state, { action: 'update', key: 'criteria', id: '1', status: 'pending' }), /frozen/)
  // Reading is always fine, and the builder still closes review findings.
  assert.equal(criteriaViolation(state, { action: 'get', key: 'criteria', id: '1' }), undefined)
  assert.equal(criteriaViolation(state, { action: 'list', key: 'criteria' }), undefined)
  assert.equal(criteriaViolation(state, { action: 'add', key: 'review_findings', description: 'nit' }), undefined)
})

test('the verifier may only record a passed or failed verdict', () => {
  const state = runWaitingOn('verify', 'sub_agent')
  assert.equal(activeRole(state).role, 'verifier')
  assert.equal(criteriaViolation(state, { action: 'update', key: 'criteria', id: '1', status: 'passed' }), undefined)
  assert.equal(criteriaViolation(state, { action: 'update', key: 'criteria', id: '1', status: 'failed' }), undefined)
  assert.match(criteriaViolation(state, { action: 'update', key: 'criteria', id: '1', status: 'completed' }), /passed/)
  assert.match(criteriaViolation(state, { action: 'add', key: 'criteria', description: 'extra' }), /verifier/)
  assert.match(criteriaViolation(state, { action: 'remove', key: 'criteria', id: '1' }), /verifier/)
})

test('the reviewer only writes findings; the plan phase stays free', () => {
  const review = runWaitingOn('code_review', 'sub_agent')
  assert.equal(activeRole(review).role, 'code_reviewer')
  assert.equal(criteriaViolation(review, { action: 'add', key: 'review_findings', description: 'bug' }), undefined)
  assert.equal(
    criteriaViolation(review, { action: 'update', key: 'review_findings', id: '1', status: 'resolved' }),
    undefined,
  )
  assert.match(criteriaViolation(review, { action: 'update', key: 'criteria', id: '1', status: 'passed' }), /code reviewer/)

  // No run yet: the planning phase owns the criteria, so anything goes.
  assert.equal(criteriaViolation({ metadata: {}, run: null }, { action: 'add', key: 'criteria', description: 'x' }), undefined)
  // A finished run locks nothing.
  assert.equal(criteriaViolation(runWaitingOn('build', 'agent', 'done'), { action: 'remove', key: 'criteria', id: '1' }), undefined)
  // A user gate belongs to the human, not to a role.
  assert.equal(criteriaViolation(runWaitingOn('work_location', 'user'), { action: 'remove', key: 'criteria', id: '1' }), undefined)
})

test('entry ids are matched the way replies quote them', () => {
  assert.equal(normalizeId('#3'), '3')
  assert.equal(normalizeId(' #tp_space_in_orbit '), 'tp_space_in_orbit')
  assert.equal(normalizeId(4), '4')
  assert.equal(normalizeId('  '), undefined)
  const state = { metadata: {}, run: null }
  addEntry(state, 'criteria', { id: 'tp_space_in_orbit', description: 'orbit' })
  assert.equal(updateEntry(state, 'criteria', '#tp_space_in_orbit', { status: 'passed' })?.status, 'passed')
})

/* -------------------------------------------------------------- executor */
/** Engine fixture: a user gate routing into a shell step (no longer bundled). */
const SHELL_GATE = {
  metadata: { id: 'shell-gate', name: 'Shell gate', description: 'test fixture', version: '1.0.0' },
  entryStep: 'route',
  settings: { maxIterations: 10 },
  startCondition: { type: 'always' },
  steps: [
    {
      id: 'route',
      name: 'Run the tests?',
      type: 'user',
      phase: 'build',
      transitions: [
        { when: { type: 'step_result', result: 'run tests' }, goto: 'test' },
        { when: { type: 'step_result', result: 'skip tests' }, goto: 'build' },
      ],
    },
    {
      id: 'test',
      name: 'Test',
      type: 'shell',
      phase: 'verification',
      command: '{{test_command}}',
      timeout: 300000,
      transitions: [
        { when: { type: 'step_result', result: 'success' }, goto: 'verify' },
        { when: { type: 'step_result', result: 'failure' }, goto: 'build' },
      ],
    },
    {
      id: 'verify',
      name: 'Verifier',
      type: 'sub_agent',
      phase: 'verification',
      subAgentType: 'verifier',
      transitions: [{ when: { type: 'always' }, goto: '$done' }],
    },
    {
      id: 'build',
      name: 'Implement',
      type: 'agent',
      phase: 'build',
      agentId: 'openfox-builder',
      transitions: [{ when: { type: 'always' }, goto: 'build' }],
    },
  ],
}

const fakeShell = (exitCode = 0) => async ({ command }) => ({
  stdout: `stub:${command}`,
  stderr: exitCode === 0 ? '' : 'stub failure',
  exitCode,
})

function makeRunner({ runCommand = fakeShell(0), shellSteps = true, shellTimeoutMs = 20000 } = {}) {
  const storeDirectory = path.join(temp, `state-${Math.random().toString(36).slice(2)}`)
  const store = new OpenfoxStore(storeDirectory)
  const collection = collectWorkflows({ cwd: projectDir, userDir: '', bundledDir })
  const byId = new Map(collection.workflows.map((item) => [item.def.metadata.id, item]))
  byId.set('plan-build', { tier: 'inline', file: '(inline fixture)', def: PLAN_BUILD })
  byId.set('shell-gate', { tier: 'inline', file: '(inline fixture)', def: SHELL_GATE })
  const runner = new WorkflowRunner({
    store,
    config: { shellSteps, shellTimeoutMs, maxOutputChars: 4000, runCommand },
    resolveWorkflow: (id) => byId.get(id),
    logger: undefined,
  })
  return { runner, store, byId }
}

await testAsync('plan-build: planner -> gate -> builder -> verifier -> done', async () => {
  const { runner, store, byId } = makeRunner()
  const sessionId = 'session-plan-build'
  const cwd = projectDir

  const idle = runner.status({ sessionId, cwd })
  assert.equal(idle.action, 'idle')

  const started = await runner.start({
    sessionId,
    cwd,
    workflow: byId.get('plan-build'),
    params: { task: 'add a dark mode toggle' },
  })
  assert.equal(started.action, 'agent')
  assert.equal(started.step.id, 'plan')
  assert.match(started.prompt, /add a dark mode toggle/, 'launch parameter is rendered')

  // Planner records criteria.
  store.update(sessionId, (state) => {
    addEntry(state, 'criteria', { description: 'toggle persists across reload' })
    addEntry(state, 'criteria', { description: 'theme applies to the whole app' })
  })

  const gate = await runner.stepDone({ sessionId, cwd })
  assert.equal(gate.action, 'user', 'the plan step transitions to the human gate')
  assert.equal(gate.step.id, 'approve')
  assert.deepEqual(
    gate.choices.map((choice) => choice.id),
    ['start build', 'revise plan', 'continue'],
  )

  const build = await runner.stepDone({ sessionId, cwd, result: 'start build' })
  assert.equal(build.action, 'agent')
  assert.equal(build.step.id, 'build')

  // Builder finishes without touching criteria: the gate must loop back.
  const looped = await runner.stepDone({ sessionId, cwd })
  assert.equal(looped.step.id, 'build', 'build loops until every criterion is completed')

  store.update(sessionId, (state) => {
    updateEntry(state, 'criteria', '1', { status: 'completed' })
    updateEntry(state, 'criteria', '2', { status: 'completed' })
  })
  const verify = await runner.stepDone({ sessionId, cwd })
  assert.equal(verify.action, 'sub_agent')
  assert.equal(verify.step.id, 'verify')
  assert.match(verify.prompt, /NEEDS VERIFICATION/, 'criteria list reaches the verifier')

  // Verifier fails one criterion: back to build.
  store.update(sessionId, (state) => updateEntry(state, 'criteria', '2', { status: 'failed' }))
  const backToBuild = await runner.stepDone({ sessionId, cwd, result: 'reviewed', content: 'criterion 2 missing' })
  assert.equal(backToBuild.step.id, 'build')
  assert.match(backToBuild.nudge, /criterion 2 missing/, 'nudge renders the verifier content')

  store.update(sessionId, (state) => {
    updateEntry(state, 'criteria', '1', { status: 'passed' })
    updateEntry(state, 'criteria', '2', { status: 'passed' })
  })
  const toVerify = await runner.stepDone({ sessionId, cwd })
  assert.equal(toVerify.step.id, 'verify')

  const summarizeView = await runner.stepDone({ sessionId, cwd, result: 'reviewed' })
  assert.equal(summarizeView.step.id, 'summarize')

  const done = await runner.stepDone({ sessionId, cwd, content: 'summary text' })
  assert.equal(done.action, 'done')
  assert.equal(done.status, 'done')

  const after = runner.status({ sessionId, cwd })
  assert.equal(after.status, 'done')
})

await testAsync('status exposes the user-gate choices the bar renders', async () => {
  const { runner, byId } = makeRunner()
  const sessionId = 'session-gate-choices'
  const started = await runner.start({
    sessionId,
    cwd: projectDir,
    workflow: byId.get('plan-build'),
    params: { task: 'gate choices' },
  })
  assert.equal(started.step.id, 'plan')

  const gate = await runner.stepDone({ sessionId, cwd: projectDir })
  assert.equal(gate.action, 'user')

  const status = runner.status({ sessionId, cwd: projectDir })
  assert.equal(status.action, 'user')
  assert.deepEqual(
    status.choices.map((choice) => choice.id),
    ['start build', 'revise plan', 'continue'],
  )
  // A run that is not waiting on a human exposes no choices.
  const waiting = await runner.stepDone({ sessionId, cwd: projectDir, result: 'start build' })
  assert.equal(waiting.action, 'agent')
  assert.deepEqual(runner.status({ sessionId, cwd: projectDir }).choices, [])
})

await testAsync('build-verify: shell step runs and branches on the exit code', async () => {
  const { runner, byId } = makeRunner()
  const sessionId = 'session-shell'
  const cwd = projectDir

  const gate = await runner.start({
    sessionId,
    cwd,
    workflow: byId.get('shell-gate'),
    params: { test_command: 'npm test' },
  })
  assert.equal(gate.action, 'user')
  assert.equal(gate.step.id, 'route')

  const afterGate = await runner.stepDone({ sessionId, cwd, result: 'run tests' })
  // The shell step runs inside the pump; the next waiting step must follow it.
  assert.equal(afterGate.step.id, 'verify', 'a passing test advances on to verification')
})

await testAsync('shell failure loops back to build', async () => {
  const { runner, byId } = makeRunner({ runCommand: fakeShell(1) })
  const sessionId = 'session-shell-fail'
  const cwd = projectDir
  await runner.start({ sessionId, cwd, workflow: byId.get('shell-gate'), params: { test_command: 'npm test' } })
  const view = await runner.stepDone({ sessionId, cwd, result: 'run tests' })
  assert.equal(view.action, 'agent')
  assert.equal(view.step.id, 'build', 'a failing test sends the run back to the builder')
})

await testAsync('no matching transition blocks the run', async () => {
  const store = new OpenfoxStore(path.join(temp, 'state-block'))
  const workflow = {
    def: {
      metadata: { id: 'blocked-flow', name: 'Blocked' },
      entryStep: 'one',
      settings: { maxIterations: 5 },
      steps: [
        {
          id: 'one',
          name: 'One',
          type: 'agent',
          phase: 'build',
          prompt: 'do it',
          transitions: [{ when: { type: 'step_result', result: 'never' }, goto: '$done' }],
        },
      ],
    },
  }
  const runner = new WorkflowRunner({
    store,
    config: { shellSteps: false, shellTimeoutMs: 5000, maxOutputChars: 1000 },
    resolveWorkflow: (id) => (id === 'blocked-flow' ? workflow : undefined),
  })
  const started = await runner.start({ sessionId: 's', cwd: projectDir, workflow })
  assert.equal(started.action, 'agent')
  const view = await runner.stepDone({ sessionId: 's', cwd: projectDir, result: 'something else' })
  assert.equal(view.action, 'blocked')
  assert.match(view.reason, /No matching transition/)
})

await testAsync('max iterations blocks a runaway loop', async () => {
  const store = new OpenfoxStore(path.join(temp, 'state-max'))
  const workflow = {
    def: {
      metadata: { id: 'loop', name: 'Loop' },
      entryStep: 'one',
      settings: { maxIterations: 1 },
      steps: [
        { id: 'one', name: 'One', type: 'agent', phase: 'build', prompt: 'loop', transitions: [{ when: { type: 'always' }, goto: 'one' }] },
      ],
    },
  }
  const runner = new WorkflowRunner({
    store,
    config: { shellSteps: false, shellTimeoutMs: 5000, maxOutputChars: 1000 },
    resolveWorkflow: () => workflow,
  })
  await runner.start({ sessionId: 's', cwd: projectDir, workflow })
  const view = await runner.stepDone({ sessionId: 's', cwd: projectDir })
  assert.equal(view.action, 'blocked')
  assert.match(view.reason, /Max iterations/)
})

await testAsync('sub-group slice does not escalate into another group', async () => {
  const store = new OpenfoxStore(path.join(temp, 'state-group'))
  const workflow = {
    def: {
      metadata: { id: 'slice', name: 'Slice' },
      entryStep: 'build',
      settings: { maxIterations: 10 },
      steps: [
        { id: 'build', name: 'Build', type: 'agent', phase: 'build', subGroup: 'build', prompt: 'b', transitions: [{ when: { type: 'always' }, goto: 'verify' }] },
        { id: 'verify', name: 'Verify', type: 'agent', phase: 'verification', subGroup: 'verify', prompt: 'v', transitions: [{ when: { type: 'always' }, goto: '$done' }] },
      ],
    },
  }
  const runner = new WorkflowRunner({
    store,
    config: { shellSteps: false, shellTimeoutMs: 5000, maxOutputChars: 1000 },
    resolveWorkflow: () => workflow,
  })
  const started = await runner.start({ sessionId: 's', cwd: projectDir, workflow, subGroup: 'build' })
  assert.equal(started.step.id, 'build')
  const view = await runner.stepDone({ sessionId: 's', cwd: projectDir })
  assert.equal(view.action, 'done', 'the untagged edge out of the slice clamps to $done')
})

await testAsync('criteria and run state survive a store round-trip', async () => {
  const { runner, store, byId } = makeRunner()
  const sessionId = 'session-persist'
  const cwd = projectDir
  await runner.start({ sessionId, cwd, workflow: byId.get('plan-build'), params: { task: 'x' } })
  store.update(sessionId, (state) => addEntry(state, 'criteria', { description: 'persisted criterion' }))

  const reopened = new OpenfoxStore(store.directory)
  const state = reopened.read(sessionId)
  assert.equal(entriesOf(state, 'criteria').length, 1)
  assert.equal(state.run.workflowId, 'plan-build')
  assert.equal(state.run.currentStepId, 'plan')
})

console.log(results.join('\n'))
console.log(`\n${results.filter((line) => line.startsWith('ok')).length} passed, ${results.filter((line) => line.startsWith('FAIL')).length} failed`)
fs.rmSync(temp, { recursive: true, force: true })
