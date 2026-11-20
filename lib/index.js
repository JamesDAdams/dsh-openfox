import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { OpenfoxStore } from './store.js'
import { collectWorkflows, findWorkflow, parseWorkflow, summarize } from './workflows.js'
import {
  COMMAND_SLUG,
  collectCommands,
  commandDirectory,
  findCommand,
  parseCommand,
  summarizeCommand,
} from './commands.js'
import { WorkflowRunner, awaitsHuman } from './executor.js'
import {
  SCHEMAS,
  addEntry,
  criteriaStats,
  entriesOf,
  knownKeys,
  removeEntry,
  schemaText,
  updateEntry,
} from './metadata.js'
import { SPEC } from './spec.js'
import { publishTodos } from './todos.js'
import { personaFor, presetForAgentId } from './personas.js'
import { criteriaViolation } from './guard.js'
import { LANGUAGES, resolveLanguage } from './i18n.js'

export { LANGUAGES, resolveLanguage }

export const name = 'openfox'

/**
 * Configuration defaults resolve against $DSH_HOME, so an empty string means
 * "use the standard location".
 */
export const Config = z.object({
  stateDir: z.string().default(''),
  userWorkflowDir: z.string().default(''),
  bundledWorkflows: z.boolean().default(true),
  allowProjectWorkflows: z.boolean().default(true),
  shellSteps: z.boolean().default(true),
  shellTimeoutMs: z.natural().min(1_000).max(600_000).default(60_000),
  maxOutputChars: z.natural().min(1_000).max(200_000).default(10_000),
  /** UI language for the plugin's own surfaces: 'auto' follows the DSH UI language. */
  language: z.string().default('auto'),
  /** Run `sub_agent` steps host-side, with the sub-agent's own preset. */
  autoDelegate: z.boolean().default(true),
  delegationTimeoutMs: z.natural().min(30_000).max(3_600_000).default(600_000),
})

/**
 * Configuration is read from the row's `config` and defaulted in `apply`.
 * It is deliberately not declared as a schemastery schema: that module is a
 * second optional peer this plugin must not require to activate.
 */

const JSON_OUTPUT = {
  schema: { type: 'json' },
  render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
}

function textOutput(renderer) {
  return {
    schema: { type: 'json' },
    render: (args, value) => [{ type: 'text', text: renderer(args, value) }],
  }
}

function homeDirectory() {
  const home = process.env.DSH_HOME
  return typeof home === 'string' && home !== '' ? home : path.join(os.homedir(), '.dsh')
}

function resolveDirectory(configured, fallback) {
  const value = typeof configured === 'string' && configured.trim() !== '' ? configured.trim() : fallback
  return path.resolve(value)
}

function agentOf(exec) {
  return exec?.agent
}

function sessionIdOf(exec) {
  const agent = agentOf(exec)
  if (agent !== undefined && agent !== null && agent.id !== undefined) return String(agent.id)
  if (exec?.sessionId !== undefined) return String(exec.sessionId)
  return 'default'
}

function cwdOf(ctx, exec) {
  const agent = agentOf(exec)
  const session = agent?.session
  if (session !== undefined && session !== null) {
    try {
      const workingDirectory = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined
      if (workingDirectory !== undefined && workingDirectory !== null) {
        const resolved = workingDirectory.get(session)
        if (typeof resolved === 'string' && resolved !== '') return resolved
      }
    } catch {
      /* the working-directory owner may not be mounted in this profile */
    }
    const direct = session.cwd ?? session.header?.cwd
    if (typeof direct === 'string' && direct !== '') return direct
  }
  if (typeof exec?.cwd === 'string' && exec.cwd !== '') return exec.cwd
  return process.cwd()
}

function stepLine(step) {
  if (step === null || step === undefined) return '(no step)'
  const detail = step.type === 'sub_agent' ? `sub_agent: ${step.subAgentType || 'default'}` : step.type
  return `${step.name} — ${detail}${step.phase ? `, phase ${step.phase}` : ''}`
}

function criteriaLine(progress) {
  const stats = progress?.criteria
  if (stats === undefined) return ''
  return `${stats.count} criteria, ${stats.pendingCount} not verified`
}

function renderView(view) {
  const lines = []
  const workflow = view.workflow
  if (workflow !== undefined) {
    const progress = view.progress ?? {}
    const counter = progress.maxIterations ? `, iteration ${progress.iterations}/${progress.maxIterations}` : ''
    lines.push(`Workflow: ${workflow.name} (${workflow.id})${counter}`)
  }
  if (view.step !== null && view.step !== undefined) lines.push(`Step: ${stepLine(view.step)}`)
  const criteria = criteriaLine(view.progress)
  if (criteria !== '') lines.push(`Progress: ${criteria}`)
  lines.push('')

  if (view.action === 'done') {
    lines.push(`Workflow completed: ${view.reason ?? 'done'}`)
    return lines.join('\n')
  }
  if (view.action === 'blocked') {
    lines.push(`Workflow blocked: ${view.reason ?? 'blocked'}`)
    return lines.join('\n')
  }
  if (view.action === 'error') {
    lines.push(`Cannot continue: ${view.reason ?? 'unknown error'}`)
    return lines.join('\n')
  }
  if (view.action === 'idle') {
    lines.push(view.reason ?? 'No workflow is running.')
    return lines.join('\n')
  }

  if (view.prompt !== undefined && view.prompt !== '') {
    lines.push(view.prompt)
    lines.push('')
  }

  if (view.action === 'user') {
    lines.push('This step needs a human decision. The OpenFox workflow bar above the composer shows')
    lines.push('one button per choice, and the click is the answer:')
    for (const choice of view.choices ?? []) lines.push(`- ${choice.label}`)
    lines.push('')
    lines.push('Do NOT restate this question in prose, do NOT call `ask_user_question` (or write its')
    lines.push('syntax as text), and do NOT suggest switching conversation: the workflow bar already')
    lines.push('asks it. A workflow "workspace" is a working directory / git worktree, not a new chat,')
    lines.push('and only the user picks it.')
    lines.push('')
    lines.push('Then call `openfox_step_done` with the chosen result — the bar does that for you when it')
    lines.push('is visible. If the user tells you the answer in chat, use that exact label.')
    return lines.join('\n')
  }

  if (view.action === 'parallel') {
    if ((view.completed ?? []).length > 0) {
      lines.push('Finished here:')
      for (const child of view.completed) lines.push(`- ${child.id}: ${child.result}`)
      lines.push('')
    }
    lines.push('Delegate these children now:')
    for (const delegation of view.delegations ?? []) {
      const type = delegation.subAgentType === '' ? '' : ` (${delegation.subAgentType})`
      lines.push(`### ${delegation.id}${type}`)
      lines.push(delegation.prompt)
      lines.push('')
    }
    lines.push(view.instruction ?? '')
    return lines.join('\n')
  }

  if (view.action === 'sub_agent') {
    const persona = personaFor(view.subAgentType ?? view.step?.subAgentType)
    if (view.autoDelegated === true) {
      // The host runs this step itself, after the turn ends: the model must not
      // spawn a second child, and must not keep working in this turn.
      lines.push(`The workflow runs the ${persona?.name ?? 'sub-agent'} step itself, with its own preset.`)
      lines.push('Do NOT call `subagent` and do NOT call `openfox_step_done`: end this turn now.')
      lines.push('The next step will be handed to you when it is ready.')
      return lines.join('\n')
    }
    const type = view.subAgentType === '' ? '' : ` of type "${view.subAgentType}"`
    lines.push(`Run this as ONE isolated sub-agent${type} with the \`subagent\` tool:`)
    lines.push('- call it exactly once, with the prompt below plus the persona;')
    lines.push('- do NOT pass `provider`, `model` or `reasoning_effort`: the default route is right;')
    lines.push('- if the call fails, do NOT retry with another model — report the failure through')
    lines.push('  `openfox_step_done` (result `failure` and the error as `content`) so the workflow can react.')
    lines.push('Then report the outcome with `openfox_step_done` (its result string and content).')
    lines.push('')
    if (persona !== undefined) {
      lines.push(`## ${persona.name} persona`)
      lines.push(persona.text)
      lines.push('')
    }
  }

  if (view.nudge !== undefined && view.nudge !== '') {
    lines.push('Nudge on re-entry:')
    lines.push(view.nudge)
    lines.push('')
  }
  if (view.instruction !== undefined && view.action !== 'sub_agent' && view.action !== 'parallel') {
    lines.push(view.instruction)
  }
  return lines.join('\n')
}

function renderList(value) {
  const lines = []
  if ((value.workflows ?? []).length === 0) {
    lines.push('No workflows found. Add one at <workspace>/.dsh/workflows/{id}.workflow.json.')
  } else {
    lines.push('Workflows (project > user > bundled):')
    for (const workflow of value.workflows) {
      const parameters = workflow.parameters.length === 0 ? '' : `, ${workflow.parameters.length} parameter(s)`
      lines.push(`- ${workflow.id} [${workflow.tier}] — ${workflow.name}: ${workflow.description}`)
      lines.push(`  ${workflow.steps} steps (${workflow.stepTypes}), entry "${workflow.entryStep}", maxIterations ${workflow.maxIterations}${parameters}`)
      lines.push(`  ${workflow.file}`)
    }
  }
  if ((value.diagnostics ?? []).length > 0) {
    lines.push('')
    lines.push('Skipped files:')
    for (const diagnostic of value.diagnostics) lines.push(`- ${diagnostic}`)
  }
  return lines.join('\n')
}

function renderCriteria(value) {
  if (typeof value.text === 'string') return value.text
  const lines = []
  if (value.keys !== undefined) {
    if (value.keys.length === 0) lines.push('No metadata keys defined yet.')
    for (const key of value.keys) lines.push(`- ${key}: ${value.counts[key]} item(s)`)
  }
  if (value.entries !== undefined) {
    lines.push(JSON.stringify(value.entries, null, 2))
  }
  if (value.note !== undefined) lines.push(value.note)
  if (value.criteria !== undefined) lines.push(`Criteria: ${value.criteria.count} total, ${value.criteria.pendingCount} not verified.`)
  return lines.join('\n')
}

export function apply(ctx, config = {}) {
  return start(ctx, config ?? {})
}

function start(ctx, settings) {
  const stateDirectory = resolveDirectory(settings.stateDir, path.join(homeDirectory(), 'openfox', 'state'))
  const userWorkflowDirectory = resolveDirectory(settings.userWorkflowDir, path.join(homeDirectory(), 'workflows'))
  const bundledDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'workflows')

  const store = new OpenfoxStore(stateDirectory)
  const commandsDirectory = resolveDirectory(settings.userCommandDir, path.join(homeDirectory(), 'openfox', 'commands'))

  const collectCommandsFor = (cwd) => collectCommands({ cwd, globalDir: commandsDirectory })

  /** The parent session a spawned sub-agent runs under, read from every shape the host uses. */
  const parentSessionOf = (agent) => {
    const session = agent?.session
    const header = session?.header
    const origin = header?.origin ?? session?.origin
    const depth = header?.delegationDepth ?? session?.delegationDepth
    // A fork also carries `parentSession`, but it owns its own document.
    if (origin !== 'subagent' && (typeof depth !== 'number' || depth <= 0)) return undefined
    for (const candidate of [header?.parentSession, header?.parent, session?.parentSession, agent?.parent?.id]) {
      if (typeof candidate === 'string' && candidate !== '') return candidate
    }
    return undefined
  }

  /**
   * The session that owns the OpenFox document a call acts on.
   *
   * A spawned sub-agent gets its own session id, so the verifier's verdicts used to
   * land in an empty store of their own and the parent run never saw them. Following
   * `parentSession` up to the root keeps every role writing the same criteria.
   */
  const ownerSessionId = (exec) => {
    let id = sessionIdOf(exec)
    let agent = agentOf(exec)
    const seen = new Set()
    for (let depth = 0; depth < 8; depth += 1) {
      if (seen.has(id) === true) break
      seen.add(id)
      const parent = parentSessionOf(agent)
      if (parent === undefined) break
      id = parent
      agent = liveAgent(parent)
    }
    return id
  }

  /**
   * Mirror the acceptance criteria into the native Todo panel on every tool call.
   * The projection is last-wins over the session, so re-publishing keeps the strip
   * showing the same contract the workflow gates on.
   */
  const syncTodos = (exec) => {
    try {
      publishTodos(agentOf(exec), store.read(ownerSessionId(exec)))
    } catch {
      // Presentational only: never fail a workflow call for the panel.
    }
  }

  /**
   * OpenFox switches the session's agent when a workflow takes over, so the
   * header no longer says "planner" while the builder is working.
   *
   * `agentPresets.select()` refuses with `agent-presets/locked` as soon as the
   * session has a finished turn. This plugin deliberately overrides that rule: a
   * failed select is followed by `agentPresets.recompose()`, which is the step
   * `select()` performs internally (mount the preset on the agent context and let the
   * host re-resolve the tools), minus the "session already started" guard. The tools
   * and persona switch at once; the header label comes from the session log and only
   * updates on reload, where the plugin re-applies the rebind on the next start/step.
   */
  const switchPreset = async (agent, agentId) => {
    const target = presetForAgentId(agentId)
    if (target === undefined || agent === undefined || agent === null) return { target, via: 'none' }
    let agentPresets
    try {
      agentPresets = typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined
    } catch {
      agentPresets = undefined
    }
    if (agentPresets === undefined || agentPresets === null) return { target, via: 'none' }

    try {
      if (typeof agentPresets.select === 'function') {
        const committed = await agentPresets.select(agent, target)
        return { target: String(committed ?? target), via: 'select' }
      }
    } catch {
      /* agent-presets/locked — the rebind below is the override */
    }

    try {
      if (typeof agentPresets.recompose === 'function' && agent.ctx !== undefined && agent.ctx !== null) {
        const mounted = await agentPresets.recompose(agent.ctx, target)
        // `select` would have logged the switch; do it here so the session header,
        // the projection and a later resume agree with the composition we just made.
        // The builder also needs a writable sandbox, which planner sessions start without.
        try {
          const session = agent.session
          const current = typeof agentPresets.presetForSession === 'function' ? agentPresets.presetForSession(session) : undefined
          if (session !== undefined && session !== null && typeof session.append === 'function' && current !== target) {
            session.append('agent-preset/selected', { agentPreset: target })
            if (target === 'openfox-builder') session.append('sandbox/mode', { mode: 'workspace-write' })
          }
        } catch {
          /* the log stays as it is; the tools are already switched */
        }
        return { target: String(mounted?.id ?? target), via: 'recompose' }
      }
    } catch (error) {
      return { target, via: 'failed', error: error instanceof Error ? error.message : String(error) }
    }
    return { target, via: 'none' }
  }

  const presetSwitchFailed = (result) => result === undefined || (result.via !== 'select' && result.via !== 'recompose')

  /** The agent a run should be driven by: the step's own, else OpenFox's builder. */
  const runPresetAgent = (view) => {
    const fromStep = view?.step?.agentId
    return typeof fromStep === 'string' && fromStep.trim() !== '' ? fromStep : 'openfox-builder'
  }

  /** Presets that cannot write files: a run started there can only explore. */
  const READ_ONLY_PRESETS = new Set(['openfox-planner'])

  /** The live agent for a session id, from plugin scope (routes use their own). */
  const liveAgent = (sessionId) => {
    if (typeof sessionId !== 'string' || sessionId === '') return undefined
    try {
      const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      return agents?.get?.(sessionId)
    } catch {
      return undefined
    }
  }

  /**
   * Pin the session title. The host's title provider runs over the whole conversation
   * and used to rename a run to "Verifier for …" as soon as a delegation appeared; the
   * latest `session/title` event wins, so writing it here keeps the workflow's name.
   */
  const pinTitle = (agent, title) => {
    try {
      const session = agent?.session
      const name = String(title ?? '').trim()
      if (session === undefined || session === null || typeof session.append !== 'function' || name === '') return
      session.append('session/title', { title: name, messageSeqs: [], source: { kind: 'fallback' } })
    } catch {
      /* cosmetic only */
    }
  }

  /** The last assistant text a child session produced. */
  const childOutput = (childId) => {
    try {
      if (typeof childId !== 'string' || childId === '') return ''
      const child = liveAgent(childId)
      const events = typeof child?.session?.snapshotEvents === 'function' ? child.session.snapshotEvents() : []
      for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index]
        if (event?.type !== 'assistant/message') continue
        const content = event?.data?.message?.content ?? event?.data?.content ?? []
        const text = Array.isArray(content)
          ? content
              .filter((part) => part?.type === 'text' && typeof part.text === 'string')
              .map((part) => part.text)
              .join('\n')
          : ''
        if (text.trim() !== '') return text
      }
    } catch {
      /* fall through */
    }
    return ''
  }

  /**
   * OpenFox's executor launches sub-agents itself, with the agent's own preset. This
   * harness' `subagent` tool has no preset argument, so the plugin starts the child
   * through the sub-agent service and binds `agentPreset` on the way in. Returns null
   * when the host does not expose those services: the step then stays with the model,
   * exactly as before.
   */
  const delegateStep = async (sessionId, cwd, view) => {
    if (settings.autoDelegate === false) return null
    const parent = liveAgent(sessionId)
    let subagents
    try {
      subagents = typeof ctx.get === 'function' ? ctx.get('subagents') : undefined
    } catch {
      subagents = undefined
    }
    if (parent === undefined || parent === null) return null
    if (subagents === undefined || subagents === null || typeof subagents.startActivation !== 'function') return null

    const persona = personaFor(view?.subAgentType ?? view?.step?.subAgentType)
    const prompt = `${String(view?.prompt ?? '')}\n\n## ${persona?.name ?? 'Role'} persona\n${persona?.text ?? ''}`.trim()
    const controller = new AbortController()
    const timeoutMs = Math.max(30_000, Number(settings.delegationTimeoutMs) || 600_000)
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const activation = await subagents.startActivation({
        provider: 'spawn',
        label: String(view?.step?.name ?? 'OpenFox sub-agent'),
        request: {
          cwd,
          agentPreset: persona?.id,
          prompt: [{ type: 'text', text: prompt }],
          parent,
        },
        signal: controller.signal,
        delivery: 'parent',
      })
      if (typeof subagents.waitForChildren === 'function') await subagents.waitForChildren(parent)
      const childId = String(activation?.childId ?? activation?.id ?? '')
      const content = childOutput(childId)
      return { result: 'success', content: content === '' ? `The ${persona?.name ?? 'sub-agent'} finished.` : content }
    } catch (error) {
      return {
        result: 'failure',
        content: `Delegation failed: ${error instanceof Error ? error.message : String(error)}`,
      }
    } finally {
      clearTimeout(timer)
    }
  }

  /** Run every consecutive sub-agent step host-side, then hand back the next view. */
  const automate = async (sessionId, cwd, view) => {
    let current = view
    for (let guard = 0; guard < 8 && current?.action === 'sub_agent'; guard += 1) {
      const outcome = await delegateStep(sessionId, cwd, current)
      if (outcome === null) return current
      const next = await runner.stepDone({ sessionId, cwd, result: outcome.result, content: outcome.content })
      if (next?.action === 'error') return current
      current = next
    }
    return current
  }

  /**
   * A tool call runs INSIDE the model's turn, so delegating there starts the verifier
   * while the builder is still talking. Wait for the turn boundary, then run the
   * sub-agent steps and hand the next step back to the model.
   */
  const scheduled = new Set()

  const scheduleAutomation = (sessionId, cwd) => {
    if (typeof sessionId !== 'string' || sessionId === '' || scheduled.has(sessionId)) return
    scheduled.add(sessionId)
    const startedAt = Date.now()
    const stop = () => {
      scheduled.delete(sessionId)
      clearInterval(timer)
    }
    const timer = setInterval(() => {
      void (async () => {
        try {
          const agent = liveAgent(sessionId)
          if (agent === undefined || agent === null) {
            stop()
            return
          }
          let open = false
          try {
            const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
            const boundary = agents?.turnBoundaryOf?.(agent.session)
            open = boundary !== undefined && boundary !== null && boundary.openTurnStartSeq !== null
          } catch {
            open = false
          }
          if (open && Date.now() - startedAt < 900_000) return
          stop()

          const view = runner.status({ sessionId, cwd })
          if (view?.action !== 'sub_agent') return
          const resolved = await automate(sessionId, cwd, view)
          pinTitle(agent, resolved?.workflow?.name)
          if (resolved?.action === 'sub_agent' && typeof agent.followup === 'function') {
            // The host refused to start the child: let the model delegate it, as before.
            agent.followup(await buildUserMessage(renderView(resolved)))
            syncTodos({ agent })
            return
          }
          if (
            resolved?.status === 'running' &&
            !awaitsHuman(resolved) &&
            typeof agent.followup === 'function'
          ) {
            agent.followup(await buildUserMessage(renderView(resolved)))
          }
          syncTodos({ agent })
        } catch {
          stop()
        }
      })()
    }, 600)
    if (typeof timer.unref === 'function') timer.unref()
  }


  const PLANNER_MODE_MESSAGE =
    'Le passage en « OpenFox builder » a échoué pour cette session : `agent-presets/locked` refuse le preset et `agentPresets.recompose` n’a pas pu être appliqué. ' +
    'Relance le Harness (le bundle doit être rechargé) puis réessaie depuis le bouton Build & Verify.'

  /** The preset a live Agent runs right now, or null when it cannot be read. */
  const sessionPreset = (agent) => {
    if (agent === undefined || agent === null) return null
    try {
      const agentPresets = typeof ctx.get === 'function' ? ctx.get('agentPresets') : undefined
      if (agentPresets === undefined || agentPresets === null) return null
      const id =
        typeof agentPresets.composedPreset === 'function' ? agentPresets.composedPreset(agent.ctx) : undefined
      return typeof id === 'string' && id !== '' ? id : null
    } catch {
      return null
    }
  }

  /** The blocking preset id when this session cannot implement, else null. */
  const readOnlyPreset = (agent) => {
    const preset = sessionPreset(agent)
    return preset !== null && READ_ONLY_PRESETS.has(preset) ? preset : null
  }

  const runnerSettings = {
    shellSteps: settings.shellSteps !== false,
    shellTimeoutMs: settings.shellTimeoutMs ?? 60_000,
    maxOutputChars: settings.maxOutputChars ?? 10_000,
  }

  const collect = (cwd) =>
    collectWorkflows({
      cwd,
      userDir: userWorkflowDirectory,
      bundledDir: bundledDirectory,
      includeBundled: settings.bundledWorkflows !== false,
      includeProject: settings.allowProjectWorkflows !== false,
    })

  const runner = new WorkflowRunner({
    store,
    config: runnerSettings,
    resolveWorkflow: (id) => {
      const collection = collect(process.cwd())
      return findWorkflow(collection, id)
    },
    logger: ctx.logger,
  })

  /**
   * Build a model-visible user message. `dsh-llm` is imported lazily so a missing
   * package degrades to the plain shape instead of breaking plugin activation.
   */
  const buildUserMessage = async (text) => {
    try {
      const llm = await import('@deepseek-ai/dsh-llm')
      if (typeof llm.createUserMessage === 'function') {
        return llm.createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
      }
    } catch {
      /* fall through to the literal shape */
    }
    return { role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } }
  }

  /**
   * `/openfox [list|status|start <id>]` — the human entry point: it starts the run and
   * hands the waiting step to the model, so a UI click can begin real work.
   */
  const runOpenfoxCommand = async (invocation) => {
    const agent = invocation?.agent
    const sessionId = agent?.id === undefined ? 'default' : String(agent.id)
    const cwd = cwdOf(ctx, { agent })
    const raw = String(invocation?.rawInput ?? '').trim()
    const parts = raw === '' ? [] : raw.split(/\s+/)
    const verb = parts[0] ?? ''
    const argument = parts.slice(1).join(' ').trim()

    if (verb === '' || verb === 'list') {
      const collection = collect(cwd)
      const lines = collection.workflows.map((item) => {
        const summary = summarize(item.def)
        return `- ${summary.id} [${item.tier}] — ${summary.name}: ${summary.description}`
      })
      return {
        kind: 'success',
        text: [
          `OpenFox workflows for ${cwd}:`,
          ...(lines.length === 0 ? ['(none)'] : lines),
          '',
          'Usage: /openfox start <id>, /openfox status',
        ].join('\n'),
      }
    }

    if (verb === 'status') {
      return { kind: 'success', text: renderView(runner.status({ sessionId, cwd })) }
    }

    if (verb === 'run') {
      if (argument === '') {
        return { kind: 'error', text: 'Usage: /openfox run <id> — open the Commands tab to see the available ids.' }
      }
      const found = findCommand(collectCommandsFor(cwd), argument)
      if (found === undefined) {
        return { kind: 'error', text: `No OpenFox command "${argument}". Open the Commands tab to list them.` }
      }
      const prompt = String(found.def.prompt ?? '')
      if (agent !== undefined && agent !== null && typeof agent.followup === 'function') {
        agent.followup(await buildUserMessage(prompt))
      }
      return { kind: 'success', text: `Ran OpenFox command "${argument}".` }
    }

    if (verb !== 'start') {
      return {
        kind: 'error',
        text: `Unknown /openfox action "${verb}". Usage: /openfox [list|status|start <id>|run <id>]`,
      }
    }

    if (argument === '') {
      return { kind: 'error', text: 'Usage: /openfox start <id> — run /openfox list to see the ids.' }
    }

    const item = findWorkflow(collect(cwd), argument)
    if (item === undefined) {
      return { kind: 'error', text: `No OpenFox workflow "${argument}". Run /openfox list.` }
    }
    // Force the switch before starting: the build phase needs the builder's tools.
    const forced = await switchPreset(agent, 'openfox-builder')
    if (presetSwitchFailed(forced) && readOnlyPreset(agent) !== null) {
      return { kind: 'error', text: PLANNER_MODE_MESSAGE }
    }

    const view = await runner.start({ sessionId, cwd, workflow: item, params: {} })
    const rendered = renderView(view)
    await switchPreset(agent, runPresetAgent(view))

    if (
      !awaitsHuman(view) &&
      view.status === 'running' &&
      agent !== undefined &&
      agent !== null &&
      typeof agent.followup === 'function'
    ) {
      agent.followup(await buildUserMessage(rendered))
    }

    return { kind: view.action === 'blocked' ? 'error' : 'success', text: rendered }
  }

  /** Republish the Todo panel after a command, exactly like the tool path does. */
  const openfoxCommand = async (invocation) => {
    try {
      return await runOpenfoxCommand(invocation)
    } finally {
      syncTodos(invocation)
    }
  }

  ctx.inject(['commands'], (commandCtx) => {
    const dispose = commandCtx.commands.register({
      definitionId: 'dsh-openfox',
      name: 'openfox',
      description: 'List, start or inspect an OpenFox workflow',
      input: { hint: '[list|status|start <id>]', attachments: false },
      handler: openfoxCommand,
    })
    commandCtx.effect(() => () => {
      if (typeof dispose === 'function') dispose()
    })
  })

  ctx.inject(['webServer'], (webCtx) => {
    const server = typeof webCtx.get === 'function' ? webCtx.get('webServer') : undefined
    if (server === undefined || server === null) return

    const SCOPES = new Set(['project', 'global'])
    const SLUG = /^[a-z0-9][a-z0-9-]*$/

    /** Resolve the workspace of one session, so the panel sees its project tier. */
    const cwdForSession = (sessionId) => {
      try {
        const agents = typeof webCtx.get === 'function' ? webCtx.get('agents') : undefined
        const agent = sessionId === '' ? undefined : agents?.get?.(sessionId)
        const session = agent?.session
        if (session !== undefined && session !== null) {
          const workingDirectory = typeof webCtx.get === 'function' ? webCtx.get('workingDirectory') : undefined
          const resolved = workingDirectory?.get?.(session)
          if (typeof resolved === 'string' && resolved !== '') return resolved
          if (typeof session.cwd === 'string' && session.cwd !== '') return session.cwd
        }
      } catch {
        /* fall back to the host directory */
      }
      return process.cwd()
    }

    const query = (req) => {
      try {
        return new URL(req?.url ?? '', 'http://localhost').searchParams
      } catch {
        return new URLSearchParams()
      }
    }

    const sendJson = (res, status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(payload))
    }

    const readJsonBody = (req) =>
      new Promise((resolve) => {
        const chunks = []
        let size = 0
        req.on('data', (chunk) => {
          size += chunk.length
          if (size > 2_000_000) {
            resolve(undefined)
            return
          }
          chunks.push(chunk)
        })
        req.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
          } catch {
            resolve(undefined)
          }
        })
        req.on('error', () => resolve(undefined))
      })

    const directoryFor = (scope, cwd) =>
      scope === 'project' ? path.join(cwd, '.dsh', 'workflows') : userWorkflowDirectory

    /** The live agent of one session, so a UI click can hand it the next step. */
    const agentFor = (sessionId) => {
      if (typeof sessionId !== 'string' || sessionId === '') return undefined
      try {
        const agents = typeof webCtx.get === 'function' ? webCtx.get('agents') : undefined
        return agents?.get?.(sessionId)
      } catch {
        return undefined
      }
    }

    /** The shape the client bar needs: no prompts, no internal run state. */
    const publicView = (view) => {
      if (view === null || typeof view !== 'object') return null
      if (view.action === 'idle') return null
      return {
        action: String(view.action ?? ''),
        status: String(view.status ?? ''),
        workflow: view.workflow ?? null,
        step: view.step ?? null,
        choices: Array.isArray(view.choices) ? view.choices : [],
        progress: view.progress ?? null,
        reason: String(view.reason ?? ''),
      }
    }

    /** Start, continue or abort a run, then push the waiting step to the model. */
    const advance = async (sessionId, view) => {
      const agent = agentFor(sessionId)
      // Sub-agent steps are executed here, with their OpenFox preset; only the steps
      // that need the model are handed over.
      const resolved = await automate(sessionId, cwdForSession(sessionId), view)
      pinTitle(agent, resolved?.workflow?.name ?? view?.workflow?.name)
      await switchPreset(agent, runPresetAgent(resolved))
      const rendered = renderView(resolved)
      if (
        !awaitsHuman(resolved) &&
        resolved?.status === 'running' &&
        agent !== undefined &&
        agent !== null &&
        typeof agent.followup === 'function'
      ) {
        agent.followup(await buildUserMessage(rendered))
      }
      syncTodos({ agent })
      return rendered
    }

    /** Locate one workflow file across the three tiers, highest priority first. */
    const locate = (id, cwd) => {
      const candidates = [
        ['project', path.join(cwd, '.dsh', 'workflows')],
        ['global', userWorkflowDirectory],
        ['bundled', bundledDirectory],
      ]
      for (const [scope, directory] of candidates) {
        const file = path.join(directory, `${id}.workflow.json`)
        try {
          if (fs.existsSync(file)) return { scope, file, text: fs.readFileSync(file, 'utf8') }
        } catch {
          /* keep looking */
        }
      }
      return undefined
    }

    const routes = [
      {
        kind: 'exact',
        path: '/api/dsh-openfox/config',
        handler: (_req, res) => {
          sendJson(res, 200, { language: resolveLanguage(settings.language), languages: LANGUAGES })
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/workflows',
        handler: (req, res) => {
          const params = query(req)
          const cwd = cwdForSession(params.get('session') ?? '')
          const collection = collect(cwd)
          sendJson(res, 200, {
            cwd,
            workflows: collection.workflows.map((item) => ({ ...summarize(item.def), tier: item.tier, file: item.file })),
            diagnostics: collection.diagnostics,
          })
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/workflow',
        handler: (req, res) => {
          const params = query(req)
          const id = params.get('id') ?? ''
          const cwd = cwdForSession(params.get('session') ?? '')
          const found = locate(id, cwd)
          if (found === undefined) {
            sendJson(res, 404, { ok: false, message: `No workflow "${id}".` })
            return
          }
          sendJson(res, 200, { ok: true, id, scope: found.scope, file: found.file, text: found.text })
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/workflow/save',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const scope = String(body.scope ?? '')
          const text = typeof body.text === 'string' ? body.text : ''
          if (!SCOPES.has(scope)) {
            sendJson(res, 400, { ok: false, message: 'scope must be "project" or "global".' })
            return
          }

          const parsed = parseWorkflow(text)
          if (parsed.error !== undefined) {
            sendJson(res, 400, { ok: false, message: `Invalid workflow: ${parsed.error}` })
            return
          }
          const id = String(parsed.def.metadata.id ?? '')
          if (!SLUG.test(id)) {
            sendJson(res, 400, { ok: false, message: `metadata.id "${id}" must match [a-z0-9-].` })
            return
          }

          const cwd = cwdForSession(String(body.session ?? ''))
          const directory = directoryFor(scope, cwd)
          try {
            fs.mkdirSync(directory, { recursive: true })
            const file = path.join(directory, `${id}.workflow.json`)
            fs.writeFileSync(file, `${JSON.stringify(parsed.def, null, 2)}\n`, 'utf8')
            sendJson(res, 200, { ok: true, id, scope, file })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/workflow/delete',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const scope = String(body.scope ?? '')
          const id = String(body.id ?? '')
          if (!SCOPES.has(scope)) {
            sendJson(res, 400, { ok: false, message: 'scope must be "project" or "global".' })
            return
          }
          if (!SLUG.test(id)) {
            sendJson(res, 400, { ok: false, message: `Invalid id "${id}".` })
            return
          }

          const cwd = cwdForSession(String(body.session ?? ''))
          const file = path.join(directoryFor(scope, cwd), `${id}.workflow.json`)
          try {
            if (!fs.existsSync(file)) {
              sendJson(res, 404, { ok: false, message: `No ${scope} workflow "${id}".` })
              return
            }
            fs.rmSync(file)
            sendJson(res, 200, { ok: true, id, scope })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/workflow/duplicate',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const sourceId = String(body.id ?? '')
          const newId = String(body.newId ?? '')
          const scope = String(body.scope ?? 'global')
          if (!SLUG.test(newId)) {
            sendJson(res, 400, { ok: false, message: `New id "${newId}" must match [a-z0-9-].` })
            return
          }
          if (!SCOPES.has(scope)) {
            sendJson(res, 400, { ok: false, message: 'scope must be "project" or "global".' })
            return
          }

          const cwd = cwdForSession(String(body.session ?? ''))
          const found = locate(sourceId, cwd)
          if (found === undefined) {
            sendJson(res, 404, { ok: false, message: `No workflow "${sourceId}".` })
            return
          }

          const parsed = parseWorkflow(found.text)
          if (parsed.error !== undefined) {
            sendJson(res, 400, { ok: false, message: `Source is invalid: ${parsed.error}` })
            return
          }

          const copy = {
            ...parsed.def,
            metadata: { ...parsed.def.metadata, id: newId, name: `${parsed.def.metadata.name ?? sourceId} (copy)` },
          }
          try {
            const directory = directoryFor(scope, cwd)
            fs.mkdirSync(directory, { recursive: true })
            const file = path.join(directory, `${newId}.workflow.json`)
            fs.writeFileSync(file, `${JSON.stringify(copy, null, 2)}\n`, 'utf8')
            sendJson(res, 200, { ok: true, id: newId, scope, file })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/session',
        handler: (req, res) => {
          const sessionId = query(req).get('session') ?? ''
          const cwd = cwdForSession(sessionId)
          const view = runner.status({ sessionId, cwd })
          const collection = collect(cwd)
          const preferred = findWorkflow(collection, 'default') ?? collection.workflows[0]
          const preset = sessionPreset(agentFor(sessionId))
          sendJson(res, 200, {
            ok: true,
            cwd,
            preset,
            readOnly: preset !== null && READ_ONLY_PRESETS.has(preset),
            message: preset !== null && READ_ONLY_PRESETS.has(preset) ? PLANNER_MODE_MESSAGE : '',
            criteria: Array.isArray(view.criteria) ? view.criteria : [],
            run: publicView(view),
            launcher:
              preferred === undefined
                ? null
                : {
                    id: String(preferred.def.metadata.id),
                    name: String(preferred.def.metadata.name ?? preferred.def.metadata.id),
                    color: String(preferred.def.metadata.color ?? ''),
                  },
          })
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/start',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const sessionId = String(body.session ?? '')
          const id = String(body.id ?? '')
          const cwd = cwdForSession(sessionId)
          const agent = agentFor(sessionId)
          // Force the builder composition first: a planner session cannot implement.
          const forced = await switchPreset(agent, 'openfox-builder')
          if (presetSwitchFailed(forced) && readOnlyPreset(agent) !== null) {
            const detail = forced.error === undefined ? '' : ` (détail : ${forced.error})`
            sendJson(res, 409, { ok: false, message: `${PLANNER_MODE_MESSAGE}${detail}`, code: 'agent-preset/read-only' })
            return
          }
          const item = findWorkflow(collect(cwd), id)
          if (item === undefined) {
            sendJson(res, 404, { ok: false, message: `No workflow "${id}".` })
            return
          }
          try {
            const view = await runner.start({ sessionId, cwd, workflow: item, params: body.params ?? {} })
            const text = await advance(sessionId, view)
            sendJson(res, 200, { ok: true, run: publicView(view), text })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/step',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const sessionId = String(body.session ?? '')
          const result = typeof body.result === 'string' ? body.result : ''
          const cwd = cwdForSession(sessionId)
          try {
            const view = await runner.stepDone({ sessionId, cwd, result })
            if (view.action === 'error') {
              sendJson(res, 409, { ok: false, message: String(view.reason ?? 'cannot continue') })
              return
            }
            const text = await advance(sessionId, view)
            sendJson(res, 200, { ok: true, run: publicView(view), text })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/abort',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const sessionId = String(body.session ?? '')
          try {
            const view = await runner.abort({ sessionId })
            syncTodos({ agent: agentFor(sessionId) })
            sendJson(res, 200, { ok: true, run: publicView(view) })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/command',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const sessionId = String(body.session ?? '')
          const id = String(body.id ?? '')
          const cwd = cwdForSession(sessionId)
          const found = findCommand(collectCommandsFor(cwd), id)
          if (found === undefined) {
            sendJson(res, 404, { ok: false, message: `No command "${id}".` })
            return
          }
          const agent = agentFor(sessionId)
          if (agent === undefined || agent === null || typeof agent.followup !== 'function') {
            sendJson(res, 409, { ok: false, message: 'This session has no live agent.' })
            return
          }
          try {
            agent.followup(await buildUserMessage(String(found.def.prompt ?? '')))
            sendJson(res, 200, { ok: true })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/commands',
        handler: (req, res) => {
          const cwd = cwdForSession(query(req).get('session') ?? '')
          const collection = collectCommandsFor(cwd)
          sendJson(res, 200, {
            cwd,
            commands: collection.commands.map((item) => summarizeCommand(item)),
            diagnostics: collection.diagnostics,
          })
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/command',
        handler: (req, res) => {
          const params = query(req)
          const scope = params.get('scope') ?? 'global'
          const id = params.get('id') ?? ''
          if (!SCOPES.has(scope) || !COMMAND_SLUG.test(id)) {
            sendJson(res, 400, { ok: false, message: 'A valid id and scope are required.' })
            return
          }
          const cwd = cwdForSession(params.get('session') ?? '')
          const file = path.join(commandDirectory(scope, { cwd, globalDir: commandsDirectory }), `${id}.command.json`)
          try {
            if (!fs.existsSync(file)) {
              sendJson(res, 404, { ok: false, message: `No ${scope} command "${id}".` })
              return
            }
            sendJson(res, 200, { ok: true, id, scope, file, command: JSON.parse(fs.readFileSync(file, 'utf8')) })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/command/save',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const scope = String(body.scope ?? '')
          if (!SCOPES.has(scope)) {
            sendJson(res, 400, { ok: false, message: 'scope must be "project" or "global".' })
            return
          }
          const candidate = {
            id: String(body.id ?? ''),
            name: String(body.name ?? body.id ?? ''),
            description: String(body.description ?? ''),
            prompt: String(body.prompt ?? ''),
          }
          const parsed = parseCommand(JSON.stringify(candidate))
          if (parsed.error !== undefined) {
            sendJson(res, 400, { ok: false, message: parsed.error })
            return
          }
          const cwd = cwdForSession(String(body.session ?? ''))
          const directory = commandDirectory(scope, { cwd, globalDir: commandsDirectory })
          try {
            fs.mkdirSync(directory, { recursive: true })
            const file = path.join(directory, `${candidate.id}.command.json`)
            fs.writeFileSync(file, `${JSON.stringify(candidate, null, 2)}\n`, 'utf8')
            sendJson(res, 200, { ok: true, id: candidate.id, scope, file })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/command/delete',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const scope = String(body.scope ?? '')
          const id = String(body.id ?? '')
          if (!SCOPES.has(scope) || !COMMAND_SLUG.test(id)) {
            sendJson(res, 400, { ok: false, message: 'A valid id and scope are required.' })
            return
          }
          const cwd = cwdForSession(String(body.session ?? ''))
          const file = path.join(commandDirectory(scope, { cwd, globalDir: commandsDirectory }), `${id}.command.json`)
          try {
            if (!fs.existsSync(file)) {
              sendJson(res, 404, { ok: false, message: `No ${scope} command "${id}".` })
              return
            }
            fs.rmSync(file)
            sendJson(res, 200, { ok: true, id, scope })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/api/dsh-openfox/command/duplicate',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (body === undefined) {
            sendJson(res, 400, { ok: false, message: 'Malformed JSON body.' })
            return
          }
          const id = String(body.id ?? '')
          const newId = String(body.newId ?? '')
          const scope = String(body.scope ?? 'global')
          const targetScope = String(body.targetScope ?? scope)
          if (!COMMAND_SLUG.test(newId) || !SCOPES.has(scope) || !SCOPES.has(targetScope)) {
            sendJson(res, 400, { ok: false, message: 'A valid id, scope and target scope are required.' })
            return
          }
          const cwd = cwdForSession(String(body.session ?? ''))
          const source = path.join(commandDirectory(scope, { cwd, globalDir: commandsDirectory }), `${id}.command.json`)
          try {
            if (!fs.existsSync(source)) {
              sendJson(res, 404, { ok: false, message: `No ${scope} command "${id}".` })
              return
            }
            const sourceDef = JSON.parse(fs.readFileSync(source, 'utf8'))
            const copy = { ...sourceDef, id: newId, name: `${sourceDef.name ?? id} (copy)` }
            const directory = commandDirectory(targetScope, { cwd, globalDir: commandsDirectory })
            fs.mkdirSync(directory, { recursive: true })
            const file = path.join(directory, `${newId}.command.json`)
            fs.writeFileSync(file, `${JSON.stringify(copy, null, 2)}\n`, 'utf8')
            sendJson(res, 200, { ok: true, id: newId, scope: targetScope, file })
          } catch (error) {
            sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      },
    ]

    const disposers = routes.map((route) => server.register(route))
    webCtx.effect(() => () => {
      for (const dispose of disposers) {
        if (typeof dispose === 'function') dispose()
      }
    })
  })

  ctx.inject(['tools'], (toolCtx) => {
    const disposers = []

    /** Register a tool, then republish the criteria list after every call. */
    const registerTool = (definition) => {
      const wrapped = {
        ...definition,
        async execute(args, exec) {
          try {
            return await definition.execute(args, exec)
          } finally {
            syncTodos(exec)
          }
        },
      }
      disposers.push(toolCtx.tools.register(wrapped))
    }

    registerTool(defineTool({
          name: 'openfox_workflow_list',
          description:
            'List the OpenFox workflows available to this workspace, merged from <workspace>/.dsh/workflows (highest priority), $DSH_HOME/workflows and the bundled defaults. Reports skipped files with the reason. Start here before running or authoring a workflow.',
          parameters: {},
          output: textOutput((_args, value) => renderList(value)),
          async execute(_args, exec) {
            const cwd = cwdOf(ctx, exec)
            const collection = collect(cwd)
            return {
              cwd,
              workflows: collection.workflows.map((item) => ({ ...summarize(item.def), tier: item.tier, file: item.file })),
              diagnostics: collection.diagnostics,
            }
          },
          presentCall: () => ({ card: 'generic', title: 'List OpenFox workflows', kind: 'other' }),
    }))

    registerTool(defineTool({
          name: 'openfox_workflow_get',
          description:
            'Read one OpenFox workflow definition by id. Returns the resolved file path, its tier and the parsed JSON, so a workflow can be inspected, reviewed or forked. Use `raw` to get only the JSON document.',
          parameters: {
            id: { type: 'string', required: true, description: 'Workflow id — the metadata.id / filename stem.' },
            raw: { type: 'boolean', description: 'Return only the workflow JSON document.' },
          },
          output: JSON_OUTPUT,
          async execute(args, exec) {
            const cwd = cwdOf(ctx, exec)
            const item = findWorkflow(collect(cwd), args.id)
            if (item === undefined) {
              throw new Error(`OpenFox: no workflow "${String(args.id)}" in this workspace. Call openfox_workflow_list.`)
            }
            if (args.raw === true) return item.def
            return { id: item.def.metadata.id, tier: item.tier, file: item.file, summary: summarize(item.def), definition: item.def }
          },
          presentCall: (args) => ({ card: 'generic', title: `Read OpenFox workflow ${args.id}`, kind: 'other' }),
    }))

    registerTool(defineTool({
          name: 'openfox_workflow_spec',
          description:
            'Return the OpenFox workflow authoring reference: file format, all five step types, transition conditions, template variables, sub-groups and the acceptance-criteria contract. Read this before writing or editing a .workflow.json file.',
          parameters: {},
          output: textOutput(() => SPEC),
          async execute() {
            return { text: SPEC }
          },
          presentCall: () => ({ card: 'generic', title: 'OpenFox workflow reference', kind: 'other' }),
    }))

    registerTool(defineTool({
          name: 'openfox_workflow_start',
          description:
            'Start a workflow from its entry step. Shell steps run immediately; an agent, sub_agent or user step stops and returns what to do next. Then call openfox_step_done when that step is finished. Pass `params` to fill the workflow launch parameters and `sub_group` to run one labelled slice.',
          parameters: {
            id: { type: 'string', required: true, description: 'Workflow id from openfox_workflow_list.' },
            params: {
              type: 'object',
              additionalProperties: true,
              description: 'Launch parameters keyed by metadata.parameters id.',
            },
            sub_group: { type: 'string', description: 'Run only the steps tagged with this subGroup.' },
          },
          output: textOutput((_args, value) => renderView(value)),
          async execute(args, exec) {
            const cwd = cwdOf(ctx, exec)
            const item = findWorkflow(collect(cwd), args.id)
            if (item === undefined) {
              throw new Error(`OpenFox: no workflow "${String(args.id)}" in this workspace. Call openfox_workflow_list.`)
            }
            const agent = agentOf(exec)
            const forced = await switchPreset(agent, 'openfox-builder')
            if (presetSwitchFailed(forced) && readOnlyPreset(agent) !== null) {
              throw new Error(`OpenFox: ${PLANNER_MODE_MESSAGE}`)
            }
            const started = await runner.start({
              sessionId: sessionIdOf(exec),
              cwd,
              workflow: item,
              params: args.params,
              subGroup: args.sub_group,
            })
            pinTitle(agentOf(exec), started?.workflow?.name)
            if (started?.action === 'sub_agent' && settings.autoDelegate !== false) {
              scheduleAutomation(sessionIdOf(exec), cwd)
              return { ...started, autoDelegated: true }
            }
            return started
          },
          presentCall: (args) => ({ card: 'generic', title: `Start OpenFox workflow ${args.id}`, kind: 'other' }),
    }))

    registerTool(defineTool({
          name: 'openfox_step_done',
          description:
            'Finish the workflow step that is currently waiting, then advance to the next one. Pass `result` when the next transition branches on the outcome (agent steps default to "completed", sub_agent to "success", user gates to "continue"). For a parallel step with sub_agent children, pass `children` instead.',
          parameters: {
            result: { type: 'string', description: 'Outcome string the transitions match, e.g. "success", "failed" or a user choice.' },
            content: { type: 'string', description: 'Text the next step reads through {{stepOutput.content}}.' },
            children: {
              type: 'object',
              additionalProperties: true,
              description: 'Parallel step only: map each delegation id to { result, content }.',
            },
          },
          output: textOutput((_args, value) => renderView(value)),
          async execute(args, exec) {
            const cwd = cwdOf(ctx, exec)
            const next = await runner.stepDone({
              sessionId: sessionIdOf(exec),
              cwd,
              result: args.result,
              content: args.content,
              children: args.children,
            })
            pinTitle(agentOf(exec), next?.workflow?.name)
            if (next?.action === 'sub_agent' && settings.autoDelegate !== false) {
              scheduleAutomation(sessionIdOf(exec), cwd)
              return { ...next, autoDelegated: true }
            }
            return next
          },
          presentCall: () => ({ card: 'generic', title: 'Finish OpenFox step', kind: 'other' }),
    }))

    registerTool(defineTool({
          name: 'openfox_workflow_status',
          description:
            'Report the workflow run for this session: current step, phase, iteration budget, acceptance-criteria progress and any nudge for the waiting step. Use it after a resumed turn or when unsure whether a step is still waiting.',
          parameters: {},
          output: textOutput((_args, value) => renderView(value)),
          async execute(_args, exec) {
            const cwd = cwdOf(ctx, exec)
            // Tool outputs must round-trip as plain JSON: drop undefined fields.
            return JSON.parse(JSON.stringify(runner.status({ sessionId: sessionIdOf(exec), cwd })))
          },
          presentCall: () => ({ card: 'generic', title: 'OpenFox workflow status', kind: 'other' }),
    }))

    registerTool(defineTool({
          name: 'openfox_workflow_abort',
          description: 'Stop the workflow run for this session and mark it blocked. Use when the user abandons the task or the run cannot continue.',
          parameters: {},
          output: textOutput((_args, value) => renderView(value)),
          async execute(_args, exec) {
            return runner.abort({ sessionId: sessionIdOf(exec) })
          },
          presentCall: () => ({ card: 'generic', title: 'Abort OpenFox workflow', kind: 'other' }),
    }))

    registerTool(defineTool({
          name: 'openfox_criteria',
          description:
            'Own the acceptance criteria that gate this workflow. Keys: criteria (status pending | completed | passed | failed), todos (pending | in_progress | completed), review_findings (open | resolved | dismissed). Builders mark criteria "completed"; verifiers mark them "passed" or "failed". Workflow transitions read these entries. The plan is frozen once a step runs: the builder cannot add, remove or rewrite criteria or tasks — it only marks them done. The verifier only sets passed/failed. The reviewer only writes review_findings.',
          parameters: {
            action: {
              type: 'string',
              required: true,
              enum: ['get', 'list', 'add', 'update', 'remove', 'schema'],
              description: 'The operation to perform.',
            },
            key: { type: 'string', description: 'Metadata key. Known keys: criteria, todos, review_findings.' },
            id: { type: 'string', description: 'Entry id — required for update and remove, optional for add.' },
            description: { type: 'string', description: 'Entry text — required for add.' },
            status: { type: 'string', description: 'Entry status. Defaults to pending on add.' },
            severity: { type: 'string', description: 'review_findings only: minor | major | critical.' },
          },
          output: textOutput((_args, value) => renderCriteria(value)),
          async execute(args, exec) {
            // Sub-agents act on their parent's document: that is where the run lives.
            const sessionId = ownerSessionId(exec)
            const action = String(args.action ?? '')
            const rawKey = typeof args.key === 'string' ? args.key.trim() : ''
            // OpenFox defaults the key to `criteria`: verifier calls often omit it.
            const key = rawKey === '' ? 'criteria' : rawKey
            const known = Object.prototype.hasOwnProperty.call(SCHEMAS, key)

            if (action === 'schema') {
              return { text: schemaText(key) }
            }

            if (action === 'list') {
              const state = store.read(sessionId)
              const keys = Object.keys(state.metadata ?? {})
              const counts = Object.fromEntries(keys.map((item) => [item, entriesOf(state, item).length]))
              return { keys, counts, criteria: criteriaStats(state) }
            }

            if (known === false && action !== 'list') {
              return {
                text: `No schema is declared for key "${key}". Known keys: ${knownKeys().join(', ')}.\nItems still carry id, description and status.`,
              }
            }

            if (action === 'get') {
              const state = store.read(sessionId)
              return { entries: entriesOf(state, key), criteria: criteriaStats(state) }
            }

            const violation = criteriaViolation(store.read(sessionId), {
              action,
              key,
              id: args.id,
              description: args.description,
              status: args.status,
              severity: args.severity,
            })
            if (violation !== undefined) throw new Error(violation)

            if (action === 'add') {
              if (typeof args.description !== 'string' || args.description.trim() === '') {
                throw new Error('OpenFox: openfox_criteria(action="add") needs a description.')
              }
              const result = store.update(sessionId, (state) =>
                addEntry(state, key, {
                  description: args.description,
                  status: args.status,
                  id: args.id,
                  severity: args.severity,
                }),
              )
              const state = store.read(sessionId)
              return {
                note: `Added item "${result.entry.id}" to "${key}". ${result.total} item(s) total.`,
                entries: entriesOf(state, key),
                criteria: criteriaStats(state),
              }
            }

            if (action === 'update') {
              if (args.id === undefined) throw new Error('OpenFox: openfox_criteria(action="update") needs an id.')
              const updated = store.update(sessionId, (state) =>
                updateEntry(state, key, args.id, {
                  description: args.description,
                  status: args.status,
                  severity: args.severity,
                }),
              )
              if (updated === undefined) throw new Error(`OpenFox: no item "${String(args.id)}" in "${key}".`)
              const state = store.read(sessionId)
              return {
                note: `Updated item "${updated.id}" in "${key}".`,
                entries: entriesOf(state, key),
                criteria: criteriaStats(state),
              }
            }

            if (action === 'remove') {
              if (args.id === undefined) throw new Error('OpenFox: openfox_criteria(action="remove") needs an id.')
              const removed = store.update(sessionId, (state) => removeEntry(state, key, args.id))
              if (removed === false) throw new Error(`OpenFox: no item "${String(args.id)}" in "${key}".`)
              const state = store.read(sessionId)
              return {
                note: `Removed item "${String(args.id)}" from "${key}".`,
                entries: entriesOf(state, key),
                criteria: criteriaStats(state),
              }
            }

            throw new Error(`OpenFox: unknown openfox_criteria action "${action}".`)
          },
          presentCall: (args) => ({ card: 'generic', title: `OpenFox criteria ${args.action}`, kind: 'other' }),
    }))

    toolCtx.effect(() => () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {
          /* registration may already be gone with the fiber */
        }
      }
    })
  })
}
