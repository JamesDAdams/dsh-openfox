/**
 * OpenFox composer menu — a "⋯" control beside Send.
 *
 * Two surfaces, both modelled on OpenFox:
 *  - a model-picker-shaped popover listing Commands and Workflows;
 *  - a "Manage workflows" modal that lists built-in / custom / project workflows and
 *    can edit, clone and delete them, with an explicit scope selector.
 */
window.__ModuleLoader__.load({
  id: 'dsh-openfox',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    const BASE = '/api/dsh-openfox'
    const TIER_LABEL = { bundled: 'Built-in', user: 'Custom', project: 'Project' }
    const SECTIONS = ['bundled', 'user', 'project']
    const SESSION_EVENT = 'openfox:session'

    /**
     * The composer's right slot definitely receives the session id; the dock slot does
     * not guarantee it. Remember the last one so the bar can still poll.
     */
    let activeSessionId = ''

    function rememberSession(candidate) {
      const id =
        typeof candidate === 'string'
          ? candidate
          : typeof candidate?.sessionId === 'string'
            ? candidate.sessionId
            : ''
      if (id === '' || id === activeSessionId) return activeSessionId
      activeSessionId = id
      try {
        window.dispatchEvent(new CustomEvent(SESSION_EVENT))
      } catch {
        /* no window: nothing to announce */
      }
      return activeSessionId
    }


    const COMMANDS = [
      {
        id: 'list',
        label: 'Lister les workflows',
        detail: '/openfox list',
        prompt: 'List the OpenFox workflows available in this workspace, then ask which one to start.',
      },
      {
        id: 'status',
        label: 'État du workflow',
        detail: '/openfox status',
        prompt: 'Report the current OpenFox workflow run: step, phase, iterations and criteria progress.',
      },
      {
        id: 'start',
        label: 'Lancer un workflow',
        detail: '/openfox start <id>',
        prompt: 'Start the OpenFox workflow I name, and carry out its first step.',
      },
    ]

    const TEMPLATE = {
      metadata: {
        id: 'my-workflow',
        name: 'My workflow',
        description: 'What this workflow does.',
        version: '1.0.0',
        color: '#3b82f6',
      },
      entryStep: 'build',
      settings: { maxIterations: 30 },
      startCondition: { type: 'always' },
      steps: [
        {
          id: 'build',
          name: 'Implement',
          type: 'agent',
          phase: 'build',
          agentId: 'openfox-builder',
          prompt: 'Implement the task, mark each criterion `completed` with `openfox_criteria`, then call `openfox_step_done`.',
          transitions: [{ when: { type: 'always' }, goto: '$done' }],
        },
      ],
    }

    const CSS = `
.ofx-trigger {
  height: 28px; min-width: 28px; padding: 0 6px; border-radius: 8px;
  border: 1px solid transparent; background: transparent; cursor: pointer;
  color: var(--dsw-alias-label-secondary); font-size: 17px; line-height: 1;
  display: inline-flex; align-items: center; justify-content: center;
}
.ofx-trigger:hover, .ofx-trigger[aria-expanded="true"] {
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary);
}
.ofx-anchor, .ofx-modal-host { position: fixed; z-index: 2147483000; }
.ofx-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 2147482999; }
.ofx-menu {
  width: 360px; max-height: min(60vh, 460px); display: flex; flex-direction: column;
  border-radius: 14px; overflow: hidden; font-family: inherit;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  box-shadow: 0 18px 48px rgba(0, 0, 0, .45);
}
.ofx-search { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.ofx-search-icon { color: var(--dsw-alias-label-secondary); font-size: 14px; }
.ofx-input {
  flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font: inherit;
  color: var(--dsw-alias-label-primary); font-size: 13px;
}
.ofx-input::placeholder { color: var(--dsw-alias-label-secondary); }
.ofx-tabs { display: flex; gap: 4px; padding: 6px 8px; border-bottom: 1px solid var(--dsw-alias-border-l2); }
.ofx-tab {
  flex: 1; border: 0; background: transparent; cursor: pointer; padding: 6px 8px; border-radius: 8px;
  font: inherit; font-size: 12px; color: var(--dsw-alias-label-secondary);
}
.ofx-tab:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ofx-tab.is-active { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.ofx-list { overflow-y: auto; padding: 6px; }
.ofx-row {
  width: 100%; display: flex; align-items: center; gap: 10px; text-align: left;
  border: 0; background: transparent; cursor: pointer; border-radius: 10px;
  padding: 8px 10px; font: inherit; color: inherit;
}
.ofx-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ofx-row-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.ofx-row-title { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ofx-row-sub { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ofx-badge {
  flex: none; font-size: 10px; padding: 2px 6px; border-radius: 6px;
  color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l3);
}
.ofx-hint { flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.ofx-empty { padding: 14px 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ofx-retry {
  margin-top: 8px; border: 1px solid var(--dsw-alias-border-l2); background: transparent;
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 4px 10px;
  font: inherit; font-size: 12px; cursor: pointer;
}
.ofx-retry:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ofx-foot {
  display: flex; align-items: center; justify-content: flex-end; gap: 8px;
  padding: 8px 12px; border-top: 1px solid var(--dsw-alias-border-l2);
  font-size: 11px; color: var(--dsw-alias-label-secondary);
}
.ofx-foot-action {
  border: 0; background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 11px; cursor: pointer; padding: 2px 4px; border-radius: 6px;
}
.ofx-foot-action:hover { background: var(--dsw-alias-interactive-bg-hover); }

.ofx-modal {
  width: min(760px, calc(100vw - 48px)); max-height: min(80vh, 720px);
  display: flex; flex-direction: column; border-radius: 16px; overflow: hidden;
  font-family: inherit; color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1);
  box-shadow: 0 24px 64px rgba(0, 0, 0, .5);
}
.ofx-modal-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 20px 8px; border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.ofx-modal-title { font-size: 15px; font-weight: 700; }
.ofx-close {
  border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
  font-size: 16px; line-height: 1; padding: 4px 8px; border-radius: 8px;
}
.ofx-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.ofx-modal-intro {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 12px 20px; font-size: 12px; color: var(--dsw-alias-label-secondary);
}
.ofx-primary {
  border: 0; cursor: pointer; border-radius: 8px; padding: 6px 12px; font: inherit; font-size: 12px;
  background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base);
  font-weight: 600; white-space: nowrap;
}
.ofx-primary:hover { filter: brightness(1.08); }
.ofx-primary[disabled] { opacity: .6; cursor: default; }
.ofx-modal-body { overflow-y: auto; padding: 0 20px 16px; }
.ofx-section { margin-top: 12px; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
.ofx-card {
  display: flex; align-items: flex-start; gap: 10px; margin-top: 8px; padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
}
.ofx-dot { width: 8px; height: 8px; border-radius: 50%; margin-top: 6px; flex: none; }
.ofx-card-main { flex: 1; min-width: 0; }
.ofx-card-title { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.ofx-card-name { font-size: 13px; font-weight: 600; }
.ofx-card-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.ofx-card-desc { margin-top: 4px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ofx-card-actions { display: flex; gap: 4px; flex: none; }
.ofx-icon {
  border: 0; background: transparent; cursor: pointer; border-radius: 8px; padding: 4px 6px;
  color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1;
}
.ofx-icon:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.ofx-icon.is-danger:hover { color: var(--dsw-alias-state-error-primary); }
.ofx-icon[disabled] { opacity: .5; cursor: default; }
.ofx-editor { padding: 12px 20px 16px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
.ofx-field { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.ofx-field input, .ofx-field select {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 8px; font: inherit; font-size: 12px;
}
.ofx-textarea {
  min-height: 300px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px; line-height: 1.5; border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  border-radius: 10px; padding: 10px;
}
.ofx-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; }
.ofx-actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 4px; }
.ofx-secondary {
  border: 1px solid var(--dsw-alias-border-l2); background: transparent; cursor: pointer;
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 12px; font: inherit; font-size: 12px;
}
.ofx-secondary:hover { background: var(--dsw-alias-interactive-bg-hover); }

/* ── workflow bar above the composer ────────────────────────────────────── */
.ofx-dock {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; box-sizing: border-box;
  /* Match the transcript column: the composer and the Todo strip use the same width. */
  width: min(920px, 64%); min-width: min(680px, 100%); max-width: 100%;
  margin: 0 auto 8px; padding: 3px 8px 3px 10px; border-radius: 10px; border: 1px solid;
  font-family: inherit; font-size: 11.5px; line-height: 1.4; color: var(--dsw-alias-label-primary);
}
.ofx-dock-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.ofx-dock-label { font-weight: 600; }
.ofx-dock-step { color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 34ch; }
.ofx-dock-progress { color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
.ofx-dock-action {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary); border-radius: 7px; padding: 2px 9px;
  font: inherit; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.ofx-dock-action:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ofx-dock-action.is-primary {
  border-color: transparent; background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base); font-weight: 600;
}
.ofx-dock-action[disabled] { opacity: .6; cursor: default; }
.ofx-dock-close {
  border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11px; cursor: pointer; border-radius: 7px; padding: 1px 5px;
}
.ofx-dock-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }

/* ── visual workflow editor ─────────────────────────────────────────────── */
.ofx-modal.is-editor {
  width: min(1180px, calc(100vw - 32px));
  height: min(90vh, 900px);
  max-height: min(90vh, 900px);
}
.ofx-wf-head {
  display: flex; flex-direction: column; gap: 8px;
  padding: 12px 20px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.ofx-wf-grid { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
.ofx-field.is-grow { flex: 1 1 220px; min-width: 160px; }
.ofx-field.is-size { flex: 0 0 86px; }
.ofx-field.is-color { flex: 0 0 54px; }
.ofx-field.is-color input { width: 100%; }
.ofx-wf-params { display: flex; flex-direction: column; gap: 6px; }
.ofx-collapse {
  align-self: flex-start; border: 0; background: transparent; padding: 2px 0; cursor: pointer;
  font: inherit; font-size: 10px; letter-spacing: .12em; text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
.ofx-collapse:hover { color: var(--dsw-alias-label-primary); }
.ofx-params { display: flex; flex-direction: column; gap: 6px; }
.ofx-param-row { display: flex; gap: 6px; align-items: center; }
.ofx-param-row input, .ofx-wf-saverow select {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 5px 7px;
  font: inherit; font-size: 12px; min-width: 0;
}
.ofx-param-row input:not([type="checkbox"]) { flex: 1 1 0; }
.ofx-param-required { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.ofx-wf-saverow {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  font-size: 11px; color: var(--dsw-alias-label-secondary);
}
.ofx-spacer { flex: 1; }
.ofx-mini {
  border: 0; background: transparent; cursor: pointer; border-radius: 6px; padding: 2px 6px;
  font: inherit; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap;
}
.ofx-mini:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.ofx-mini.is-danger:hover { color: var(--dsw-alias-state-error-primary); }
.ofx-wf-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 20px; border-top: 1px solid var(--dsw-alias-border-l2);
}
.ofx-wf-foot .ofx-actions { padding-top: 0; }
.ofx-flow-wrap { display: flex; gap: 12px; flex: 1; min-height: 380px; padding: 10px 20px 12px; }
.ofx-flow {
  flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-base);
}
.ofx-flow-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 5px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2);
  font-size: 10px; letter-spacing: .12em; text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
.ofx-canvas {
  position: relative; flex: 1; min-height: 320px; overflow: auto; cursor: default;
  background-image: radial-gradient(circle, var(--dsw-alias-border-l2) 1px, transparent 1px);
  background-size: 22px 22px;
}
.ofx-canvas.is-dragging { cursor: grabbing; }
.ofx-stage { position: relative; margin: 0 auto; }
.ofx-edges { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
.ofx-edge-hit { pointer-events: stroke; cursor: pointer; }
.ofx-edge-label {
  position: absolute; transform: translate(-50%, -50%); max-width: 190px;
  font-size: 10px; padding: 1px 5px; border-radius: 6px; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; pointer-events: none;
  background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
}
.ofx-edge-label.is-selected { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
.ofx-node {
  position: absolute; box-sizing: border-box; display: flex; flex-direction: column;
  justify-content: center; gap: 2px; padding: 7px 11px; border-radius: 12px;
  border: 1.5px solid; cursor: grab; user-select: none;
}
.ofx-node.is-selected { box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary); }
.ofx-node-name { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ofx-node-meta { display: flex; align-items: center; gap: 5px; font-size: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.ofx-node-sub { opacity: .85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ofx-node-entry { margin-left: auto; font-size: 9px; letter-spacing: .08em; border: 1px solid currentColor; border-radius: 4px; padding: 0 3px; }
.ofx-port { position: absolute; left: 50%; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; border: 2px solid var(--dsw-alias-bg-base); }
.ofx-port.is-in { top: -6px; }
.ofx-port.is-out { bottom: -6px; cursor: crosshair; }
.ofx-port.is-out:hover { box-shadow: 0 0 0 3px rgba(255,255,255,.14); }
.ofx-pill {
  position: absolute; display: flex; align-items: center; justify-content: center;
  border-radius: 999px; border: 1.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font-size: 11px; font-weight: 600; user-select: none;
}
.ofx-props {
  width: 322px; flex: none; display: flex; flex-direction: column; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-layer-2);
}
.ofx-props-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 6px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2);
  font-size: 10px; letter-spacing: .12em; text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
.ofx-props-hint { text-transform: none; letter-spacing: 0; }
.ofx-props-body { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.ofx-props-empty { padding: 22px 14px; font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-secondary); }
.ofx-props-title { display: flex; align-items: center; gap: 6px; }
.ofx-props-section {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px;
  font-size: 10px; letter-spacing: .1em; text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
.ofx-tag { font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 6px; }
.ofx-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.ofx-chip {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary); border-radius: 6px; padding: 2px 6px; cursor: pointer;
  font: inherit; font-size: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.ofx-chip:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
.ofx-textarea.is-mid { min-height: 140px; font-family: inherit; font-size: 12px; }
.ofx-textarea.is-small { min-height: 60px; font-family: inherit; font-size: 12px; }
.ofx-hint-line { font-size: 10px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.ofx-trans { border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; padding: 6px 8px; background: var(--dsw-alias-bg-base); }
.ofx-trans-head { display: flex; align-items: center; gap: 6px; }
.ofx-trans-title {
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 5px; padding: 0;
  border: 0; background: transparent; color: inherit; font: inherit; font-size: 11px;
  text-align: left; cursor: pointer;
}
.ofx-trans-when { color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ofx-trans-arrow { color: var(--dsw-alias-label-secondary); }
.ofx-trans-goto { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-primary); }
.ofx-trans-body { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
`

    const icon = (first, second) =>
      h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 13,
          height: 13,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        first,
        second,
      )

    const ICON_EDIT = icon(h('path', { d: 'M11.3 2.2l2.5 2.5L5.1 13.4l-2.9.5.5-2.9z' }))
    const ICON_COPY = icon(
      h('rect', { x: 5.5, y: 5.5, width: 8, height: 8, rx: 1.5 }),
      h('path', { d: 'M10.5 5.5V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h2.5' }),
    )
    const ICON_TRASH = icon(
      h('path', { d: 'M3 4.5h10M6.5 4.5V3h3v1.5M5 4.8l.6 7.7a1 1 0 0 0 1 .9h2.8a1 1 0 0 0 1-.9l.6-7.7' }),
    )

    const json = async (response) => {
      const text = await response.text()
      let payload
      try {
        payload = text === '' ? {} : JSON.parse(text)
      } catch {
        // An empty body means the host route crashed, not that the answer is "no".
        throw new Error(`Réponse illisible du plugin (HTTP ${response.status}) — vérifie que l'hôte a bien redémarré.`)
      }
      if (!response.ok || payload?.ok === false) throw new Error(payload?.message ?? `HTTP ${response.status}`)
      return payload
    }

    const withSession = (path, sessionId) => {
      if (sessionId === undefined || sessionId === '') return path
      return `${path}${path.includes('?') ? '&' : '?'}session=${encodeURIComponent(sessionId)}`
    }

    function dotColor(workflow) {
      if (typeof workflow.color === 'string' && workflow.color !== '') return workflow.color
      return workflow.tier === 'bundled' ? '#3b82f6' : workflow.tier === 'project' ? '#22c55e' : '#a371f7'
    }

    const errorText = (error) => (error instanceof Error ? error.message : String(error))

    const postJson = async (path, body) =>
      json(
        await fetch(`${BASE}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )

    const safeColor = (color, fallback) =>
      typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback

    /**
     * The transcript column width the composer and the Todo strip use. The shell
     * persists a dragged preference under this key; without one it resolves to
     * `max(680, min(column * 0.64, 920))`, which the stylesheet mirrors.
     */
    const CONVERSATION_WIDTH_KEY = 'dsh.conversation.contentWidth'

    function readConversationWidth() {
      try {
        const raw = window.localStorage.getItem(CONVERSATION_WIDTH_KEY)
        const value = Number(raw)
        return Number.isFinite(value) && value > 0 ? Math.round(value) : null
      } catch {
        return null
      }
    }

    /**
     * OpenFox's WorkflowBar, above the composer: it shows the running workflow and
     * — the important part — a launch button as soon as acceptance criteria exist,
     * plus one button per `step_result` choice while a `user` step waits for an answer.
     */
    function WorkflowBar(props) {
      const injected = props === undefined || props === null ? undefined : props.sessionId
      if (typeof injected === 'string' && injected !== '') rememberSession(injected)
      const [state, setState] = React.useState(null)
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState('')

      /** The session may only be known after the composer's right slot rendered. */
      const resolveSession = React.useCallback(() => {
        const direct =
          typeof injected === 'string'
            ? injected
            : typeof injected?.sessionId === 'string'
              ? injected.sessionId
              : ''
        return direct !== '' ? direct : activeSessionId
      }, [injected])

      const reload = React.useCallback(async () => {
        const id = resolveSession()
        if (id === '') return
        try {
          const payload = await json(
            await fetch(withSession(`${BASE}/session`, id), { headers: { accept: 'application/json' } }),
          )
          setState(payload)
          setError('')
        } catch (loadError) {
          // Keep the last good state: a transient poll failure must not hide the gate.
          setError(errorText(loadError))
        }
      }, [resolveSession])

      React.useEffect(() => {
        let alive = true
        const tick = () => {
          if (alive) void reload()
        }
        tick()
        const timer = window.setInterval(tick, 4000)
        const onSession = () => tick()
        window.addEventListener('focus', tick)
        window.addEventListener(SESSION_EVENT, onSession)
        return () => {
          alive = false
          window.clearInterval(timer)
          window.removeEventListener('focus', tick)
          window.removeEventListener(SESSION_EVENT, onSession)
        }
      }, [reload])

      const sessionId = resolveSession()
      // No session, no bar: the ambient surface must stay silent.
      if (sessionId === '') return null

      const act = async (key, path, body) => {
        setBusy(key)
        setError('')
        try {
          await postJson(path, { session: sessionId, ...body })
        } catch (actionError) {
          setError(errorText(actionError))
        } finally {
          setBusy('')
          await reload()
        }
      }

      const criteria = Array.isArray(state?.criteria) ? state.criteria : []
      const run = state?.run ?? null
      const launcher = state?.launcher ?? null
      const running = run !== null && run.status === 'running'
      const choices = running && Array.isArray(run.choices) ? run.choices : []
      // Starting the workflow forces the builder preset on the host, so a planner
      // session can launch it too — no read-only dead end here.
      const canLaunch = !running && criteria.length > 0 && launcher !== null

      if (state === null || (!running && !canLaunch)) return null

      const color = safeColor(running ? run?.workflow?.color : launcher?.color, '#3b82f6')
      const stats = run?.progress?.criteria ?? null
      const width = readConversationWidth()

      return h(
        'div',
        {
          className: 'ofx-dock',
          style: {
            borderColor: hexTint(color, 0.45),
            background: hexTint(color, 0.1),
            width: width === null ? undefined : `min(${width}px, 100%)`,
          },
          role: 'status',
        },
        h('span', { className: 'ofx-dock-dot', style: { background: color } }),
        h(
          'span',
          { className: 'ofx-dock-label' },
          running ? String(run?.workflow?.name ?? run?.workflow?.id ?? 'Workflow') : String(launcher?.name ?? 'Workflow'),
        ),
        running && run?.step !== null && run?.step !== undefined
          ? h('span', { className: 'ofx-dock-step' }, `· ${String(run.step.name ?? run.step.id ?? '')}`)
          : null,
        stats !== null && stats !== undefined && Number(stats.count) > 0
          ? h(
              'span',
              { className: 'ofx-dock-progress' },
              `${Number(stats.count) - Number(stats.pendingCount ?? 0)}/${Number(stats.count)}`,
            )
          : null,
        h('span', { className: 'ofx-spacer' }),
        error === '' ? null : h('span', { className: 'ofx-error' }, error),
        choices.map((choice) =>
          h(
            'button',
            {
              key: choice.id,
              type: 'button',
              className: 'ofx-dock-action',
              disabled: busy !== '',
              onClick: () => void act('step', '/step', { result: choice.id }),
            },
            String(choice.label ?? choice.id),
          ),
        ),
        running
          ? h(
              'button',
              {
                type: 'button',
                className: 'ofx-dock-close',
                title: 'Quitter le workflow',
                disabled: busy !== '',
                onClick: () => void act('abort', '/abort', {}),
              },
              '✕',
            )
          : canLaunch
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'ofx-dock-action is-primary',
                  disabled: busy !== '',
                  title: 'Démarrer le workflow, en passant la session en OpenFox builder',
                  onClick: () => void act('start', '/start', { id: launcher.id }),
                },
                `▶ Lancer ${String(launcher.name ?? launcher.id)}`,
              )
            : null,
      )
    }

    // ── workflow document helpers ────────────────────────────────────────────
    const SLUG = /^[a-z0-9][a-z0-9-]*$/
    const NODE_W = 214
    const NODE_H = 62
    const COL_GAP = 62
    const ROW_GAP = 74
    const PILL_W = 92
    const PILL_H = 34
    const STEP_TYPES = ['agent', 'sub_agent', 'shell', 'user', 'parallel']
    const TYPE_COLOR = {
      agent: '#3b82f6',
      sub_agent: '#22c55e',
      shell: '#a371f7',
      user: '#d5a021',
      parallel: '#ec5fa8',
      done: '#7d8590',
    }
    const TYPE_LABEL = {
      agent: 'Agent',
      sub_agent: 'Sub-Agent',
      shell: 'Shell',
      user: 'User',
      parallel: 'Parallel',
      done: 'Done',
    }
    const CONDITION_TYPES = [
      ['always', 'always'],
      ['step_result', 'step result ='],
      ['metadata_all_match', 'every entry matches'],
      ['metadata_all_in', 'every entry in […]'],
    ]
    const VAR_CHIPS = [
      '{{workdir}}',
      '{{reason}}',
      '{{criteriaList}}',
      '{{criteriaCount}}',
      '{{pendingCount}}',
      '{{modifiedFiles}}',
      '{{stepOutput.content}}',
      '{{stepOutput.stdout}}',
      '{{workflowName}}',
      '{{verifierFindings}}',
      '{{previousStepOutput}}',
    ]
    const AGENT_CHOICES = ['openfox-builder', 'openfox-planner']
    const SUB_AGENT_CHOICES = ['verifier', 'code_reviewer', 'researcher', 'explorer']

    const typeColor = (type) => TYPE_COLOR[type] ?? TYPE_COLOR.agent
    const typeLabel = (type) => TYPE_LABEL[type] ?? String(type ?? '')

    /** Hex → rgba(), so node fills can be a tint of the step colour. */
    function hexTint(color, alpha) {
      const match = /^#?([0-9a-f]{6})$/i.exec(String(color ?? ''))
      if (match === null) return `rgba(124, 140, 168, ${alpha})`
      const value = parseInt(match[1], 16)
      return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
    }

    function conditionLabel(when, transition) {
      const gate =
        typeof transition?.subGroup === 'string' && transition.subGroup !== '' ? ` · ${transition.subGroup}` : ''
      if (when === null || typeof when !== 'object') return `always${gate}`
      switch (when.type) {
        case 'step_result':
          return `result = ${JSON.stringify(String(when.result ?? ''))}${gate}`
        case 'metadata_all_match':
          return `${String(when.key ?? '?')}.${String(when.field ?? '?')} = ${JSON.stringify(String(when.value ?? ''))}${gate}`
        case 'metadata_all_in': {
          const values = Array.isArray(when.values) ? when.values : []
          return `${String(when.key ?? '?')}.${String(when.field ?? '?')} ∈ {${values.join(', ')}}${gate}`
        }
        default:
          return `always${gate}`
      }
    }

    function conditionDefaults(type, previous) {
      if (type === 'always') return { type: 'always' }
      if (type === 'step_result') return { type, result: String(previous?.result ?? 'success') }
      if (type === 'metadata_all_match') {
        return {
          type,
          key: String(previous?.key ?? 'criteria'),
          field: String(previous?.field ?? 'status'),
          value: String(previous?.value ?? 'passed'),
        }
      }
      return {
        type: 'metadata_all_in',
        key: String(previous?.key ?? 'criteria'),
        field: String(previous?.field ?? 'status'),
        values: Array.isArray(previous?.values) ? previous.values : ['completed', 'passed'],
      }
    }

    function normalizeDefinition(input) {
      const source = input !== null && typeof input === 'object' ? JSON.parse(JSON.stringify(input)) : {}
      source.metadata = source.metadata !== null && typeof source.metadata === 'object' ? source.metadata : {}
      source.steps = Array.isArray(source.steps) ? source.steps.filter((step) => step !== null && typeof step === 'object') : []
      for (const step of source.steps) {
        if (typeof step.id !== 'string' || step.id === '') step.id = 'step'
        step.transitions = Array.isArray(step.transitions) ? step.transitions : []
      }
      source.settings = source.settings !== null && typeof source.settings === 'object' ? source.settings : {}
      source.layout = source.layout !== null && typeof source.layout === 'object' ? source.layout : {}
      source.layout.nodes = source.layout.nodes !== null && typeof source.layout.nodes === 'object' ? source.layout.nodes : {}
      if (typeof source.entryStep !== 'string' || !source.steps.some((step) => step.id === source.entryStep)) {
        source.entryStep = source.steps[0]?.id ?? ''
      }
      return source
    }

    /**
     * Column layout: shortest distance from the entry step. A saved position
     * (workflow.layout.nodes) wins over the computed one, so dragging sticks.
     */
    function layoutWorkflow(input) {
      const steps = Array.isArray(input?.steps) ? input.steps : []
      const byId = new Map(steps.map((step) => [String(step.id), step]))
      const entry = byId.has(String(input?.entryStep ?? '')) ? String(input.entryStep) : steps[0]?.id ?? ''
      const depth = new Map()
      const queue = []
      if (entry !== '') {
        depth.set(String(entry), 0)
        queue.push(String(entry))
      }
      for (let cursor = 0; cursor < queue.length; cursor += 1) {
        const step = byId.get(queue[cursor])
        const level = depth.get(queue[cursor]) + 1
        for (const transition of step?.transitions ?? []) {
          const target = String(transition?.goto ?? '')
          if (target === '' || target === '$done' || !byId.has(target) || depth.has(target)) continue
          depth.set(target, level)
          queue.push(target)
        }
      }
      let deepest = 0
      for (const level of depth.values()) deepest = Math.max(deepest, level)
      for (const step of steps) {
        if (depth.has(String(step.id))) continue
        deepest += 1
        depth.set(String(step.id), deepest)
      }

      const columns = new Map()
      for (const step of steps) {
        const level = depth.get(String(step.id)) ?? 0
        if (!columns.has(level)) columns.set(level, [])
        columns.get(level).push(String(step.id))
      }
      let widest = 1
      for (const row of columns.values()) widest = Math.max(widest, row.length)
      const fullWidth = widest * NODE_W + (widest - 1) * COL_GAP
      const stored = input?.layout?.nodes ?? {}
      const positions = {}

      // A deep graph (verifier → review → fix → summarize) gets tighter rows so
      // most workflows still fit in the canvas without scrolling.
      const levels = [...columns.keys()].sort((left, right) => left - right)
      const rowGap = levels.length <= 3 ? 78 : levels.length === 4 ? 56 : levels.length === 5 ? 46 : 38

      for (const level of levels) {
        const row = columns.get(level)
        const rowWidth = row.length * NODE_W + (row.length - 1) * COL_GAP
        row.forEach((id, index) => {
          const saved = stored[id]
          if (saved !== null && typeof saved === 'object' && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
            positions[id] = { x: Math.round(saved.x), y: Math.round(saved.y) }
            return
          }
          positions[id] = {
            x: Math.round(40 + (fullWidth - rowWidth) / 2 + index * (NODE_W + COL_GAP)),
            y: 96 + level * (NODE_H + rowGap),
          }
        })
      }

      let maxX = 40
      let maxY = 96
      for (const position of Object.values(positions)) {
        maxX = Math.max(maxX, position.x + NODE_W)
        maxY = Math.max(maxY, position.y + NODE_H)
      }
      const width = Math.max(560, maxX + 70)
      const done = { x: Math.round(width / 2 - PILL_W / 2), y: Math.round(maxY + 92) }
      const entryPosition = positions[String(entry)] ?? { x: 40, y: 96 }
      const start = {
        x: Math.round(entryPosition.x + NODE_W / 2 - PILL_W / 2),
        y: Math.max(10, Math.round(entryPosition.y - 70)),
      }
      return {
        positions,
        depth: Object.fromEntries(depth),
        size: { width, height: Math.max(340, done.y + PILL_H + 50) },
        start,
        done,
        entry: String(entry),
      }
    }

    function cubicAt(start, control1, control2, end) {
      return (t) => {
        const u = 1 - t
        const a = u * u * u
        const b = 3 * u * u * t
        const c = 3 * u * t * t
        const d = t * t * t
        return {
          x: a * start.x + b * control1.x + c * control2.x + d * end.x,
          y: a * start.y + b * control1.y + c * control2.y + d * end.y,
        }
      }
    }

    function edgeGeometry(from, box, self) {
      const start = { x: from.x + NODE_W / 2, y: from.y + NODE_H }
      const end = { x: box.x + box.w / 2, y: box.y }

      if (self) {
        const side = { x: from.x + NODE_W, y: from.y + NODE_H / 2 }
        const control1 = { x: side.x + 62, y: side.y - 26 }
        const control2 = { x: side.x + 62, y: from.y + NODE_H + 34 }
        return {
          d: `M ${side.x} ${side.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${start.x} ${start.y}`,
          at: cubicAt(side, control1, control2, start),
          label: { x: side.x + 46, y: from.y + NODE_H + 2 },
          back: false,
        }
      }
      if (end.y >= start.y + 6) {
        const reach = Math.max(26, Math.round((end.y - start.y) / 2))
        const control1 = { x: start.x, y: start.y + reach }
        const control2 = { x: end.x, y: end.y - reach }
        const at = cubicAt(start, control1, control2, end)
        return {
          d: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
          at,
          label: at(0.5),
          back: false,
        }
      }
      // Back edge: leave sideways, come back above the target.
      const direction = end.x >= start.x ? 1 : -1
      const bulge = start.x + direction * 74
      const control1 = { x: bulge, y: start.y + 44 }
      const control2 = { x: bulge, y: end.y - 44 }
      const at = cubicAt(start, control1, control2, end)
      return {
        d: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
        at,
        label: at(0.24),
        back: true,
      }
    }

    function buildDocument(input) {
      const document = JSON.parse(JSON.stringify(input))
      document.metadata = document.metadata !== null && typeof document.metadata === 'object' ? document.metadata : {}
      const id = String(document.metadata.id ?? '').trim()
      if (!SLUG.test(id)) throw new Error("L'identifiant doit être un slug [a-z0-9-].")
      document.metadata.id = id
      document.steps = Array.isArray(document.steps) ? document.steps : []
      if (document.steps.length === 0) throw new Error('Le workflow doit contenir au moins un bloc.')

      const ids = new Set()
      for (const step of document.steps) {
        const stepId = typeof step.id === 'string' ? step.id.trim() : ''
        if (stepId === '') throw new Error('Un bloc a un id vide.')
        if (ids.has(stepId)) throw new Error(`Id de bloc en double : « ${stepId} ».`)
        step.id = stepId
        ids.add(stepId)
      }
      for (const step of document.steps) {
        step.name = String(step.name ?? step.id)
        step.transitions = Array.isArray(step.transitions) ? step.transitions : []
        for (const transition of step.transitions) {
          const target = String(transition?.goto ?? '')
          if (target !== '$done' && !ids.has(target)) {
            throw new Error(`Le bloc « ${step.id} » pointe vers un bloc inconnu : « ${target} ».`)
          }
        }
      }
      document.entryStep = String(document.entryStep ?? '')
      if (!ids.has(document.entryStep)) throw new Error("Le bloc d'entrée n'existe pas.")
      document.settings = document.settings !== null && typeof document.settings === 'object' ? document.settings : {}
      if (!(Number(document.settings.maxIterations) > 0)) document.settings.maxIterations = 40
      if (document.startCondition === null || typeof document.startCondition !== 'object') {
        document.startCondition = { type: 'always' }
      }
      const nodes = document.layout?.nodes !== null && typeof document.layout?.nodes === 'object' ? document.layout.nodes : {}
      for (const key of Object.keys(nodes)) if (!ids.has(key)) delete nodes[key]
      document.layout = { nodes }
      return document
    }

    function newStep(id) {
      return {
        id,
        name: 'New step',
        type: 'agent',
        phase: 'build',
        agentId: 'openfox-builder',
        subGroup: '',
        prompt: '',
        transitions: [{ when: { type: 'always' }, goto: '$done' }],
      }
    }

    function freeStepId(input) {
      const taken = new Set((input.steps ?? []).map((step) => String(step?.id)))
      if (!taken.has('step')) return 'step'
      let index = 2
      while (taken.has(`step-${index}`)) index += 1
      return `step-${index}`
    }

    // ── shared form atoms ────────────────────────────────────────────────────
    function Field({ label, className, hint, children }) {
      return h(
        'label',
        { className: `ofx-field${className === undefined ? '' : ` ${className}`}` },
        h('span', null, label),
        children,
        hint === undefined ? null : h('span', { className: 'ofx-hint-line' }, hint),
      )
    }

    /** Local buffer so a slug can be typed without rewriting the step on each key. */
    function IdField({ value, onCommit }) {
      const [text, setText] = React.useState(value)
      React.useEffect(() => setText(value), [value])
      const commit = () => {
        const next = String(text ?? '').trim()
        if (next === value) return
        if (next === '' || /\s/.test(next)) {
          setText(value)
          return
        }
        onCommit(next)
      }
      return h('input', {
        value: text,
        spellCheck: false,
        onChange: (event) => setText(event.target.value),
        onBlur: commit,
        onKeyDown: (event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        },
      })
    }

    function TransitionFields({ transition, ids, onChange }) {
      const when = transition.when !== null && typeof transition.when === 'object' ? transition.when : { type: 'always' }
      const isMetadata = when.type === 'metadata_all_match' || when.type === 'metadata_all_in'
      return h(
        React.Fragment,
        null,
        h(
          Field,
          { label: 'Condition' },
          h(
            'select',
            {
              value: when.type ?? 'always',
              onChange: (event) => onChange((target) => { target.when = conditionDefaults(event.target.value, target.when) }),
            },
            CONDITION_TYPES.map(([value, label]) => h('option', { key: value, value }, label)),
          ),
        ),
        when.type === 'step_result'
          ? h(
              Field,
              { label: 'Résultat attendu' },
              h('input', {
                value: when.result ?? '',
                placeholder: 'success',
                onChange: (event) => onChange((target) => { target.when.result = event.target.value }),
              }),
            )
          : null,
        isMetadata
          ? h(
              Field,
              { label: 'Clé de métadonnée' },
              h('input', {
                value: when.key ?? '',
                placeholder: 'criteria',
                onChange: (event) => onChange((target) => { target.when.key = event.target.value }),
              }),
            )
          : null,
        isMetadata
          ? h(
              Field,
              { label: 'Champ' },
              h('input', {
                value: when.field ?? '',
                placeholder: 'status',
                onChange: (event) => onChange((target) => { target.when.field = event.target.value }),
              }),
            )
          : null,
        when.type === 'metadata_all_match'
          ? h(
              Field,
              { label: 'Valeur attendue' },
              h('input', {
                value: when.value ?? '',
                placeholder: 'passed',
                onChange: (event) => onChange((target) => { target.when.value = event.target.value }),
              }),
            )
          : null,
        when.type === 'metadata_all_in'
          ? h(
              Field,
              { label: 'Valeurs acceptées (séparées par des virgules)' },
              h('input', {
                value: Array.isArray(when.values) ? when.values.join(', ') : '',
                placeholder: 'completed, passed',
                onChange: (event) =>
                  onChange((target) => {
                    target.when.values = event.target.value
                      .split(',')
                      .map((entry) => entry.trim())
                      .filter((entry) => entry !== '')
                  }),
              }),
            )
          : null,
        h(
          Field,
          { label: 'Aller à' },
          h(
            'select',
            {
              value: transition.goto ?? '$done',
              onChange: (event) => onChange((target) => { target.goto = event.target.value }),
            },
            ids.map((id) => h('option', { key: id, value: id }, id === '$done' ? '$done — terminer' : id)),
          ),
        ),
        h(
          Field,
          { label: 'Groupe requis (optionnel)' },
          h('input', {
            value: transition.subGroup ?? '',
            placeholder: 'build',
            onChange: (event) => onChange((target) => { target.subGroup = event.target.value }),
          }),
        ),
      )
    }

    function TransitionRow({ transition, ids, onChange, onRemove }) {
      const [open, setOpen] = React.useState(false)
      return h(
        'div',
        { className: 'ofx-trans' },
        h(
          'div',
          { className: 'ofx-trans-head' },
          h(
            'button',
            { type: 'button', className: 'ofx-trans-title', onClick: () => setOpen((value) => !value) },
            h('span', { className: 'ofx-trans-when' }, conditionLabel(transition.when, transition)),
            h('span', { className: 'ofx-trans-arrow' }, '→'),
            h('span', { className: 'ofx-trans-goto' }, transition.goto ?? '?'),
          ),
          h('button', { type: 'button', className: 'ofx-mini is-danger', title: 'Supprimer', onClick: onRemove }, '×'),
        ),
        open
          ? h('div', { className: 'ofx-trans-body' }, h(TransitionFields, { transition, ids, onChange }))
          : null,
      )
    }

    // ── flow canvas ─────────────────────────────────────────────────────────
    function FlowCanvas({ def, selection, onSelect, onMove, onConnect }) {
      const layout = React.useMemo(() => layoutWorkflow(def), [def])
      const canvasRef = React.useRef(null)
      const linkRef = React.useRef(null)
      const [drag, setDrag] = React.useState(null)
      const [link, setLink] = React.useState(null)

      const toStage = React.useCallback((clientX, clientY) => {
        const node = canvasRef.current
        if (node === null) return { x: 0, y: 0 }
        const rect = node.getBoundingClientRect()
        return { x: clientX - rect.left + node.scrollLeft, y: clientY - rect.top + node.scrollTop }
      }, [])

      React.useEffect(() => {
        if (drag === null) return undefined
        const move = (event) => {
          const point = toStage(event.clientX, event.clientY)
          const snap = (value) => Math.round(value / 11) * 11
          onMove(drag.id, {
            x: Math.max(0, snap(drag.origin.x + point.x - drag.pointer.x)),
            y: Math.max(84, snap(drag.origin.y + point.y - drag.pointer.y)),
          })
        }
        const stop = () => setDrag(null)
        window.addEventListener('mousemove', move)
        window.addEventListener('mouseup', stop)
        return () => {
          window.removeEventListener('mousemove', move)
          window.removeEventListener('mouseup', stop)
        }
      }, [drag, onMove, toStage])

      const linkFrom = link === null ? null : link.from
      React.useEffect(() => {
        if (linkFrom === null) return undefined
        const hitTest = (point) => {
          for (const [id, position] of Object.entries(layout.positions)) {
            if (
              point.x >= position.x &&
              point.x <= position.x + NODE_W &&
              point.y >= position.y &&
              point.y <= position.y + NODE_H
            ) {
              return id
            }
          }
          if (
            point.x >= layout.done.x &&
            point.x <= layout.done.x + PILL_W &&
            point.y >= layout.done.y &&
            point.y <= layout.done.y + PILL_H
          ) {
            return '$done'
          }
          return null
        }
        const move = (event) => {
          const point = toStage(event.clientX, event.clientY)
          linkRef.current = { from: linkFrom, point, target: hitTest(point) }
          setLink(linkRef.current)
        }
        const stop = () => {
          const final = linkRef.current
          linkRef.current = null
          setLink(null)
          if (final !== null && final.target !== null && final.from !== final.target) onConnect(final.from, final.target)
        }
        window.addEventListener('mousemove', move)
        window.addEventListener('mouseup', stop)
        return () => {
          window.removeEventListener('mousemove', move)
          window.removeEventListener('mouseup', stop)
        }
      }, [linkFrom, layout, onConnect, toStage])

      const edges = []
      for (const step of def.steps ?? []) {
        const from = layout.positions[String(step?.id)]
        if (from === undefined) continue
        const transitions = Array.isArray(step.transitions) ? step.transitions : []
        transitions.forEach((transition, index) => {
          const target = String(transition?.goto ?? '')
          let box = null
          if (target === '$done') box = { x: layout.done.x, y: layout.done.y, w: PILL_W, h: PILL_H }
          else if (layout.positions[target] !== undefined) box = { ...layout.positions[target], w: NODE_W, h: NODE_H }
          if (box === null) return
          const self = target === String(step.id)
          const geometry = edgeGeometry(from, box, self)
          edges.push({
            key: `${step.id}:${index}`,
            stepId: String(step.id),
            index,
            transition,
            from,
            box,
            self,
            geometry,
            labelT: self ? 0.5 : geometry.back ? 0.24 : index === 0 ? 0.36 : index === 1 ? 0.66 : 0.5,
            color: target === '$done' ? TYPE_COLOR.done : typeColor(step.type),
            selected:
              selection !== null &&
              selection.kind === 'edge' &&
              selection.id === String(step.id) &&
              selection.index === index,
          })
        })
      }

      // Labels must not sit on a block or on each other: verify the midpoint,
      // then step the label away until it is clear.
      const boxes = [
        ...Object.values(layout.positions).map((position) => ({
          x: position.x - 4,
          y: position.y - 4,
          w: NODE_W + 8,
          h: NODE_H + 8,
        })),
        { x: layout.done.x, y: layout.done.y, w: PILL_W, h: PILL_H },
      ]
      const overlaps = (left, right) =>
        left.x < right.x + right.w && right.x < left.x + left.w && left.y < right.y + right.h && right.y < left.y + left.h
      const placed = []
      for (const edge of edges) {
        const text = conditionLabel(edge.transition.when, edge.transition)
        const width = Math.min(196, Math.round(text.length * 5.7) + 12)
        const height = 18
        const clear = (point) => {
          const candidate = { x: point.x - width / 2, y: point.y - height / 2, w: width, h: height }
          return !boxes.some((box) => overlaps(candidate, box)) && !placed.some((box) => overlaps(candidate, box))
        }
        // Walk along the curve first so a label always stays attached to its edge.
        const lowest = edge.from.y + NODE_H + 10
        const stops = []
        if (edge.self) {
          stops.push(edge.geometry.label)
        } else {
          for (const t of [edge.labelT, 0.5, 0.62, 0.3, 0.74, 0.4, 0.2, 0.86, 0.12, 0.92]) {
            const point = edge.geometry.at(t)
            if (point.y >= lowest) stops.push(point)
            stops.push({ x: point.x, y: point.y + 12 })
          }
        }
        let anchor = stops.find((point) => clear(point)) ?? null
        if (anchor === null) {
          const base = edge.self ? edge.geometry.label : edge.geometry.at(0.5)
          anchor = { x: base.x, y: Math.max(lowest, base.y) }
          for (let attempt = 0; attempt < 8; attempt += 1) {
            if (clear(anchor)) break
            anchor = { x: anchor.x + (attempt % 2 === 0 ? 22 : -10), y: Math.max(lowest, anchor.y + 22) }
          }
        }
        placed.push({ x: anchor.x - width / 2, y: anchor.y - height / 2, w: width, h: height })
        edge.label = { x: anchor.x, y: anchor.y, text }
      }
      const markerColors = [...new Set([...edges.map((edge) => edge.color), TYPE_COLOR.agent])]
      const markerId = (color) => `ofx-ar-${String(color).replace('#', '')}`

      const entryPosition = layout.positions[layout.entry]
      const startEdge =
        entryPosition === undefined
          ? null
          : `M ${layout.start.x + PILL_W / 2} ${layout.start.y + PILL_H} L ${entryPosition.x + NODE_W / 2} ${entryPosition.y}`

      return h(
        'div',
        {
          className: `ofx-canvas${drag === null && link === null ? '' : ' is-dragging'}`,
          ref: canvasRef,
          onMouseDown: () => onSelect(null),
        },
        h(
          'div',
          { className: 'ofx-stage', style: { width: `${layout.size.width}px`, height: `${layout.size.height}px` } },
          h(
            'svg',
            { className: 'ofx-edges', width: layout.size.width, height: layout.size.height },
            h(
              'defs',
              null,
              markerColors.map((color) =>
                h(
                  'marker',
                  {
                    key: color,
                    id: markerId(color),
                    viewBox: '0 0 8 8',
                    refX: 4,
                    refY: 7,
                    markerWidth: 7,
                    markerHeight: 7,
                    orient: 'auto',
                  },
                  h('path', {
                    d: 'M1 1.4 L4 6.5 L7 1.4',
                    fill: 'none',
                    stroke: color,
                    strokeWidth: 1.6,
                    strokeLinecap: 'round',
                    strokeLinejoin: 'round',
                  }),
                ),
              ),
            ),
            startEdge === null
              ? null
              : h('path', { d: startEdge, stroke: TYPE_COLOR.agent, strokeOpacity: 0.5, strokeWidth: 1.5, fill: 'none' }),
            edges.map((edge) =>
              h(
                'g',
                { key: edge.key },
                h('path', {
                  className: 'ofx-edge-hit',
                  d: edge.geometry.d,
                  stroke: 'transparent',
                  strokeWidth: 16,
                  fill: 'none',
                  onClick: (event) => {
                    event.stopPropagation()
                    onSelect({ kind: 'edge', id: edge.stepId, index: edge.index })
                  },
                }),
                h('path', {
                  d: edge.geometry.d,
                  stroke: edge.color,
                  strokeOpacity: edge.selected ? 0.95 : 0.5,
                  strokeWidth: edge.selected ? 2.4 : 1.5,
                  strokeDasharray: edge.geometry.back ? '6 5' : undefined,
                  fill: 'none',
                  markerEnd: `url(#${markerId(edge.color)})`,
                }),
              ),
            ),
            link === null
              ? null
              : (() => {
                  const from = layout.positions[link.from]
                  if (from === undefined) return null
                  return h('path', {
                    d: `M ${from.x + NODE_W / 2} ${from.y + NODE_H} L ${link.point.x} ${link.point.y}`,
                    style: { stroke: 'var(--dsw-alias-brand-primary)' },
                    strokeWidth: 1.8,
                    strokeDasharray: '5 4',
                    fill: 'none',
                  })
                })(),
          ),
          h(
            'div',
            {
              className: 'ofx-pill',
              style: { left: `${layout.start.x}px`, top: `${layout.start.y}px`, width: `${PILL_W}px`, height: `${PILL_H}px` },
            },
            'Start',
          ),
          (def.steps ?? []).map((step) => {
            const position = layout.positions[String(step.id)]
            if (position === undefined) return null
            const color = typeColor(step.type)
            const selected = selection !== null && selection.kind === 'step' && selection.id === String(step.id)
            return h(
              'div',
              {
                key: `node:${step.id}`,
                className: `ofx-node${selected ? ' is-selected' : ''}`,
                style: {
                  left: `${position.x}px`,
                  top: `${position.y}px`,
                  width: `${NODE_W}px`,
                  height: `${NODE_H}px`,
                  borderColor: color,
                  background: hexTint(color, 0.16),
                },
                onMouseDown: (event) => {
                  event.stopPropagation()
                  onSelect({ kind: 'step', id: String(step.id) })
                  setDrag({ id: String(step.id), pointer: toStage(event.clientX, event.clientY), origin: position })
                },
              },
              h('div', { className: 'ofx-node-name' }, step.name || step.id),
              h(
                'div',
                { className: 'ofx-node-meta', style: { color } },
                h('span', null, typeLabel(step.type)),
                typeof step.subGroup === 'string' && step.subGroup !== ''
                  ? h('span', { className: 'ofx-node-sub' }, `· ${step.subGroup}`)
                  : null,
                def.entryStep === step.id ? h('span', { className: 'ofx-node-entry' }, 'ENTRY') : null,
              ),
              h('span', { className: 'ofx-port is-in', style: { background: color } }),
              h('span', {
                className: 'ofx-port is-out',
                title: 'Glisser jusqu’à un bloc pour créer une transition',
                style: { background: color },
                onMouseDown: (event) => {
                  event.stopPropagation()
                  linkRef.current = {
                    from: String(step.id),
                    point: toStage(event.clientX, event.clientY),
                    target: null,
                  }
                  setLink(linkRef.current)
                },
              }),
            )
          }),
          h(
            'div',
            {
              className: 'ofx-pill',
              style: { left: `${layout.done.x}px`, top: `${layout.done.y}px`, width: `${PILL_W}px`, height: `${PILL_H}px` },
            },
            'Done',
          ),
          edges.map((edge) =>
            h(
              'div',
              {
                key: `label:${edge.key}`,
                className: `ofx-edge-label${edge.selected ? ' is-selected' : ''}`,
                style: { left: `${Math.round(edge.label.x)}px`, top: `${Math.round(edge.label.y)}px` },
              },
              edge.label.text,
            ),
          ),
        ),
      )
    }

    // ── properties panel ────────────────────────────────────────────────────
    function StepProperties({ def, step, ids, setStep, setEntry, renameStep, removeStep, addTransition, removeTransition, setTransition }) {
      const promptRef = React.useRef(null)
      const color = typeColor(step.type)
      const parameters = Array.isArray(def?.metadata?.parameters) ? def.metadata.parameters : []
      const chips = [...VAR_CHIPS, ...parameters.map((parameter) => `{{${String(parameter?.id ?? '')}}}`)]

      const insertToken = (token) => {
        const node = promptRef.current
        if (node === null) {
          setStep((target) => { target.prompt = `${target.prompt ?? ''}${token}` })
          return
        }
        const value = String(node.value ?? '')
        const start = node.selectionStart ?? value.length
        const end = node.selectionEnd ?? start
        const next = `${value.slice(0, start)}${token}${value.slice(end)}`
        setStep((target) => { target.prompt = next })
        window.requestAnimationFrame(() => {
          node.focus()
          node.setSelectionRange(start + token.length, start + token.length)
        })
      }

      return h(
        'div',
        { className: 'ofx-props-body' },
        h(
          'div',
          { className: 'ofx-props-title' },
          h('span', { className: 'ofx-tag', style: { color, background: hexTint(color, 0.18) } }, typeLabel(step.type)),
          def.entryStep === step.id
            ? h(
                'span',
                {
                  className: 'ofx-tag',
                  style: { color: 'var(--dsw-alias-bg-base)', background: 'var(--dsw-alias-brand-primary)' },
                },
                'ENTRY',
              )
            : h('button', { type: 'button', className: 'ofx-mini', onClick: () => setEntry(step.id) }, 'Set as entry'),
          h('span', { className: 'ofx-spacer' }),
          h('button', { type: 'button', className: 'ofx-mini is-danger', onClick: () => removeStep(step.id) }, 'Delete'),
        ),
        h(
          Field,
          { label: 'Name' },
          h('input', { value: step.name ?? '', onChange: (event) => setStep((target) => { target.name = event.target.value }) }),
        ),
        h(Field, { label: 'Id' }, h(IdField, { value: step.id, onCommit: (next) => renameStep(step.id, next) })),
        h(
          Field,
          { label: 'Type' },
          h(
            'select',
            {
              value: step.type ?? 'agent',
              onChange: (event) => setStep((target) => { target.type = event.target.value }),
            },
            STEP_TYPES.map((type) => h('option', { key: type, value: type }, typeLabel(type))),
          ),
        ),
        step.type === 'agent'
          ? h(
              Field,
              { label: 'Agent' },
              h(
                React.Fragment,
                null,
                h('input', {
                  value: step.agentId ?? '',
                  list: 'ofx-agents',
                  placeholder: 'openfox-builder',
                  onChange: (event) => setStep((target) => { target.agentId = event.target.value }),
                }),
                h('datalist', { id: 'ofx-agents' }, AGENT_CHOICES.map((id) => h('option', { key: id, value: id }))),
              ),
            )
          : null,
        step.type === 'sub_agent'
          ? h(
              Field,
              { label: 'Sub-Agent Type' },
              h(
                React.Fragment,
                null,
                h('input', {
                  value: step.subAgentType ?? '',
                  list: 'ofx-subagents',
                  placeholder: 'verifier',
                  onChange: (event) => setStep((target) => { target.subAgentType = event.target.value }),
                }),
                h('datalist', { id: 'ofx-subagents' }, SUB_AGENT_CHOICES.map((id) => h('option', { key: id, value: id }))),
              ),
            )
          : null,
        step.type === 'shell'
          ? h(
              Field,
              { label: 'Command' },
              h('input', {
                value: step.command ?? '',
                spellCheck: false,
                placeholder: 'npm test',
                onChange: (event) => setStep((target) => { target.command = event.target.value }),
              }),
            )
          : null,
        step.type === 'shell'
          ? h(
              Field,
              { label: 'Timeout (ms)' },
              h('input', {
                type: 'number',
                value: step.timeout ?? 300000,
                onChange: (event) => setStep((target) => { target.timeout = Number(event.target.value) || 0 }),
              }),
            )
          : null,
        step.type === 'parallel'
          ? h(
              Field,
              { label: 'Children (JSON)', hint: 'Liste de { id, type: "shell" | "sub_agent", command | subAgentType, prompt }.' },
              h('textarea', {
                className: 'ofx-textarea is-small',
                spellCheck: false,
                value: JSON.stringify(Array.isArray(step.children) ? step.children : [], null, 2),
                onChange: (event) => {
                  try {
                    const parsed = JSON.parse(event.target.value)
                    setStep((target) => { target.children = Array.isArray(parsed) ? parsed : [] })
                  } catch {
                    /* keep typing: an invalid draft is not written back */
                  }
                },
              }),
            )
          : null,
        step.type === 'agent' || step.type === 'sub_agent'
          ? h(
              Field,
              { label: 'Prompt' },
              h(
                React.Fragment,
                null,
                h('textarea', {
                  className: 'ofx-textarea is-mid',
                  ref: promptRef,
                  spellCheck: false,
                  value: step.prompt ?? '',
                  onChange: (event) => setStep((target) => { target.prompt = event.target.value }),
                }),
                h('div', { className: 'ofx-chips' }, chips.map((chip) => h('button', {
                  key: chip,
                  type: 'button',
                  className: 'ofx-chip',
                  onClick: () => insertToken(chip),
                }, chip))),
              ),
            )
          : null,
        step.type === 'agent'
          ? h(
              Field,
              { label: 'Nudge prompt', hint: 'Injecté quand l’étape est relancée.' },
              h('textarea', {
                className: 'ofx-textarea is-small',
                spellCheck: false,
                value: step.nudgePrompt ?? '',
                onChange: (event) => setStep((target) => { target.nudgePrompt = event.target.value }),
              }),
            )
          : null,
        step.type === 'user'
          ? h('div', { className: 'ofx-hint-line' }, 'Le moteur met le workflow en pause et attend le résultat envoyé par l’utilisateur.')
          : null,
        h(
          Field,
          { label: 'Phase' },
          h('input', {
            value: step.phase ?? '',
            placeholder: 'build',
            onChange: (event) => setStep((target) => { target.phase = event.target.value }),
          }),
        ),
        h(
          Field,
          { label: 'Sub-group' },
          h('input', {
            value: step.subGroup ?? '',
            placeholder: 'build',
            onChange: (event) => setStep((target) => { target.subGroup = event.target.value }),
          }),
        ),
        h(
          'div',
          { className: 'ofx-props-section' },
          h('span', null, `Transitions (${(step.transitions ?? []).length})`),
          h('button', { type: 'button', className: 'ofx-mini', onClick: () => addTransition(step.id) }, '+ Add'),
        ),
        (step.transitions ?? []).map((transition, index) =>
          h(TransitionRow, {
            key: `${step.id}:${index}`,
            transition,
            ids,
            onChange: (mutate) => setTransition(step.id, index, mutate),
            onRemove: () => removeTransition(step.id, index),
          }),
        ),
      )
    }

    function EdgeProperties({ def, selection, ids, setTransition, removeTransition }) {
      const step = (def.steps ?? []).find((item) => item.id === selection.id)
      const transition = step?.transitions?.[selection.index]
      if (transition === undefined) {
        return h('div', { className: 'ofx-props-empty' }, 'Cette transition n’existe plus.')
      }
      return h(
        'div',
        { className: 'ofx-props-body' },
        h(
          'div',
          { className: 'ofx-props-title' },
          h('span', { className: 'ofx-tag', style: { color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' } }, 'Transition'),
          h('span', { className: 'ofx-mini' }, `${step.id} → ${transition.goto ?? '?'}`),
        ),
        h(TransitionFields, {
          transition,
          ids,
          onChange: (mutate) => setTransition(step.id, selection.index, mutate),
        }),
        h(
          'button',
          { type: 'button', className: 'ofx-secondary', onClick: () => removeTransition(step.id, selection.index) },
          'Supprimer la transition',
        ),
      )
    }

    function PropertiesPanel({ def, selection, actions }) {
      const ids = [...(def.steps ?? []).map((step) => String(step.id)), '$done']
      const step =
        selection !== null && selection.kind === 'step'
          ? (def.steps ?? []).find((item) => item.id === selection.id)
          : undefined

      const body =
        selection === null
          ? h(
              'div',
              { className: 'ofx-props-empty' },
              'Clique un bloc ou une transition pour l’éditer.',
              h('br'),
              'Glisse depuis le port du bas d’un bloc vers un autre bloc pour créer une transition.',
            )
          : selection.kind === 'step' && step !== undefined
            ? h(StepProperties, {
                def,
                step,
                ids,
                setStep: (mutate) => actions.setStep(step.id, mutate),
                setEntry: actions.setEntry,
                renameStep: actions.renameStep,
                removeStep: actions.removeStep,
                addTransition: actions.addTransition,
                removeTransition: actions.removeTransition,
                setTransition: actions.setTransition,
              })
            : selection.kind === 'edge'
              ? h(EdgeProperties, {
                  def,
                  selection,
                  ids,
                  setTransition: actions.setTransition,
                  removeTransition: actions.removeTransition,
                })
              : h('div', { className: 'ofx-props-empty' }, 'Sélection introuvable — clique un autre bloc.')

      return h(
        'div',
        { className: 'ofx-props' },
        h(
          'div',
          { className: 'ofx-props-head' },
          h('span', null, 'Properties'),
          selection !== null && selection.kind === 'step' && step !== undefined
            ? h('span', { className: 'ofx-props-hint' }, `${step.id} · ${typeLabel(step.type)}`)
            : null,
        ),
        body,
      )
    }

    // ── workflow editor ─────────────────────────────────────────────────────
    function WorkflowEditor({ sessionId, initial, onDone, onCancel }) {
      const [def, setDef] = React.useState(() => normalizeDefinition(initial.definition))
      const [scope, setScope] = React.useState(initial.scope ?? 'global')
      const [selection, setSelection] = React.useState(null)
      const [mode, setMode] = React.useState('visual')
      const [jsonText, setJsonText] = React.useState('')
      const [paramsOpen, setParamsOpen] = React.useState(false)
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [busy, setBusy] = React.useState(false)

      const mutate = React.useCallback((fn) => {
        setDef((previous) => {
          const next = JSON.parse(JSON.stringify(previous))
          fn(next)
          return next
        })
      }, [])

      const setStep = React.useCallback(
        (id, fn) => mutate((next) => {
          const step = (next.steps ?? []).find((item) => item.id === id)
          if (step !== undefined) fn(step)
        }),
        [mutate],
      )

      const setEntry = React.useCallback((id) => mutate((next) => { next.entryStep = id }), [mutate])

      const renameStep = React.useCallback(
        (oldId, newId) => mutate((next) => {
          const steps = next.steps ?? []
          if (steps.some((item) => item.id === newId)) return
          const step = steps.find((item) => item.id === oldId)
          if (step === undefined) return
          step.id = newId
          for (const item of steps) {
            for (const transition of item.transitions ?? []) if (transition.goto === oldId) transition.goto = newId
          }
          if (next.entryStep === oldId) next.entryStep = newId
          const nodes = next.layout?.nodes ?? {}
          if (nodes[oldId] !== undefined) {
            nodes[newId] = nodes[oldId]
            delete nodes[oldId]
          }
        }),
        [mutate],
      )

      const moveNode = React.useCallback(
        (id, position) => mutate((next) => {
          next.layout = next.layout ?? {}
          next.layout.nodes = next.layout.nodes ?? {}
          next.layout.nodes[id] = position
        }),
        [mutate],
      )

      const connect = React.useCallback(
        (from, to) => mutate((next) => {
          const step = (next.steps ?? []).find((item) => item.id === from)
          if (step === undefined) return
          step.transitions = Array.isArray(step.transitions) ? step.transitions : []
          if (step.transitions.some((transition) => transition.goto === to)) return
          step.transitions.push({ when: { type: 'always' }, goto: to })
        }),
        [mutate],
      )

      const addTransition = React.useCallback(
        (id) => mutate((next) => {
          const step = (next.steps ?? []).find((item) => item.id === id)
          if (step === undefined) return
          step.transitions = Array.isArray(step.transitions) ? step.transitions : []
          step.transitions.push({ when: { type: 'always' }, goto: '$done' })
        }),
        [mutate],
      )

      const removeTransition = React.useCallback(
        (id, index) => mutate((next) => {
          const step = (next.steps ?? []).find((item) => item.id === id)
          if (step === undefined) return
          step.transitions = (step.transitions ?? []).filter((_transition, position) => position !== index)
        }),
        [mutate],
      )

      const setTransition = React.useCallback(
        (id, index, fn) => mutate((next) => {
          const step = (next.steps ?? []).find((item) => item.id === id)
          const transition = step?.transitions?.[index]
          if (transition !== undefined) fn(transition)
        }),
        [mutate],
      )

      const addStep = () => {
        const id = freeStepId(def)
        const index = (def.steps ?? []).length
        const position = {
          x: Math.round(40 + (index % 3) * (NODE_W + COL_GAP)),
          y: Math.round(96 + Math.floor(index / 3) * (NODE_H + ROW_GAP)),
        }
        mutate((next) => {
          next.steps = [...(next.steps ?? []), newStep(id)]
          next.layout = next.layout ?? {}
          next.layout.nodes = next.layout.nodes ?? {}
          next.layout.nodes[id] = position
          const anchor = selection !== null && selection.kind === 'step' ? selection.id : next.entryStep
          const source = (next.steps ?? []).find((item) => item.id === anchor)
          if (source !== undefined && source.id !== id) {
            source.transitions = Array.isArray(source.transitions) ? source.transitions : []
            if (!source.transitions.some((transition) => transition.goto === id)) {
              source.transitions.push({ when: { type: 'always' }, goto: id })
            }
          }
        })
        setSelection({ kind: 'step', id })
      }

      const removeStep = (id) => {
        const step = (def.steps ?? []).find((item) => item.id === id)
        if (!window.confirm(`Supprimer le bloc « ${step?.name ?? id} » ?`)) return
        mutate((next) => {
          next.steps = (next.steps ?? []).filter((item) => item.id !== id)
          for (const item of next.steps) {
            item.transitions = (item.transitions ?? []).filter((transition) => transition.goto !== id)
          }
          if (next.layout?.nodes !== undefined) delete next.layout.nodes[id]
          if (next.entryStep === id) next.entryStep = next.steps[0]?.id ?? ''
        })
        setSelection(null)
      }

      const addParameter = () =>
        mutate((next) => {
          next.metadata.parameters = Array.isArray(next.metadata.parameters) ? next.metadata.parameters : []
          next.metadata.parameters.push({ id: `param${next.metadata.parameters.length + 1}`, label: '', description: '', required: false })
        })

      const removeParameter = (index) =>
        mutate((next) => {
          next.metadata.parameters = (next.metadata.parameters ?? []).filter((_entry, position) => position !== index)
        })

      const save = async (close) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const document = buildDocument(def)
          await json(
            await fetch(`${BASE}/workflow/save`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                id: document.metadata.id,
                scope,
                session: sessionId,
                text: JSON.stringify(document, null, 2),
              }),
            }),
          )
          if (close) {
            onDone()
            return
          }
          setNotice(`Enregistré dans ${scope === 'project' ? 'le projet' : 'la config globale'}.`)
        } catch (saveError) {
          setError(saveError instanceof Error ? saveError.message : String(saveError))
        } finally {
          setBusy(false)
        }
      }

      const toggleJson = () => {
        if (mode === 'visual') {
          setJsonText(JSON.stringify(buildDocumentSilently(def), null, 2))
          setMode('json')
          return
        }
        try {
          const parsed = JSON.parse(jsonText)
          setDef(normalizeDefinition(parsed))
          setMode('visual')
          setError('')
        } catch (parseError) {
          setError(`JSON invalide : ${parseError instanceof Error ? parseError.message : String(parseError)}`)
        }
      }

      const metadata = def.metadata ?? {}
      const parameters = Array.isArray(metadata.parameters) ? metadata.parameters : []
      const ids = [...(def.steps ?? []).map((step) => String(step.id)), '$done']
      const actions = {
        setStep,
        setEntry,
        renameStep,
        removeStep,
        addTransition,
        removeTransition,
        setTransition,
      }

      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'ofx-wf-head' },
          h(
            'div',
            { className: 'ofx-wf-grid' },
            h(
              Field,
              { label: 'Name' },
              h('input', {
                value: metadata.name ?? '',
                onChange: (event) => mutate((next) => { next.metadata.name = event.target.value }),
              }),
            ),
            h(
              Field,
              { label: 'Id', className: 'is-size' },
              h('input', {
                value: metadata.id ?? '',
                spellCheck: false,
                onChange: (event) => mutate((next) => { next.metadata.id = event.target.value.trim() }),
              }),
            ),
            h(
              Field,
              { label: 'Description', className: 'is-grow' },
              h('input', {
                value: metadata.description ?? '',
                onChange: (event) => mutate((next) => { next.metadata.description = event.target.value }),
              }),
            ),
            h(
              Field,
              { label: 'Max iter.', className: 'is-size' },
              h('input', {
                type: 'number',
                value: def.settings?.maxIterations ?? 40,
                onChange: (event) => mutate((next) => {
                  next.settings = next.settings ?? {}
                  next.settings.maxIterations = Number(event.target.value) || 0
                }),
              }),
            ),
            h(
              Field,
              { label: 'Color', className: 'is-color' },
              h('input', {
                type: 'color',
                value: /^#[0-9a-f]{6}$/i.test(String(metadata.color ?? '')) ? metadata.color : '#3b82f6',
                onChange: (event) => mutate((next) => { next.metadata.color = event.target.value }),
              }),
            ),
          ),
          h(
            'div',
            { className: 'ofx-wf-params' },
            h(
              'button',
              { type: 'button', className: 'ofx-collapse', onClick: () => setParamsOpen((value) => !value) },
              `${paramsOpen ? '▾' : '▸'} PARAMETERS (${parameters.length})`,
            ),
            paramsOpen
              ? h(
                  'div',
                  { className: 'ofx-params' },
                  parameters.map((parameter, index) =>
                    h(
                      'div',
                      { key: `param:${index}`, className: 'ofx-param-row' },
                      h('input', {
                        value: parameter.id ?? '',
                        placeholder: 'id',
                        spellCheck: false,
                        onChange: (event) => mutate((next) => { next.metadata.parameters[index].id = event.target.value.trim() }),
                      }),
                      h('input', {
                        value: parameter.label ?? '',
                        placeholder: 'label',
                        onChange: (event) => mutate((next) => { next.metadata.parameters[index].label = event.target.value }),
                      }),
                      h('input', {
                        value: parameter.description ?? '',
                        placeholder: 'description',
                        onChange: (event) => mutate((next) => { next.metadata.parameters[index].description = event.target.value }),
                      }),
                      h(
                        'label',
                        { className: 'ofx-param-required' },
                        h('input', {
                          type: 'checkbox',
                          checked: parameter.required === true,
                          onChange: (event) => mutate((next) => { next.metadata.parameters[index].required = event.target.checked }),
                        }),
                        'required',
                      ),
                      h('button', { type: 'button', className: 'ofx-mini is-danger', title: 'Supprimer', onClick: () => removeParameter(index) }, '×'),
                    ),
                  ),
                  h('button', { type: 'button', className: 'ofx-mini', onClick: addParameter }, '+ Add parameter'),
                )
              : null,
          ),
          h(
            'div',
            { className: 'ofx-wf-saverow' },
            h('span', null, 'Save to:'),
            h(
              'select',
              { value: scope, onChange: (event) => setScope(event.target.value) },
              h('option', { value: 'global' }, 'Global — $DSH_HOME/openfox/workflows'),
              initial.canProject ? h('option', { value: 'project' }, 'Project — .openfox/workflows') : null,
            ),
            h('span', { className: 'ofx-spacer' }),
            h('button', { type: 'button', className: 'ofx-mini', onClick: toggleJson }, mode === 'json' ? 'Vue blocs' : 'Vue JSON'),
          ),
        ),
        mode === 'json'
          ? h(
              'div',
              { className: 'ofx-editor' },
              h('textarea', {
                className: 'ofx-textarea',
                spellCheck: false,
                value: jsonText,
                onChange: (event) => setJsonText(event.target.value),
              }),
              error === '' ? null : h('div', { className: 'ofx-error' }, error),
              h(
                'div',
                { className: 'ofx-actions' },
                h('button', { type: 'button', className: 'ofx-secondary', onClick: toggleJson }, 'Revenir aux blocs'),
              ),
            )
          : h(
              'div',
              { className: 'ofx-flow-wrap' },
              h(
                'div',
                { className: 'ofx-flow' },
                h(
                  'div',
                  { className: 'ofx-flow-head' },
                  h('span', null, 'Flow'),
                  h('button', { type: 'button', className: 'ofx-mini', onClick: addStep }, '+ Add Step'),
                ),
                h(FlowCanvas, { def, selection, onSelect: setSelection, onMove: moveNode, onConnect: connect }),
              ),
              h(PropertiesPanel, { def, selection, actions }),
            ),
        h(
          'div',
          { className: 'ofx-wf-foot' },
          h(
            'div',
            null,
            error === '' ? null : h('div', { className: 'ofx-error' }, error),
            error !== '' || notice === '' ? null : h('div', { className: 'ofx-hint-line' }, notice),
          ),
          h(
            'div',
            { className: 'ofx-actions' },
            h('button', { type: 'button', className: 'ofx-secondary', onClick: onCancel }, 'Close'),
            h('button', { type: 'button', className: 'ofx-secondary', disabled: busy, onClick: () => void save(false) }, busy ? 'Enregistrement…' : 'Save'),
            h('button', { type: 'button', className: 'ofx-primary', disabled: busy, onClick: () => void save(true) }, 'Save & Close'),
          ),
        ),
      )
    }

    /** Serialize without failing on a half-typed draft; used by the JSON toggle. */
    function buildDocumentSilently(input) {
      try {
        return buildDocument(input)
      } catch {
        return JSON.parse(JSON.stringify(input))
      }
    }

    const COMMAND_TEMPLATE = { id: 'my-command', name: 'My command', description: 'What it does', prompt: '' }

    function CommandEditor({ sessionId, initial, onDone, onCancel }) {
      const [id, setId] = React.useState(initial.id ?? '')
      const [name, setName] = React.useState(initial.name ?? '')
      const [description, setDescription] = React.useState(initial.description ?? '')
      const [scope, setScope] = React.useState(initial.scope ?? 'global')
      const [prompt, setPrompt] = React.useState(initial.prompt ?? '')
      const [error, setError] = React.useState('')
      const [busy, setBusy] = React.useState(false)

      const save = async () => {
        setBusy(true)
        setError('')
        try {
          await json(
            await fetch(`${BASE}/command/save`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ id, name, description, prompt, scope, session: sessionId }),
            }),
          )
          onDone()
        } catch (saveError) {
          setError(saveError instanceof Error ? saveError.message : String(saveError))
        } finally {
          setBusy(false)
        }
      }

      return h(
        'div',
        { className: 'ofx-editor' },
        h(
          'label',
          { className: 'ofx-field' },
          'Identifiant (slug [a-z0-9-])',
          h('input', { value: id, spellCheck: false, onChange: (event) => setId(event.target.value.trim()) }),
        ),
        h('label', { className: 'ofx-field' }, 'Nom', h('input', { value: name, onChange: (event) => setName(event.target.value) })),
        h(
          'label',
          { className: 'ofx-field' },
          'Description',
          h('input', { value: description, onChange: (event) => setDescription(event.target.value) }),
        ),
        h(
          'label',
          { className: 'ofx-field' },
          'Portée',
          h(
            'select',
            { value: scope, onChange: (event) => setScope(event.target.value) },
            h('option', { value: 'project' }, 'Project — .openfox/commands du workspace'),
            h('option', { value: 'global' }, 'Global — $DSH_HOME/openfox/commands'),
          ),
        ),
        h(
          'label',
          { className: 'ofx-field' },
          'Prompt injecté',
          h('textarea', {
            className: 'ofx-textarea',
            value: prompt,
            spellCheck: false,
            onChange: (event) => setPrompt(event.target.value),
          }),
        ),
        error === '' ? null : h('div', { className: 'ofx-error' }, error),
        h(
          'div',
          { className: 'ofx-actions' },
          h('button', { type: 'button', className: 'ofx-secondary', onClick: onCancel }, 'Annuler'),
          h('button', { type: 'button', className: 'ofx-primary', disabled: busy, onClick: save }, busy ? 'Enregistrement…' : 'Enregistrer'),
        ),
      )
    }

    function ManageModal({ sessionId, initialEditId, canProject, mode, onClose }) {
      const [workflows, setWorkflows] = React.useState(null)
      const [error, setError] = React.useState('')
      const [attempt, setAttempt] = React.useState(0)
      const [view, setView] = React.useState({ kind: 'list' })

      const load = React.useCallback(async () => {
        const payload = await json(await fetch(withSession(`${BASE}/workflows`, sessionId), { headers: { accept: 'application/json' } }))
        setWorkflows(Array.isArray(payload.workflows) ? payload.workflows : [])
      }, [sessionId])

      const [commands, setCommands] = React.useState(null)
      const [commandError, setCommandError] = React.useState('')

      const loadCommands = React.useCallback(async () => {
        const payload = await json(await fetch(withSession(`${BASE}/commands`, sessionId), { headers: { accept: 'application/json' } }))
        setCommands(Array.isArray(payload.commands) ? payload.commands : [])
      }, [sessionId])

      React.useEffect(() => {
        let alive = true
        setCommands(null)
        setCommandError('')
        loadCommands().catch((loadError) => {
          if (alive) setCommandError(loadError instanceof Error ? loadError.message : String(loadError))
        })
        return () => {
          alive = false
        }
      }, [loadCommands, attempt])

      React.useEffect(() => {
        let alive = true
        setWorkflows(null)
        setError('')
        load().catch((loadError) => {
          if (alive) setError(loadError instanceof Error ? loadError.message : String(loadError))
        })
        return () => {
          alive = false
        }
      }, [load, attempt])

      React.useEffect(() => {
        if (initialEditId === undefined || workflows === null) return
        void openEdit(initialEditId)
        // Only for the initial target.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [workflows])

      const uniqueId = (baseId) => {
        const taken = new Set((workflows ?? []).map((entry) => String(entry.id)))
        if (!taken.has(baseId)) return baseId
        let index = 2
        while (taken.has(`${baseId}-${index}`)) index += 1
        return `${baseId}-${index}`
      }

      const openEdit = async (id) => {
        try {
          const payload = await json(await fetch(withSession(`${BASE}/workflow?id=${encodeURIComponent(id)}`, sessionId)))
          setView({
            kind: 'editor',
            initial: {
              id,
              scope: payload.scope === 'bundled' ? 'global' : payload.scope,
              definition: JSON.parse(payload.text),
              canProject,
            },
          })
        } catch (openError) {
          setError(openError instanceof Error ? openError.message : String(openError))
        }
      }

      const openNew = (scope) => {
        const draft = JSON.parse(JSON.stringify(TEMPLATE))
        draft.metadata.id = uniqueId(draft.metadata.id)
        setView({
          kind: 'editor',
          initial: {
            id: draft.metadata.id,
            scope: scopeFor(scope),
            definition: draft,
            canProject,
          },
        })
      }

      const openClone = async (workflow) => {
        try {
          const payload = await json(await fetch(withSession(`${BASE}/workflow?id=${encodeURIComponent(workflow.id)}`, sessionId)))
          const draft = JSON.parse(payload.text)
          const newId = uniqueId(`${workflow.id}-copy`)
          draft.metadata = { ...(draft.metadata ?? {}), id: newId, name: `${workflow.name ?? workflow.id} (copy)` }
          setView({
            kind: 'editor',
            initial: { id: newId, scope: canProject ? 'project' : 'global', definition: draft, canProject },
          })
        } catch (cloneError) {
          setError(cloneError instanceof Error ? cloneError.message : String(cloneError))
        }
      }

      const remove = async (workflow) => {
        if (!window.confirm(`Supprimer « ${workflow.name ?? workflow.id} » (${workflow.tier}) ?`)) return
        try {
          await json(
            await fetch(`${BASE}/workflow/delete`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ id: workflow.id, scope: workflow.tier === 'project' ? 'project' : 'global', session: sessionId }),
            }),
          )
          await load()
        } catch (deleteError) {
          setError(deleteError instanceof Error ? deleteError.message : String(deleteError))
        }
      }

      /** A storage tier is not a scope: only "project" and "global" are writable. */
      const scopeFor = (tier) => (tier === 'project' ? 'project' : tier === 'global' ? 'global' : canProject ? 'project' : 'global')

      const openCommandNew = (scope) =>
        setView({
          kind: 'command-edit',
          initial: { ...COMMAND_TEMPLATE, scope: scopeFor(scope) },
        })

      const readCommand = async (command) =>
        json(
          await fetch(
            withSession(
              `${BASE}/command?id=${encodeURIComponent(command.id)}&scope=${encodeURIComponent(command.tier === 'project' ? 'project' : 'global')}`,
              sessionId,
            ),
          ),
        )

      const openCommandEdit = async (command) => {
        try {
          const payload = await readCommand(command)
          setView({ kind: 'command-edit', initial: { ...payload.command, scope: payload.scope } })
        } catch (editError) {
          setCommandError(editError instanceof Error ? editError.message : String(editError))
        }
      }

      const openCommandClone = async (command) => {
        try {
          const payload = await readCommand(command)
          setView({
            kind: 'command-edit',
            initial: {
              ...payload.command,
              id: `${command.id}-copy`,
              name: `${command.name ?? command.id} (copy)`,
              scope: canProject ? 'project' : 'global',
            },
          })
        } catch (cloneError) {
          setCommandError(cloneError instanceof Error ? cloneError.message : String(cloneError))
        }
      }

      /** Built-in commands are host verbs, not files: cloning is how you own an editable copy. */
      const openCommandCloneBuiltIn = (command) => {
        const source = COMMANDS.find((entry) => entry.id === command.id)
        setView({
          kind: 'command-edit',
          initial: {
            id: `${command.id}-custom`,
            name: `${command.name ?? command.id} (copy)`,
            description: source === undefined ? '' : source.detail,
            prompt: source === undefined ? '' : source.prompt,
            scope: canProject ? 'project' : 'global',
          },
        })
      }

      const removeCommand = async (command) => {
        if (!window.confirm(`Supprimer la commande « ${command.name ?? command.id} » (${command.tier}) ?`)) return
        try {
          await json(
            await fetch(`${BASE}/command/delete`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                id: command.id,
                scope: command.tier === 'project' ? 'project' : 'global',
                session: sessionId,
              }),
            }),
          )
          await loadCommands()
        } catch (deleteError) {
          setCommandError(deleteError instanceof Error ? deleteError.message : String(deleteError))
        }
      }

      const grouped = React.useMemo(() => {
        const map = { bundled: [], user: [], project: [] }
        for (const workflow of workflows ?? []) {
          const bucket = map[workflow.tier] ?? map.user
          bucket.push(workflow)
        }
        return map
      }, [workflows])

      const isCommands = mode === 'commands'

      const cardActions = (command, mode) => {
        if (mode === 'none') return null
        const builtIn = mode === 'builtin'
        return h(
          'div',
          { className: 'ofx-card-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'ofx-icon',
              title: builtIn ? 'Éditer (crée une copie éditable)' : 'Éditer',
              onClick: () => (builtIn ? openCommandCloneBuiltIn(command) : void openCommandEdit(command)),
            },
            ICON_EDIT,
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'ofx-icon',
              title: builtIn ? 'Cloner en commande éditable' : 'Cloner',
              onClick: () => (builtIn ? openCommandCloneBuiltIn(command) : void openCommandClone(command)),
            },
            ICON_COPY,
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'ofx-icon is-danger',
              title: builtIn ? 'Commande fournie par le plugin — non supprimable' : 'Supprimer',
              disabled: builtIn,
              onClick: () => {
                if (!builtIn) void removeCommand(command)
              },
            },
            ICON_TRASH,
          ),
        )
      }

      const commandCards = (list, tier, mode) =>
        list.map((command) =>
          h(
            'div',
            { key: `${tier}:${command.id}`, className: 'ofx-card' },
            h('span', { className: 'ofx-dot', style: { background: dotColor({ ...command, tier }) } }),
            h(
              'div',
              { className: 'ofx-card-main' },
              h(
                'div',
                { className: 'ofx-card-title' },
                h('span', { className: 'ofx-card-name' }, command.name ?? command.id),
                h('span', { className: 'ofx-card-id' }, command.id),
              ),
              h('div', { className: 'ofx-card-desc' }, command.description ?? ''),
            ),
            cardActions(command, mode),
          ),
        )

      const emptySection = (label, scope) =>
        h(
          'div',
          { className: 'ofx-empty' },
          label,
          h('button', { type: 'button', className: 'ofx-foot-action', onClick: () => openCommandNew(scope) }, '+ Ajouter'),
        )

      const storedCommands = commands ?? []
      const globalCommands = storedCommands.filter((command) => command.tier !== 'project')
      const projectCommands = storedCommands.filter((command) => command.tier === 'project')
      const builtInCommands = COMMANDS.map((entry) => ({ id: entry.id, name: entry.label, description: entry.detail }))

      const commandsBody = h(
        'div',
        { className: 'ofx-modal-body' },
        commandError === '' ? null : h('div', { className: 'ofx-error' }, commandError),
        h('div', { className: 'ofx-section' }, 'Built-in'),
        commandCards(builtInCommands, 'bundled', 'builtin'),
        h('div', { className: 'ofx-section' }, 'Global'),
        commands === null
          ? h('div', { className: 'ofx-empty' }, 'Chargement…')
          : globalCommands.length === 0
            ? emptySection('Aucune commande globale.', 'global')
            : commandCards(globalCommands, 'global', 'full'),
        h('div', { className: 'ofx-section' }, 'Project'),
        projectCommands.length === 0
          ? emptySection('Aucune commande de projet.', 'project')
          : commandCards(projectCommands, 'project', 'full'),
        h(
          'div',
          { className: 'ofx-empty' },
          "Une commande est un prompt réutilisable : `/openfox run <id>` l'injecte dans la conversation.",
        ),
      )

      const body =
        view.kind === 'command-edit'
          ? h(CommandEditor, {
              sessionId,
              initial: view.initial,
              onCancel: () => setView({ kind: 'list' }),
              onDone: async () => {
                setView({ kind: 'list' })
                await loadCommands()
              },
            })
          : isCommands
            ? commandsBody
            : view.kind === 'editor'
          ? h(WorkflowEditor, {
              sessionId,
              initial: view.initial,
              onCancel: () => setView({ kind: 'list' }),
              onDone: async () => {
                setView({ kind: 'list' })
                await load()
              },
            })
          : h(
              'div',
              { className: 'ofx-modal-body' },
              error === '' ? null : h('div', { className: 'ofx-error' }, error),
              workflows === null
                ? h('div', { className: 'ofx-empty' }, 'Chargement…')
                : SECTIONS.map((tier) =>
                    grouped[tier].length === 0
                      ? h(
                          React.Fragment,
                          { key: tier },
                          h('div', { className: 'ofx-section' }, TIER_LABEL[tier]),
                          h(
                            'div',
                            { className: 'ofx-empty' },
                            'Aucun workflow.',
                            tier === 'bundled'
                              ? null
                              : h(
                                  'button',
                                  { type: 'button', className: 'ofx-foot-action', onClick: () => openNew(tier) },
                                  '+ Ajouter',
                                ),
                          ),
                        )
                      : h(
                          React.Fragment,
                          { key: tier },
                          h('div', { className: 'ofx-section' }, TIER_LABEL[tier]),
                          grouped[tier].map((workflow) =>
                            h(
                              'div',
                              { key: `${tier}:${workflow.id}`, className: 'ofx-card' },
                              h('span', { className: 'ofx-dot', style: { background: dotColor(workflow) } }),
                              h(
                                'div',
                                { className: 'ofx-card-main' },
                                h(
                                  'div',
                                  { className: 'ofx-card-title' },
                                  h('span', { className: 'ofx-card-name' }, workflow.name ?? workflow.id),
                                  h('span', { className: 'ofx-card-id' }, workflow.id),
                                ),
                                h('div', { className: 'ofx-card-desc' }, workflow.description ?? ''),
                              ),
                              h(
                                'div',
                                { className: 'ofx-card-actions' },
                                h(
                                  'button',
                                  { type: 'button', className: 'ofx-icon', title: 'Éditer', onClick: () => void openEdit(workflow.id) },
                                  ICON_EDIT,
                                ),
                                h(
                                  'button',
                                  { type: 'button', className: 'ofx-icon', title: 'Cloner', onClick: () => void openClone(workflow) },
                                  ICON_COPY,
                                ),
                                h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'ofx-icon is-danger',
                                    title: tier === 'bundled' ? 'Un workflow built-in ne se supprime pas' : 'Supprimer',
                                    disabled: tier === 'bundled',
                                    onClick: () => void remove(workflow),
                                  },
                                  ICON_TRASH,
                                ),
                              ),
                            ),
                          ),
                        ),
                    ),
            )

      return h(
        'div',
        { className: `ofx-modal${view.kind === 'editor' ? ' is-editor' : ''}`, role: 'dialog', 'aria-label': 'Workflows' },
        h(
          'div',
          { className: 'ofx-modal-head' },
          h('span', { className: 'ofx-modal-title' }, isCommands ? 'Commandes' : 'Workflows'),
          h('button', { type: 'button', className: 'ofx-close', title: 'Fermer', onClick: onClose }, '✕'),
        ),
        view.kind === 'editor' || view.kind === 'command-edit'
          ? null
          : h(
              'div',
              { className: 'ofx-modal-intro' },
              h(
                'span',
                null,
                isCommands
                  ? 'Commandes OpenFox : prompts réutilisables, stockés par portée.'
                  : 'Les workflows définissent des processus agentiques multi-étapes avec des transitions conditionnelles.',
              ),
              h(
                'button',
                { type: 'button', className: 'ofx-primary', onClick: () => (isCommands ? openCommandNew() : openNew()) },
                '+ Nouveau',
              ),
            ),
        body,
      )
    }

    function Menu({ sessionId, canProject, onClose, onManage }) {
      const [tab, setTab] = React.useState('workflows')
      const [query, setQuery] = React.useState('')
      const [workflows, setWorkflows] = React.useState(null)
      const [error, setError] = React.useState('')
      const [attempt, setAttempt] = React.useState(0)

      React.useEffect(() => {
        let alive = true
        setWorkflows(null)
        setError('')
        fetch(withSession(`${BASE}/workflows`, sessionId), { headers: { accept: 'application/json' } })
          .then((response) => json(response))
          .then((payload) => {
            if (!alive) return
            setWorkflows(Array.isArray(payload.workflows) ? payload.workflows : [])
          })
          .catch(() => {
            if (alive) setError('Liste indisponible — vérifie que le plugin hôte est actif, puis réessaie.')
          })
        return () => {
          alive = false
        }
      }, [sessionId, attempt])

      const [commands, setCommands] = React.useState(null)

      React.useEffect(() => {
        let alive = true
        setCommands(null)
        fetch(withSession(`${BASE}/commands`, sessionId), { headers: { accept: 'application/json' } })
          .then((response) => json(response))
          .then((payload) => {
            if (alive) setCommands(Array.isArray(payload.commands) ? payload.commands : [])
          })
          .catch(() => {
            if (alive) setCommands([])
          })
        return () => {
          alive = false
        }
      }, [sessionId, attempt])

      React.useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const needle = query.trim().toLowerCase()
      const matches = (haystack) => needle === '' || String(haystack).toLowerCase().includes(needle)

      const rows = React.useMemo(() => {
        if (tab === 'commands') {
          const builtIn = COMMANDS.filter((entry) => matches(`${entry.label} ${entry.detail}`)).map((entry) => ({
            key: `builtin:${entry.id}`,
            title: entry.label,
            sub: entry.detail,
            badge: '',
            command: entry.detail.includes('<id>') ? null : entry.detail,
            run: null,
            edit: null,
          }))
          const stored = (commands ?? [])
            .filter((entry) => matches(`${entry.name} ${entry.id} ${entry.description ?? ''}`))
            .map((entry) => ({
              key: `stored:${entry.tier}:${entry.id}`,
              title: entry.name ?? entry.id,
              sub: entry.description || entry.id,
              badge: TIER_LABEL[entry.tier] ?? entry.tier ?? '',
              command: `/openfox run ${entry.id}`,
              run: { kind: 'command', id: entry.id },
              edit: () => onManage('commands', entry.id),
            }))
          return [...builtIn, ...stored]
        }
        return (workflows ?? [])
          .filter((entry) => matches(`${entry.name} ${entry.id} ${entry.description ?? ''}`))
          .map((entry) => ({
            key: entry.id,
            title: entry.name ?? entry.id,
            sub: entry.description || entry.id,
            badge: TIER_LABEL[entry.tier] ?? entry.tier ?? '',
            command: `/openfox start ${entry.id}`,
            run: { kind: 'workflow', id: entry.id },
            edit: () => onManage('workflows', entry.id),
          }))
      }, [tab, workflows, commands, needle, onManage])

      /** OpenFox launches from this list — copying a slash command is not a launch. */
      const execute = async (target) => {
        await postJson(target.kind === 'workflow' ? '/start' : '/command', { session: sessionId, id: target.id })
      }

      const body =
        tab === 'workflows' && error !== ''
          ? h(
              'div',
              { className: 'ofx-empty' },
              h('div', null, error),
              h('button', { type: 'button', className: 'ofx-retry', onClick: () => setAttempt((value) => value + 1) }, 'Réessayer'),
            )
          : tab === 'workflows' && workflows === null
            ? h('div', { className: 'ofx-empty' }, 'Chargement…')
            : rows.length === 0
              ? h('div', { className: 'ofx-empty' }, 'Aucun résultat')
              : rows.map((row) =>
                  h(
                    'button',
                    {
                      key: row.key,
                      type: 'button',
                      className: 'ofx-row',
                      onClick: () => {
                        if (row.run !== null && row.run !== undefined) {
                          execute(row.run)
                            .then(() => onClose())
                            .catch((runError) => setError(errorText(runError)))
                          return
                        }
                        if (row.command === null) return
                        try {
                          void navigator.clipboard.writeText(row.command)
                        } catch {
                          /* clipboard may be unavailable */
                        }
                        onClose()
                      },
                      title: row.run === null || row.run === undefined ? row.command ?? row.sub : `Lancer ${row.title}`,
                    },
                    h(
                      'span',
                      { className: 'ofx-row-main' },
                      h('span', { className: 'ofx-row-title' }, row.title),
                      h('span', { className: 'ofx-row-sub' }, row.sub),
                    ),
                    row.badge === '' ? null : h('span', { className: 'ofx-badge' }, row.badge),
                    row.edit === null
                      ? h('span', { className: 'ofx-hint', title: 'Exécuter' }, '⏎')
                      : h(
                          'span',
                          {
                            className: 'ofx-hint',
                            role: 'button',
                            title: 'Éditer',
                            onClick: (event) => {
                              event.stopPropagation()
                              row.edit()
                            },
                          },
                          ICON_EDIT,
                        ),
                  ),
                )

      return h(
        'div',
        { className: 'ofx-menu', role: 'dialog', 'aria-label': 'OpenFox' },
        h(
          'div',
          { className: 'ofx-search' },
          h('span', { className: 'ofx-search-icon', 'aria-hidden': true }, '⌕'),
          h('input', {
            className: 'ofx-input',
            value: query,
            autoFocus: true,
            spellCheck: false,
            placeholder: tab === 'commands' ? 'Rechercher une commande…' : 'Rechercher un workflow…',
            onChange: (event) => setQuery(event.target.value),
          }),
        ),
        h(
          'div',
          { className: 'ofx-tabs', role: 'tablist' },
          ['commands', 'workflows'].map((key) =>
            h(
              'button',
              {
                key,
                type: 'button',
                role: 'tab',
                'aria-selected': tab === key,
                className: `ofx-tab${tab === key ? ' is-active' : ''}`,
                onClick: () => setTab(key),
              },
              key === 'commands' ? 'Commandes' : `Workflows${workflows === null ? '' : ` (${workflows.length})`}`,
            ),
          ),
        ),
        h('div', { className: 'ofx-list' }, body),
        h(
          'div',
          { className: 'ofx-foot' },
          h(
            'button',
            {
              type: 'button',
              className: 'ofx-foot-action',
              onClick: () => onManage(tab === 'commands' ? 'commands' : 'workflows', undefined),
            },
            tab === 'commands' ? 'Gérer les commandes…' : 'Gérer les workflows…',
          ),
        ),
      )
    }

    function Trigger(props) {
      const sessionId = props === undefined || props === null ? undefined : props.sessionId
      const canProject = props === undefined || props === null ? false : props.canProject === true
      // This slot always receives the session id; the dock relies on it.
      if (typeof sessionId === 'string' && sessionId !== '') rememberSession(sessionId)
      const [open, setOpen] = React.useState(false)
      const [anchor, setAnchor] = React.useState(null)
      const [manage, setManage] = React.useState(null)
      const buttonRef = React.useRef(null)

      const toggle = () => {
        const rect = buttonRef.current?.getBoundingClientRect()
        if (rect !== undefined && rect !== null) {
          setAnchor({
            left: Math.max(8, Math.round(rect.right - 360)),
            bottom: Math.max(8, Math.round(window.innerHeight - rect.top + 8)),
          })
        }
        setOpen((value) => !value)
      }

      const manageLayer =
        manage === null
          ? null
          : ReactDOM.createPortal(
              h(
                React.Fragment,
                null,
                h('div', { className: 'ofx-backdrop', onClick: () => setManage(null) }),
                h(
                  'div',
                  {
                    className: 'ofx-modal-host',
                    style: {
                      left: '50%',
                      top: '50%',
                      transform: 'translate(-50%, -50%)',
                    },
                  },
                  h(ManageModal, {
                    sessionId,
                    canProject,
                    mode: manage.mode ?? 'workflows',
                    initialEditId: manage.editId,
                    onClose: () => setManage(null),
                  }),
                ),
              ),
              document.body,
            )

      return h(
        React.Fragment,
        null,
        h(
          'button',
          {
            ref: buttonRef,
            type: 'button',
            className: 'ofx-trigger',
            title: 'OpenFox — commandes et workflows',
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            onClick: toggle,
          },
          '⋯',
        ),
        open && anchor !== null
          ? ReactDOM.createPortal(
              h(
                'div',
                { className: 'ofx-anchor', style: { left: `${anchor.left}px`, bottom: `${anchor.bottom}px` } },
                h(Menu, {
                  sessionId,
                  canProject,
                  onClose: () => setOpen(false),
                  onManage: (mode, editId) => {
                    setOpen(false)
                    setManage({ mode, editId })
                  },
                }),
              ),
              document.body,
            )
          : null,
        manageLayer,
      )
    }

    /**
     * Test hook: the renderer lives inside this factory, so the headless test
     * stubs `window.__OPENFOX_DEBUG__ = {}` before loading and reads it back.
     * Nothing is created when the host page does not already define it.
     */
    if (typeof window === 'object' && window !== null && typeof window.__OPENFOX_DEBUG__ === 'object' && window.__OPENFOX_DEBUG__ !== null) {
      window.__OPENFOX_DEBUG__.components = {
        WorkflowEditor,
        FlowCanvas,
        PropertiesPanel,
        StepProperties,
        TransitionFields,
        Menu,
        ManageModal,
        WorkflowBar,
      }
      window.__OPENFOX_DEBUG__.pure = { normalizeDefinition, layoutWorkflow, buildDocument, conditionLabel, conditionDefaults }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.dshOpenfox = ''
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => tag.remove()
        }, 'openfox: menu styles')

        ctx.slots.inject('conversation.input.right', () =>
          ctx.slots.register(
            {
              name: 'conversation.input.right',
              id: 'openfox-menu',
              order: 20,
              inject: (sessionId) => ({ sessionId, canProject: true }),
            },
            Trigger,
          ),
        )

        // The bar above the composer: launch the workflow once criteria exist, and
        // answer a `user` gate with one button per transition result.
        ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.input.dock',
              id: 'openfox-workflow-bar',
              order: 20,
              inject: (sessionId) => ({ sessionId }),
            },
            WorkflowBar,
          ),
        )
      },
    }
  },
})
