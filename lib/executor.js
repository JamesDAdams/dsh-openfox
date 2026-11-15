import { evaluate, describe } from './conditions.js'
import { stepById } from './workflows.js'
import { render, withAliases } from './template.js'
import { criteriaList, criteriaStats, entriesOf } from './metadata.js'
import { runShell, truncate, modifiedFiles } from './shell.js'

const STEP_DONE_HINT = 'When this step is complete, call `openfox_step_done`. The workflow will not advance without it.'

function normalizeParams(params) {
  if (params === null || typeof params !== 'object' || Array.isArray(params)) return {}
  const out = {}
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue
    out[String(key)] = typeof value === 'object' ? JSON.stringify(value) : String(value)
  }
  return out
}

function transitionEligible(transition, activeGroup, entered) {
  if (activeGroup === undefined || activeGroup === null) return true
  if (transition.subGroup === undefined) return true
  return transition.subGroup === activeGroup || entered.has(transition.subGroup)
}

function aggregateResult(children) {
  if (children.length === 0) return 'failure'
  const successes = children.filter((child) => child.result === 'success').length
  if (successes === children.length) return 'success'
  if (successes === 0) return 'failure'
  return 'partial'
}

/**
 * A `user` step is answered in the UI (the workflow bar renders one button per
 * choice), so waking the model there burns a turn for nothing. Everything else —
 * agent, sub_agent, parallel, shell results — needs the model.
 */
export function awaitsHuman(view) {
  return view !== null && typeof view === 'object' && view.action === 'user'
}

function userChoices(step) {
  const choices = []
  for (const transition of Array.isArray(step.transitions) ? step.transitions : []) {
    const when = transition.when ?? {}
    if (when.type === 'step_result' && typeof when.result === 'string') {
      choices.push({ id: when.result, label: when.result })
    }
    if (when.type === 'always' && !choices.some((choice) => choice.id === 'continue')) {
      choices.push({ id: 'continue', label: 'Continue' })
    }
  }
  return choices
}

function firstStepInGroup(def, group) {
  return (def.steps ?? []).find((step) => step.subGroup === group)?.id
}

/**
 * OpenFox workflow state machine, driven one step at a time by the calling
 * Agent. `agent`, `sub_agent` and `user` steps hand control back; `shell` and
 * shell-only `parallel` steps run inside the pump.
 */
export class WorkflowRunner {
  constructor({ store, config, resolveWorkflow, logger }) {
    this.store = store
    this.config = config
    this.resolveWorkflow = resolveWorkflow
    this.logger = logger
  }

  /**
   * A run carries a snapshot of its definition so later edits or deletions of
   * the workflow file cannot change a run that is already in flight.
   */
  definition(run) {
    if (run?.definition !== undefined && run.definition !== null) return run.definition
    return this.resolveWorkflow(run?.workflowId)?.def
  }

  workflowView(run) {
    return {
      id: run.workflowId,
      name: run.workflowName,
      color: String(this.definition(run)?.metadata?.color ?? ''),
    }
  }

  stepView(step) {
    if (step === undefined || step === null) return null
    return {
      id: step.id,
      name: step.name ?? step.id,
      type: step.type,
      phase: step.phase ?? '',
      agentId: step.agentId ?? '',
      subAgentType: step.subAgentType ?? '',
      subGroup: step.subGroup ?? '',
      transitions: (step.transitions ?? []).map((transition) => ({
        when: describe(transition.when),
        goto: transition.goto,
        subGroup: transition.subGroup ?? '',
      })),
    }
  }

  progress(state, run) {
    const stats = criteriaStats(state)
    return {
      iterations: run.iterations,
      maxIterations: Number(run.definition?.settings?.maxIterations) || run.maxIterations || 50,
      criteria: stats,
    }
  }

  /** Template variables available to the step currently being assembled. */
  async templateValues(def, step, state, run, cwd) {
    const stats = criteriaStats(state)
    const text = [step?.prompt, step?.nudgePrompt, step?.command].join('\n')
    const needsFiles = text.includes('{{modifiedFiles}}')
    const values = withAliases({
      workdir: cwd,
      reason:
        stats.count === 0
          ? 'no acceptance criteria are defined yet'
          : `${stats.pendingCount} of ${stats.count} acceptance criteria are not verified yet`,
      criteriaCount: String(stats.count),
      pendingCount: String(stats.pendingCount),
      criteriaList: criteriaList(state),
      modifiedFiles: needsFiles ? await modifiedFiles(cwd) : '',
      stepOutput: run.stepOutput ?? {},
      workflowName: String(def?.metadata?.name ?? run.workflowName ?? ''),
      workflowId: String(def?.metadata?.id ?? run.workflowId ?? ''),
    })
    return { values, params: run.params ?? {} }
  }

  terminalView(state, run) {
    const def = this.definition(run)
    return {
      action: run.status === 'done' ? 'done' : 'blocked',
      status: run.status,
      workflow: this.workflowView(run),
      step: null,
      reason: run.reason ?? (run.status === 'done' ? 'workflow completed' : 'workflow blocked'),
      progress: {
        iterations: run.iterations,
        maxIterations: Number(def?.settings?.maxIterations) || 50,
        criteria: criteriaStats(state),
      },
      criteria: entriesOf(state, 'criteria'),
    }
  }

  blocked(state, run, reason) {
    run.status = 'blocked'
    run.reason = reason
    return this.terminalView(state, run)
  }

  advance({ def, run, state, step, result }) {
    const activeGroup = run.subGroup
    const entered = new Set(run.enteredGroups ?? [])
    const transitions = Array.isArray(step.transitions) ? step.transitions : []

    for (const transition of transitions) {
      if (!transitionEligible(transition, activeGroup, entered)) continue
      if (!evaluate(transition.when ?? { type: 'always' }, { result, metadata: state.metadata })) continue

      const goto = transition.goto
      if (goto === '$done') {
        run.status = 'done'
        run.reason = 'workflow completed'
        return false
      }
      if (goto === '$blocked') {
        run.status = 'blocked'
        run.reason = `step "${step.id}" transitioned to $blocked`
        return false
      }

      const target = stepById(def, goto)
      if (target === undefined) {
        run.status = 'blocked'
        run.reason = `transition from "${step.id}" points at unknown step "${goto}"`
        return false
      }

      if (activeGroup !== undefined && activeGroup !== null) {
        const insideGroup = target.subGroup === activeGroup
        const escapes = transition.subGroup !== undefined && entered.has(transition.subGroup)
        if (!insideGroup && !escapes) {
          // A slice never escalates into another sub-group on an untagged edge.
          run.status = 'done'
          run.reason = `sub-group slice "${activeGroup}" completed at step "${step.id}"`
          return false
        }
        if (!insideGroup && escapes && target.subGroup !== undefined) {
          run.enteredGroups = [...new Set([...entered, target.subGroup])]
        }
      }

      run.currentStepId = goto
      run.lastResult = result
      return true
    }

    run.status = 'blocked'
    run.reason = 'No matching transition'
    return false
  }

  async agentView(def, step, state, run, cwd, type) {
    const { values, params } = await this.templateValues(def, step, state, run, cwd)
    const context = { values, params }
    const raw = render(step.prompt ?? (type === 'sub_agent' ? 'Perform your task.' : 'Proceed with the current step.'), context)
    const nudge = step.nudgePrompt ? render(step.nudgePrompt, context) : ''

    return {
      action: type,
      status: 'running',
      workflow: this.workflowView(run),
      step: this.stepView(step),
      prompt: raw,
      nudge,
      instruction: STEP_DONE_HINT,
      defaultResult: type === 'sub_agent' ? 'success' : 'completed',
      subAgentType: step.subAgentType ?? '',
      progress: {
        iterations: run.iterations,
        maxIterations: Number(def?.settings?.maxIterations) || 50,
        criteria: criteriaStats(state),
      },
    }
  }

  async userView(def, step, state, run, cwd) {
    const { values, params } = await this.templateValues(def, step, state, run, cwd)
    const raw = render(step.prompt ?? '', { values, params })
    return {
      action: 'user',
      status: 'running',
      workflow: this.workflowView(run),
      step: this.stepView(step),
      prompt: raw,
      choices: userChoices(step),
      instruction:
        'This step waits for a human decision. Ask the user which choice to take, then call `openfox_step_done` with the chosen result.',
      defaultResult: 'continue',
      progress: {
        iterations: run.iterations,
        maxIterations: Number(def?.settings?.maxIterations) || 50,
        criteria: criteriaStats(state),
      },
    }
  }

  async shellStep(def, step, state, run, cwd) {
    const { values, params } = await this.templateValues(def, step, state, run, cwd)
    const command = render(step.command ?? '', { values, params })
    const timeoutMs = Number(step.timeout) > 0 ? Number(step.timeout) : this.config.shellTimeoutMs

    if (!this.config.shellSteps) {
      run.stepOutput = { result: 'failure', stdout: '', stderr: 'shell steps are disabled by configuration', exitCode: '1' }
      return 'failure'
    }
    if (command.trim() === '') {
      run.stepOutput = { result: 'error', stdout: '', stderr: 'Missing command', exitCode: '1', error: 'Missing command' }
      return 'error'
    }

    const outcome = await (this.config.runCommand ?? runShell)({ command, cwd, timeoutMs })
    const success = (Array.isArray(step.successExitCodes) ? step.successExitCodes : [0]).map(String).includes(String(outcome.exitCode))
    const result = success ? 'success' : 'failure'
    const limit = this.config.maxOutputChars
    run.stepOutput = {
      result,
      command,
      stdout: truncate(outcome.stdout, limit),
      stderr: truncate(outcome.stderr, limit),
      exitCode: String(outcome.exitCode),
    }
    return result
  }

  async parallelStep(def, step, state, run, cwd) {
    const children = Array.isArray(step.children) ? step.children : []
    const limit = this.config.maxOutputChars
    const { values, params } = await this.templateValues(def, step, state, run, cwd)

    const shellChildren = children.filter((child) => child.type === 'shell')
    const agentChildren = children.filter((child) => child.type === 'sub_agent')

    const shellOutputs = await Promise.all(
      shellChildren.map(async (child) => {
        const command = render(child.command ?? '', { values, params })
        if (!this.config.shellSteps) {
          return { id: child.id, result: 'failure', error: 'shell steps are disabled by configuration' }
        }
        if (command.trim() === '') {
          return { id: child.id, result: 'error', error: 'Missing command' }
        }
        const timeoutMs = Number(child.timeout) > 0 ? Number(child.timeout) : this.config.shellTimeoutMs
        const outcome = await (this.config.runCommand ?? runShell)({ command, cwd, timeoutMs })
        const success = (Array.isArray(child.successExitCodes) ? child.successExitCodes : [0])
          .map(String)
          .includes(String(outcome.exitCode))
        return {
          id: child.id,
          result: success ? 'success' : 'failure',
          stdout: truncate(outcome.stdout, limit),
          stderr: truncate(outcome.stderr, limit),
          exitCode: String(outcome.exitCode),
          command,
        }
      }),
    )

    if (agentChildren.length > 0) {
      // Sub-agent children need a real isolated turn; hand them to the Agent.
      run.awaiting = {
        stepId: step.id,
        type: 'parallel',
        pending: agentChildren.map((child) => String(child.id)),
      }
      run.stepOutput = {
        result: 'pending',
        summary: '',
        ...Object.fromEntries(shellOutputs.map((child) => [child.id, child])),
      }
      return {
        action: 'parallel',
        status: 'running',
        workflow: this.workflowView(run),
        step: this.stepView(step),
        prompt: '',
        delegations: agentChildren.map((child) => ({
          id: String(child.id),
          subAgentType: String(child.subAgentType ?? ''),
          prompt: render(child.prompt ?? 'Perform your task.', { values, params }),
        })),
        completed: shellOutputs,
        instruction:
          'Spawn one sub-agent per delegation with the `subagent` tool, run them, then call `openfox_step_done` with `children` mapping each delegation id to its { result, content }.',
        defaultResult: 'success',
        progress: {
          iterations: run.iterations,
          maxIterations: Number(def?.settings?.maxIterations) || 50,
          criteria: criteriaStats(state),
        },
      }
    }

    const merged = shellOutputs
    const result = aggregateResult(merged)
    run.stepOutput = {
      result,
      summary: merged.map((child) => `- ${child.id}: ${child.result}`).join('\n'),
      ...Object.fromEntries(merged.map((child) => [child.id, child])),
    }
    return { result }
  }

  async pump(state, { sessionId, cwd }) {
    const run = state.run
    const def = this.definition(run)
    if (def === undefined) {
      return this.blocked(state, run, `workflow "${run.workflowId}" is no longer available`)
    }

    let guard = 0
    while (run.status === 'running') {
      if (guard++ > 1000) return this.blocked(state, run, 'executor guard tripped')

      const step = stepById(def, run.currentStepId)
      if (step === undefined) return this.blocked(state, run, `unknown step "${String(run.currentStepId)}"`)

      const max = Number(def?.settings?.maxIterations) || 50
      if (run.iterations >= max) return this.blocked(state, run, `Max iterations (${max}) reached`)

      run.iterations += 1
      run.phase = step.phase ?? run.phase
      run.awaiting = null

      if (step.type === 'shell') {
        const result = await this.shellStep(def, step, state, run, cwd)
        if (!this.advance({ def, run, state, step, result })) {
          this.store.write(sessionId, state)
          return this.terminalView(state, run)
        }
        continue
      }

      if (step.type === 'parallel') {
        const outcome = await this.parallelStep(def, step, state, run, cwd)
        if (outcome.action === 'parallel') {
          this.store.write(sessionId, state)
          return outcome
        }
        if (!this.advance({ def, run, state, step, result: outcome.result })) {
          this.store.write(sessionId, state)
          return this.terminalView(state, run)
        }
        continue
      }

      if (step.type === 'agent' || step.type === 'sub_agent') {
        run.awaiting = { stepId: step.id, type: step.type }
        const view = await this.agentView(def, step, state, run, cwd, step.type)
        this.store.write(sessionId, state)
        return view
      }

      if (step.type === 'user') {
        run.awaiting = { stepId: step.id, type: 'user' }
        const view = await this.userView(def, step, state, run, cwd)
        this.store.write(sessionId, state)
        return view
      }

      return this.blocked(state, run, `unsupported step type "${String(step.type)}"`)
    }

    this.store.write(sessionId, state)
    return this.terminalView(state, run)
  }

  async start({ sessionId, cwd, workflow, params, subGroup }) {
    const def = workflow.def
    const state = this.store.read(sessionId)

    const group = typeof subGroup === 'string' && subGroup.trim() !== '' ? subGroup.trim() : undefined
    const entry = group === undefined ? def.entryStep : firstStepInGroup(def, group)
    if (entry === undefined) {
      return {
        action: 'blocked',
        status: 'blocked',
        workflow: { id: String(def?.metadata?.id ?? ''), name: String(def?.metadata?.name ?? '') },
        reason: `sub-group "${String(group)}" has no steps`,
        progress: { iterations: 0, maxIterations: Number(def?.settings?.maxIterations) || 50, criteria: criteriaStats(state) },
      }
    }

    const run = {
      workflowId: String(def.metadata.id),
      workflowName: String(def.metadata.name ?? def.metadata.id),
      currentStepId: entry,
      iterations: 0,
      status: 'running',
      phase: 'build',
      awaiting: null,
      stepOutput: {},
      lastResult: '',
      params: normalizeParams(params),
      subGroup: group ?? null,
      enteredGroups: group === undefined ? [] : [group],
      startedAt: new Date().toISOString(),
      reason: undefined,
      definition: def,
    }

    if (!evaluate(def.startCondition ?? { type: 'always' }, { result: '', metadata: state.metadata })) {
      run.status = 'blocked'
      run.reason = `start condition not met (${describe(def.startCondition)})`
      state.run = run
      this.store.write(sessionId, state)
      return this.terminalView(state, run)
    }

    state.run = run
    this.store.write(sessionId, state)
    return this.pump(state, { sessionId, cwd })
  }

  status({ sessionId, cwd }) {
    const state = this.store.read(sessionId)
    const run = state.run
    if (run === null || run === undefined) {
      return {
        action: 'idle',
        status: 'idle',
        reason: 'no workflow has run in this session',
        criteria: entriesOf(state, 'criteria'),
        metadata: Object.fromEntries(Object.entries(state.metadata ?? {}).map(([key, value]) => [key, Array.isArray(value) ? value.length : 0])),
      }
    }
    const def = this.definition(run)
    const step = def === undefined ? undefined : stepById(def, run.currentStepId)
    const waitingOnUser = run.status === 'running' && run.awaiting?.type === 'user'
    return {
      action: run.status === 'running' ? (run.awaiting?.type ?? 'running') : run.status,
      status: run.status,
      workflow: this.workflowView(run),
      step: this.stepView(step),
      choices: waitingOnUser ? userChoices(step) : [],
      reason: run.reason,
      awaiting: run.awaiting ?? null,
      nudge: run.status === 'running' && step?.nudgePrompt ? String(step.nudgePrompt) : '',
      progress: {
        iterations: run.iterations,
        maxIterations: Number(def?.settings?.maxIterations) || 50,
        criteria: criteriaStats(state),
      },
      criteria: entriesOf(state, 'criteria'),
      cwd,
    }
  }

  async stepDone({ sessionId, cwd, result, content, children }) {
    const state = this.store.read(sessionId)
    const run = state.run
    if (run === null || run === undefined) {
      return { action: 'error', status: 'idle', reason: 'no workflow is running in this session' }
    }
    if (run.status !== 'running') {
      return { action: 'error', status: run.status, reason: `workflow is already ${run.status}` }
    }
    if (run.awaiting === null || run.awaiting === undefined) {
      return { action: 'error', status: run.status, reason: 'no step is waiting for openfox_step_done' }
    }

    const def = this.definition(run)
    if (def === undefined) return this.blocked(state, run, `workflow "${run.workflowId}" is no longer available`)

    const step = stepById(def, run.awaiting.stepId)
    if (step === undefined) return this.blocked(state, run, `unknown step "${String(run.awaiting.stepId)}"`)

    const settled = result === undefined || result === null || String(result).trim() === '' ? undefined : String(result).trim()

    if (run.awaiting.type === 'parallel') {
      const pending = Array.isArray(run.awaiting.pending) ? run.awaiting.pending : []
      const provided = children !== null && typeof children === 'object' ? children : {}
      const computed = pending.map((id) => {
        const raw = provided[id]
        if (raw === null || raw === undefined) return { id, result: 'failure', error: 'no result reported' }
        if (typeof raw === 'string') return { id, result: raw }
        return {
          id,
          result: String(raw.result ?? 'success'),
          content: String(raw.content ?? ''),
        }
      })
      const prior = run.stepOutput ?? {}
      const merged = [
        ...Object.values(prior).filter((value) => value !== null && typeof value === 'object' && value.id !== undefined),
        ...computed,
      ]
      const aggregate = aggregateResult(merged)
      run.stepOutput = {
        result: aggregate,
        summary: merged.map((child) => `- ${child.id}: ${child.result}`).join('\n'),
        ...Object.fromEntries(merged.map((child) => [child.id, child])),
      }
      run.awaiting = null
      if (!this.advance({ def, run, state, step, result: aggregate })) {
        this.store.write(sessionId, state)
        return this.terminalView(state, run)
      }
      return this.pump(state, { sessionId, cwd })
    }

    const fallback = run.awaiting.type === 'user' ? 'continue' : run.awaiting.type === 'sub_agent' ? 'success' : 'completed'
    const finalResult = settled ?? fallback
    run.stepOutput = {
      result: finalResult,
      content: String(content ?? ''),
      stepDoneCalled: 'true',
    }
    run.awaiting = null

    if (!this.advance({ def, run, state, step, result: finalResult })) {
      this.store.write(sessionId, state)
      return this.terminalView(state, run)
    }
    return this.pump(state, { sessionId, cwd })
  }

  abort({ sessionId }) {
    const state = this.store.read(sessionId)
    const run = state.run
    if (run === null || run === undefined) return { action: 'idle', status: 'idle', reason: 'no workflow is running' }
    run.status = 'blocked'
    run.reason = 'aborted by the agent'
    run.awaiting = null
    this.store.write(sessionId, state)
    return this.terminalView(state, run)
  }
}
