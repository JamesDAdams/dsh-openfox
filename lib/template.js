const TOKEN = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g

function formatParams(params) {
  const keys = Object.keys(params ?? {})
  if (keys.length === 0) return ''
  return keys.map((key) => `${key}=${params[key]}`).join(', ')
}

function read(values, path) {
  let current = values
  for (const part of path.split('.')) {
    if (current === null || current === undefined) return undefined
    if (typeof current !== 'object') return undefined
    current = current[part]
  }
  return current
}

/**
 * Resolve one template token. Built-in variables win over launch parameters,
 * matching OpenFox's resolution order.
 */
export function lookup(context, key) {
  if (key === 'params') return formatParams(context.params)

  const fromValues = read(context.values, key)
  if (fromValues !== undefined && fromValues !== null) return String(fromValues)

  const params = context.params
  if (params && Object.prototype.hasOwnProperty.call(params, key)) return String(params[key])
  return ''
}

export function render(template, context) {
  if (typeof template !== 'string' || template === '') return ''
  return template.replace(TOKEN, (_match, key) => lookup(context, key))
}

/** Deprecated OpenFox aliases, kept so existing workflow files render as before. */
export function withAliases(values) {
  const alias = { ...values }
  if (alias.verifierFindings === undefined) alias.verifierFindings = values?.stepOutput?.content ?? ''
  if (alias.previousStepOutput === undefined) alias.previousStepOutput = values?.stepOutput?.stdout ?? ''
  return { ...values, ...alias }
}
