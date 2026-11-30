# dsh-openfox

OpenFox's contract-driven workflow system, ported to DeepSeek Harness.

It brings three things from [co-l/openfox](https://github.com/co-l/openfox):

1. **The same workflow files.** `.workflow.json` documents keep OpenFox's format — five
   step types, ordered transitions, the four condition kinds, template variables and
   sub-groups. Files written for OpenFox load unchanged.
2. **The planner and builder agents**, as two selectable agent presets.
3. **The acceptance-criteria system**: criteria live in session metadata, the builder marks
   them `completed`, the verifier marks them `passed`/`failed`, and workflow transitions
   gate on those statuses.

## Install

Pack the workspace directory first, then install the tarball:

```powershell
cd <this directory>
npm pack                                    # -> dsh-openfox-<version>.tgz
plugin_manager install_bundle  target: <this directory>/dsh-openfox-<version>.tgz
```

Installing the directory itself does not work in a packaged Harness: `install_bundle` links
it, and a linked package does not resolve the Host's `@deepseek-ai/*` modules. The tarball
route copies the package into the profile, which is what makes those imports resolve. After
editing the sources, pack and install again — the installed copy is a snapshot, and a Host
restart plus a page reload are needed to load the new generation.

The bundle inserts six Loader rows: `openfox` (the tools) plus five agent presets, mirroring
OpenFox's own agent roster:

| Preset | Row | Role |
| --- | --- | --- |
| OpenFox planner | `preset-openfox-planner` | read-only exploration and criteria |
| OpenFox builder | `preset-openfox-builder` | implements the criteria (full tool set) |
| OpenFox Verifier | `preset-openfox-verifier` | verifies criteria, marks `passed`/`failed` |
| OpenFox Code Reviewer | `preset-openfox-code-reviewer` | reviews the git diff, records `review_findings` |
| OpenFox Explorer | `preset-openfox-explorer` | read-only codebase mapping |

The three sub-agent personas are ported from `src/server/agents/defaults/*.agent.md`. This
harness' `subagent` tool takes no preset argument, so a `sub_agent` step carries its persona in
the delegation instruction: the model passes it to the child verbatim, and picking the preset
by hand gives the same behaviour.

Starting a workflow **forces the session's preset** to the workflow's agent (OpenFox's builder
unless a step names another one). `agentPresets.select` refuses once the session has a finished
turn (`agent-presets/locked`), so the plugin falls back to `agentPresets.recompose` — the same
mount `select` performs internally, minus the guard. A planner session therefore gains the
builder's tools and persona on the spot, and `▶ Lancer Build & Verify` works from a plan
conversation.

Two deliberate consequences: the preset chip in the header is read from the session log, so it
keeps its old label until the session is reloaded; and a reload restores the recorded preset —
the plugin re-applies the rebind on the next start or step, so an in-flight run continues in
builder mode. If both paths are refused, `POST /start` answers `409` and the bar shows why.

## Workflow storage

| Tier | Location | Notes |
| --- | --- | --- |
| project | `<workspace>/.dsh/workflows/{id}.workflow.json` | committed with the repo, highest priority |
| user | `$DSH_HOME/workflows/` | per machine |
| bundled | this package's `workflows/` | `build-verify` |

Merged by `metadata.id`, project > user > bundled. Run state and session metadata are kept
in `$DSH_HOME/openfox/state/<sessionId>.json`, so the repository stays clean and a run
survives across turns.

## Tools

| Tool | Purpose |
| --- | --- |
| `openfox_workflow_list` | list the merged workflows, reporting skipped files and why |
| `openfox_workflow_get` | read one definition, with its path and tier |
| `openfox_workflow_spec` | the authoring reference (format, steps, conditions, templates) |
| `openfox_workflow_start` | start a run at `entryStep`, optionally with `params` or a `sub_group` slice |
| `openfox_step_done` | finish the waiting step and advance |
| `openfox_workflow_status` | current step, phase, iterations, criteria progress, nudge |
| `openfox_workflow_abort` | stop the run and mark it blocked |
| `openfox_criteria` | `criteria` / `todos` / `review_findings` CRUD |

### How a run drives the agent

Shell steps run inside the tool call. `agent`, `sub_agent` and `user` steps stop and hand
back instructions:

- **agent** — do the work in this session, then call `openfox_step_done`.
- **sub_agent** — spawn the child with the `subagent` tool, then report its outcome.
- **user** — ask the human, then call `openfox_step_done` with the chosen result.
- **parallel** with sub-agent children — spawn one child per delegation, report all of them
  through `openfox_step_done`'s `children`.

Nothing advances without `openfox_step_done`, which is what makes the acceptance criteria a
contract rather than a suggestion.

### Who may change the criteria

The plan is frozen once a step runs. `openfox_criteria` enforces the owner of the waiting step,
so a role cannot quietly reshape the contract the transitions read — a stray `remove` used to
empty the gate and drop the plan:

| Step owner | Allowed |
| --- | --- |
| builder (`openfox-builder`) | `update` an existing criterion to `completed`. No `add`, no `remove`, no text rewrite, never `passed`/`failed`. Closing `review_findings` is allowed. |
| verifier | `update` a criterion to `passed` or `failed`. Nothing else. |
| code reviewer | `add`/`update` on `review_findings` only. |
| planner, or no run | anything — the plan phase owns the criteria. |

Refused calls throw with the repair instruction instead of silently dropping the write. A child
sub-agent writes to its **parent's** document, so a verifier's verdict lands in the run that
spawned it rather than in an empty store of its own.

## Bundled workflows

- **default** — *Build & Verify*, the port of OpenFox's own
  `src/server/workflows/defaults/default.workflow.json`: same ids and order
  (`work_location` → `setup_workspace` → `build` → `verify` → `code_review` → `finalize` →
  `summarize`), same step types (1 user gate, 4 agents, 2 sub-agents), same transitions
  (`criteria.status ∈ {completed, passed}` to reach the verifier, back to `build` behind the
  `verify` sub-group gate when a criterion fails, `review_findings ∈ {resolved, dismissed}` to
  leave `finalize`), same `maxIterations: 12` and version `1.3.2`.
  The only substitutions are the tool names inside the prompts (`openfox_criteria`,
  `openfox_step_done`, `subagent`) and the builder agent id, `openfox-builder`, which is the
  preset this host registers.

## Configuration

| Key | Default | Meaning |
| --- | --- | --- |
| `stateDir` | `$DSH_HOME/openfox/state` | where run state and criteria are stored |
| `userWorkflowDir` | `$DSH_HOME/workflows` | the user tier |
| `bundledWorkflows` | `true` | include the workflows shipped in this package |
| `allowProjectWorkflows` | `true` | read `<workspace>/.dsh/workflows` |
| `shellSteps` | `true` | run `shell` steps and shell children |
| `shellTimeoutMs` | `60000` | default timeout for a shell step |
| `maxOutputChars` | `10000` | truncation limit for captured output |
| `language` | `auto` | UI language: `en`, `fr`, or `auto` (follow the browser) |

## Composer ⋯ menu

A "⋯" control appears at the right of the composer (`conversation.input.right`, just before
Send). It opens a model-picker-shaped panel: search field, **Commands** and **Workflows**
tabs, `Built-in` / `Global` / `Project` badges.

- The Workflows tab reads `GET /api/dsh-openfox/workflows?session=<id>`, served by the host
  plugin, which resolves the session workspace: all three tiers (project, global, bundled)
  are listed, with their badge.
- Clicking a row copies the matching command (`/openfox start <id>`).
- The command is the real capability: `/openfox start <id>` starts the run and **injects the
  waiting step into the session** (`agent.followup`), so the model starts working.
  `/openfox list` and `/openfox status` answer in the thread.

OpenFox's **Build & Verify** ships as the bundled `default` workflow — see *Bundled workflows*.

## Workflow bar above the composer

`conversation.input.dock` renders OpenFox's workflow bar, polling
`GET /api/dsh-openfox/session?session=<id>`:

- **Criteria in the Todo, no run** — `▶ Lancer Build & Verify` appears and starts the workflow,
  handing its first step to the model (`POST /api/dsh-openfox/start` → `agent.followup`).
- **A run is active** — the workflow name, its colour, the current step and
  `n / m critères vérifiés`.
- **A `user` step is waiting** — one button per outgoing `step_result` transition
  (*Work in current workspace*, *Start a new workspace*), so the gate is answered with a click
  (`POST /api/dsh-openfox/step`) instead of typing, plus `✕` to abort the run
  (`POST /api/dsh-openfox/abort`).
- Rows in the ⋯ menu now **run** what they list (`/start` for workflows, `/command` for stored
  commands) instead of copying a slash command.

## Visual workflow editor

Editing a workflow opens OpenFox's block editor rather than raw JSON:

- **Header** — `Name`, `Id`, `Description`, `Max iter.` and `Color` edit `metadata` and
  `settings`. The description is shown under the workflow name in the manage list, so it is
  the line that explains what a workflow does at a glance; leaving it empty keeps the card
  compact (no empty line is rendered).
- **Flow canvas** — one block per step, coloured by type (agent, sub-agent, shell, user,
  parallel), a `Start` pill above the entry step and a `Done` pill below the graph. Each
  transition is drawn as a curve, labelled with its condition; an unconditional `always`
  transition is drawn without a label (the arrow already says it), while a sub-group gate
  keeps one. Self-loops and back edges (verifier → builder) are drawn as loops and dashed
  curves, and a back edge runs in the gutter to the right of the cards instead of crossing
  behind them. A condition label is never truncated: it is sized to its text (wrapping on two lines when long) and placed clear of
  the blocks, the pills, the other labels and the unrelated edges — on a dense graph the
  canvas widens rather than dropping a label on top of a block.
- **Blocks** — drag a block to move it; the position is saved in `layout.nodes` inside the
  workflow file, so the graph reopens where you left it. Drag from the block's bottom port
  onto another block (or `Done`) to create a transition.
- **Properties** — select a block for its name, id, type and type-specific fields (agent id,  sub-agent type, shell command and timeout, parallel children), phase, sub-group, prompt
  with variable chips (`{{workdir}}`, `{{criteriaList}}`, `{{modifiedFiles}}`, workflow
  parameters…), nudge prompt, and the transition list. Select a transition to edit its
  condition, target and sub-group gate. Every labelled property carries a small ⓘ tooltip
  explaining what it does and how the engine uses it — hover or focus it to read it.
- **Per-element description** — every element carries its own `description`: the workflow
  itself (shown in the manage list) and each step (shown under its name on the flow block).
  A step description is drawn in full: the block grows to fit every wrapped line, and the
  height the browser measures feeds back into the canvas so the rows below and the outgoing
  edges stay clear of the text. Step descriptions are documentation for humans — the engine
  never reads them, and leaving one empty keeps both the block and the saved file compact.
- **Parameters** — the collapsible `PARAMETERS (n)` header edits `metadata.parameters`.
- **Save to** — global config or project, as before. `Vue JSON` switches to the raw document
  for hand-editing; `Save` keeps the modal open, `Save & Close` returns to the list.

The editor validates before writing: slug id, non-empty step list, unique step ids, every
transition targeting an existing step or `$done`, and a reachable entry step. The host then
re-validates the same document with the engine's own `validateWorkflow`.

## UI language

The plugin ships two dictionaries, `en` and `fr`, covering every label, tooltip,
dialog and error message of the plugin's own surfaces. By default OpenFox follows
the DSH UI language (**Settings → General → Language**) and repaints live when you
switch it. Set `language` in the plugin config only to pin the plugin's own copy
independently of the shell:

| Value | Effect |
| --- | --- |
| `auto` | follow the DSH UI language (default) |
| `en` | English for OpenFox, whatever the shell language |
| `fr` | French for OpenFox, whatever the shell language |

The setting is read from `GET /api/dsh-openfox/config` when the plugin mounts; an
explicit `en`/`fr` applies on the next page load, while a DSH language switch is
picked up immediately. Workflow and command *content* (names, prompts,
descriptions you write) is never translated — only the plugin's chrome.

## Commands

A command is a **reusable prompt**, stored like workflows:

| Tier | Location |
| --- | --- |
| global | `$DSH_HOME/openfox/commands/{id}.command.json` |
| project | `<workspace>/.dsh/commands/{id}.command.json` |

Each file carries `{ "id", "name", "description", "prompt" }`. `/openfox run <id>` injects the
prompt into the conversation (`agent.followup`), so the model acts on it.

The **Commands** tab lists the built-in `/openfox list|status|start|run` commands, then the
global and project commands with their badges. "Gérer les commandes…" opens the same modal as
workflows: **Built-in / Global / Project** sections, edit, clone, delete, and "+ Nouveau".

## Todo panel

Acceptance criteria are published on the Harness's native todo channel (`todo/write`). The
`todos` projection folds that event last-wins, so the strip above the composer shows the
workflow contract — what is left, and what the verifier has already closed — instead of
staying empty. Status mapping:

| Criterion | Todo |
| --- | --- |
| `pending` | `pending` |
| `completed` (built, not yet verified) | `in_progress` |
| `passed` | `completed` |
| `failed` | `pending` |

The plugin republishes it on every `openfox_*` tool call, so the strip follows each criteria
change without waiting for a turn boundary.

## Security

**Shell steps execute with the Harness Host process's privileges**, not through the agent's
sandbox and approval path. A workflow file is therefore trusted input: only run workflows
you have read. Set `shellSteps: false` to refuse them entirely.

## Differences from upstream OpenFox

- `session_metadata` is called `openfox_criteria` (same keys and actions).
- `step_done` / `return_value` are one tool, `openfox_step_done`, taking `result` and `content`.
- `sub_agent` steps are delegated to the Harness `subagent` tool instead of an in-process
  child turn, so the child gets a real isolated context.
- `workspace` and `project_tasks` steps are not implemented; use a `user` gate instead.

Run `node test/run.mjs` for the headless executor suite.

## Tests

```powershell
cd test/vendor; npm install; cd ../..
npm test                                  # or: node test/run.mjs, test/render.mjs, test/interact.mjs, test/bar.mjs
```

| Suite | Covers |
| --- | --- |
| `test/run.mjs` | workflow loading, the OpenFox default fixture, personas, the criteria ownership guard, the executor state machine, store round-trips |
| `test/render.mjs` | the client's menu, modals and workflow editor, rendered with jsdom |
| `test/interact.mjs` | clicks, keyboard, the ⋯ menu and the Manage-workflows modal |
| `test/bar.mjs` | the launch bar above the composer, against a stubbed `fetch` |

`test/vendor/node_modules` is git-ignored: it only holds react, react-dom, jsdom and yaml for
the rendering suites, and the plugin itself ships none of them.
