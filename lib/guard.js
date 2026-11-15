import { personaFor, roleForAgentId } from './personas.js'
import { stepById } from './workflows.js'

/**
 * Who owns the acceptance criteria while a workflow step waits.
 *
 * OpenFox freezes the plan once the run starts: the builder only closes work, the
 * verifier only judges it, the reviewer only reports findings. The gates read raw
 * metadata, so a stray `remove` from the builder silently empties the contract the
 * workflow transitions on — the run then advances on nothing and the plan is lost.
 */
const TASK_KEYS = new Set(['criteria', 'todos'])

/** The role of the step the run is currently waiting on, if it maps to one. */
export function activeRole(state) {
  const run = state?.run
  if (run === null || typeof run !== 'object') return undefined
  if (run.status !== 'running') return undefined
  const awaiting = run.awaiting
  if (awaiting === null || typeof awaiting !== 'object') return undefined
  const def = run.definition
  if (def === undefined || def === null) return undefined
  const step = stepById(def, awaiting.stepId)
  if (step === null || step === undefined) return undefined

  const role = roleForAgentId(step.agentId) ?? personaFor(step.subAgentType)?.id.replace(/^openfox-/, '')
  if (role === undefined) return undefined
  return {
    role: role.replace(/-/g, '_'),
    stepId: String(step.id),
    stepName: String(step.name ?? step.id),
  }
}

function frozen(role, what) {
  return [
    `OpenFox: the plan is frozen while step "${role.stepName}" runs — ${what}.`,
    'Acceptance criteria are the contract the workflow gates on; only the verifier changes their status.',
    'Mark an existing criterion as done with openfox_criteria(action="update", key="criteria", id="<id>", status="completed").',
    'If a criterion is wrong or missing, say so in your answer and stop instead of editing the list.',
  ].join(' ')
}

/**
 * The reason a mutation is refused, or `undefined` when the caller may proceed.
 *
 * @param state - the persisted OpenFox document for the session.
 * @param args - the `openfox_criteria` arguments about to be applied.
 */
export function criteriaViolation(state, args) {
  const role = activeRole(state)
  if (role === undefined) return undefined

  const action = String(args?.action ?? '')
  const key = String(args?.key ?? '').trim()
  const status = String(args?.status ?? '').trim().toLowerCase()
  const rewrites = args?.description !== undefined || args?.severity !== undefined

  if (action === 'get' || action === 'list' || action === 'schema') return undefined
  if (key !== '' && TASK_KEYS.has(key) === false && key !== 'review_findings') return undefined

  if (role.role === 'builder') {
    // The builder closes review findings; the criteria themselves are read-only.
    if (key === 'review_findings') return undefined
    if (action !== 'update') return frozen(role, `the builder cannot ${action || 'change'} acceptance criteria or tasks`)
    if (rewrites) return frozen(role, 'the builder cannot rewrite the text of an acceptance criterion')
    if (status !== 'completed') {
      return [
        frozen(role, `the builder cannot set status "${status === '' ? '(none)' : status}"`),
        'Only the verifier may set "passed" or "failed".',
      ].join(' ')
    }
    return undefined
  }

  if (role.role === 'verifier') {
    if (key !== '' && key !== 'criteria') {
      return `OpenFox: the verifier only records criterion verdicts while step "${role.stepName}" runs — key "${key}" belongs elsewhere.`
    }
    if (action !== 'update') return `OpenFox: the verifier cannot ${action || 'change'} acceptance criteria while step "${role.stepName}" runs; record a verdict with openfox_criteria(action="update", key="criteria", id="<id>", status="passed"|"failed").`
    if (rewrites) return `OpenFox: the verifier cannot rewrite a criterion's text while step "${role.stepName}" runs; only its status is yours.`
    if (status !== 'passed' && status !== 'failed') {
      return `OpenFox: the verifier sets "passed" or "failed", not "${status === '' ? '(none)' : status}".`
    }
    return undefined
  }

  if (role.role === 'code_reviewer') {
    if (key === 'review_findings') {
      if (action === 'add' || action === 'update') return undefined
      return `OpenFox: the code reviewer reports findings — it cannot ${action || 'change'} them while step "${role.stepName}" runs. Set status "resolved" or "dismissed" instead.`
    }
    return `OpenFox: the code reviewer writes findings on key "review_findings"; acceptance criteria and tasks belong to the builder and the verifier.`
  }

  if (role.role === 'explorer') {
    return `OpenFox: the explorer is read-only while step "${role.stepName}" runs.`
  }

  return undefined
}
