import { entriesOf } from './metadata.js'

/**
 * Criteria status → the three statuses the native todo projection accepts.
 *
 * `completed` means the builder finished but the verifier has not judged it yet,
 * so it still reads as work in progress: only `passed` closes a todo.
 */
const TODO_STATUS = {
  pending: 'pending',
  completed: 'in_progress',
  passed: 'completed',
  failed: 'pending',
}

export function todoItemsFromCriteria(state) {
  return entriesOf(state, 'criteria')
    .map((entry) => ({
      content: String(entry?.description ?? '').trim(),
      status: TODO_STATUS[String(entry?.status ?? 'pending')] ?? 'pending',
    }))
    .filter((item) => item.content !== '')
}

/**
 * Publish the acceptance criteria on the native `todo/write` channel so the
 * Harness Todo panel renders the same contract the workflow gates on.
 *
 * DSH resets that projection at every turn start, so callers run this on each
 * openfox_* tool call rather than only when criteria change.
 *
 * @returns whether a todo list was written.
 */
export function publishTodos(agent, state) {
  const todos = todoItemsFromCriteria(state)
  if (todos.length === 0) return false

  const session = agent?.session
  if (session === undefined || session === null || typeof session.append !== 'function') return false

  try {
    session.append('todo/write', { todos })
    return true
  } catch {
    // The panel is presentational: a closed session must never fail a tool call.
    return false
  }
}
