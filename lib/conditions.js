function entries(metadata, key) {
  const list = metadata?.[key]
  return Array.isArray(list) ? list : []
}

/**
 * OpenFox conditions. An empty entry list satisfies both metadata conditions
 * (vacuous truth), so a workflow with no criteria is not blocked at the gate.
 */
function everyEntry(metadata, key, predicate) {
  const list = entries(metadata, key)
  if (list.length === 0) return true
  return list.every((entry) => predicate(entry ?? {}))
}

export function evaluate(condition, { result, metadata }) {
  if (condition === null || condition === undefined) return true
  if (typeof condition !== 'object') return false

  switch (condition.type) {
    case 'always':
      return true

    case 'step_result':
      return String(result ?? '') === String(condition.result ?? '')

    case 'metadata_all_match':
      return everyEntry(
        metadata,
        condition.key,
        (entry) => String(entry[condition.field] ?? '') === String(condition.value ?? ''),
      )

    case 'metadata_all_in': {
      const values = Array.isArray(condition.values) ? condition.values.map((value) => String(value)) : []
      return everyEntry(metadata, condition.key, (entry) => values.includes(String(entry[condition.field] ?? '')))
    }

    default:
      return false
  }
}

export function describe(condition) {
  if (condition === null || condition === undefined) return 'always'
  switch (condition.type) {
    case 'always':
      return 'always'
    case 'step_result':
      return `result = "${condition.result}"`
    case 'metadata_all_match':
      return `${condition.key}.${condition.field} = "${condition.value}" for every entry`
    case 'metadata_all_in':
      return `${condition.key}.${condition.field} in [${(condition.values ?? []).join(', ')}] for every entry`
    default:
      return `unsupported condition "${String(condition.type)}"`
  }
}
