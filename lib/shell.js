import { execFile } from 'node:child_process'

const MAX_BUFFER = 32 * 1024 * 1024

/** Truncate a captured stream the way OpenFox does before echoing it back. */
export function truncate(text, limit) {
  const value = String(text ?? '')
  if (limit <= 0 || value.length <= limit) return value
  return `${value.slice(0, limit)}\n[truncated ${value.length - limit} characters]`
}

/**
 * Run one shell step in the session workspace.
 *
 * This uses the Host process privileges: it is not routed through the Agent's
 * sandbox/approval path. Workflow files are therefore trusted input; see README.
 */
export function runShell({ command, cwd, timeoutMs }) {
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32'
    const file = isWindows ? process.env.ComSpec || 'cmd.exe' : '/bin/sh'
    const args = isWindows ? ['/d', '/s', '/c', String(command)] : ['-c', String(command)]

    const settle = (error, stdout, stderr) => {
      let exitCode = 0
      if (error !== null && error !== undefined) {
        if (typeof error.code === 'number') exitCode = error.code
        else if (error.killed === true) exitCode = 124
        else exitCode = 1
      }
      resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), exitCode })
    }

    try {
      execFile(
        file,
        args,
        { cwd, timeout: Math.max(1000, Number(timeoutMs) || 60000), windowsHide: true, maxBuffer: MAX_BUFFER },
        settle,
      )
    } catch (error) {
      // A blocked or missing interpreter must surface as a failing step, not as
      // an exception that escapes the workflow.
      settle(error, '', error instanceof Error ? error.message : String(error))
    }
  })
}

/** Best-effort list of files touched in the workspace, for `{{modifiedFiles}}`. */
export function modifiedFiles(cwd) {
  return new Promise((resolve) => {
    try {
      execFile('git', ['status', '--porcelain'], { cwd, windowsHide: true, timeout: 15000 }, (error, stdout) => {
        if (error) {
          resolve('(git status unavailable)')
          return
        }
        const lines = String(stdout ?? '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line !== '')
          .map((line) => line.replace(/^[A-Z?!]{1,2}\s+/, ''))
        resolve(lines.length === 0 ? '(no modified files)' : lines.join('\n'))
      })
    } catch {
      resolve('(git status unavailable)')
    }
  })
}
