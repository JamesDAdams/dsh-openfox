export const SPEC = `# OpenFox workflows — authoring reference (DeepSeek Harness)

A workflow is a declarative state machine in one JSON file, \`{id}.workflow.json\`.
The executor walks steps until it reaches a terminal state (\`$done\` or \`$blocked\`).
This is the same file format OpenFox uses; files are interchangeable.

## 1. Storage tiers and precedence

| Tier | Location | Notes |
| --- | --- | --- |
| bundled | shipped with dsh-openfox (\`workflows/\`) | read-only defaults |
| user | \`$DSH_HOME/workflows/\` | per-machine |
| project | \`<workspace>/.dsh/workflows/\` | committed with the repo — recommended for agent-authored workflows |

Merged by \`metadata.id\`, highest wins: **project > user > bundled**. A file needs
\`metadata.id\` and a non-empty \`steps\` array; anything else is skipped with a diagnostic
(\`openfox_workflow_list\` reports them).

## 2. Shape

\`\`\`jsonc
{
  "metadata": {
    "id": "build-verify",
    "name": "Build & Verify",
    "description": "Implement, verify, summarize.",
    "version": "1.0.0",
    "color": "#3b82f6",
    "parameters": [
      { "id": "feature", "label": "Feature name", "description": "What to implement", "required": true }
    ]
  },
  "entryStep": "build",
  "settings": { "maxIterations": 50 },
  "steps": [ /* see §3 */ ],
  "startCondition": { "type": "always" }
}
\`\`\`

\`entryStep\` must name a step. \`settings.maxIterations\` caps the whole run; exceeding it
blocks the run.

\`metadata.description\` is the one-line summary shown under the workflow name in the manage
list — write what the workflow does in human terms. It is optional: a workflow without one
renders a compact card. \`metadata.color\` tints the dot beside the name; without it the dot
falls back to the tier colour.

## 3. Steps

Every step has \`id\`, \`name\`, \`phase\` (\`build\` | \`verification\` | \`waiting\` | \`blocked\` | \`done\`),
\`transitions\`, and an optional \`subGroup\`. A step may also carry a \`description\` — one
line saying what it accomplishes, shown under its name on the flow block. It is documentation
for humans; the engine never reads it.

### 3.1 \`agent\` — a full turn of the calling agent

\`\`\`jsonc
{
  "id": "implement", "name": "Implement", "type": "agent", "phase": "build",
  "agentId": "openfox-builder",
  "prompt": "Implement the task and satisfy the {{criteriaCount}} criteria…",
  "nudgePrompt": "Keep going. {{reason}}",
  "transitions": [ /* … */ ]
}
\`\`\`

\`prompt\` runs in the current session. The step advances **only** after the agent calls
\`openfox_step_done\`; the result comes from its \`result\` argument and defaults to
\`completed\`. The agent should mark satisfied criteria \`completed\` via \`openfox_criteria\`.
\`agentId\` is advisory (which persona the workflow expects); pick the matching preset in the
session to honour it.

### 3.2 \`sub_agent\` — an isolated child turn

\`\`\`jsonc
{
  "id": "verify", "name": "Verifier", "type": "sub_agent", "phase": "verification",
  "subAgentType": "verifier",
  "prompt": "## Criteria\\n{{criteriaList}}",
  "transitions": [ /* … */ ]
}
\`\`\`

The tool returns a delegation instruction instead of running the child: spawn it with the
\`subagent\` tool, then report back with \`openfox_step_done\` (\`result\`, \`content\`).
Defaults to \`success\` when no result is given.

### 3.3 \`shell\` — run a command, branch on the exit code

\`\`\`jsonc
{ "id": "test", "name": "Test", "type": "shell", "phase": "verification",
  "command": "npm test", "timeout": 90000, "successExitCodes": [0], "transitions": [ /* … */ ] }
\`\`\`

Runs in the workspace and advances on its own with \`success\` / \`failure\`.
\`stepOutput\` exposes \`stdout\`, \`stderr\`, \`exitCode\`. Output is truncated
(config \`maxOutputChars\`). Commands run with Host privileges — see the plugin README.

### 3.4 \`user\` — a human gate

\`\`\`jsonc
{ "id": "approve", "name": "Approve", "type": "user", "phase": "verification",
  "transitions": [
    { "when": { "type": "step_result", "result": "go" }, "goto": "finalize" },
    { "when": { "type": "step_result", "result": "rework" }, "goto": "build" },
    { "when": { "type": "always" }, "goto": "finalize" }
  ] }
\`\`\`

Buttons come from the transitions: each \`step_result\` becomes one choice (its string is id
and label) and an \`always\` transition becomes \`Continue\`. Ask the user, then call
\`openfox_step_done\` with the chosen result.

### 3.5 \`parallel\` — children at once, then aggregate

\`\`\`jsonc
{
  "id": "reviews", "name": "Reviews", "type": "parallel", "phase": "verification",
  "maxConcurrency": 2,
  "children": [
    { "id": "lint", "type": "shell", "command": "npm run lint" },
    { "id": "review", "type": "sub_agent", "subAgentType": "code_reviewer", "prompt": "Review {{modifiedFiles}}" }
  ],
  "transitions": [ /* … */ ]
}
\`\`\`

Only \`shell\` and \`sub_agent\` children. All run, nothing is cancelled, then results aggregate:
all success → \`success\`, none → \`failure\`, otherwise \`partial\`. Shell children execute here;
sub_agent children come back as delegations and are reported through \`openfox_step_done\`
\`children\`. Per-child output is nested under \`stepOutput.<childId>\`. A parallel step costs
one iteration regardless of child count.

## 4. Transitions and conditions

Evaluated in order, first match wins. No match → \`$blocked\` ("No matching transition").

| Condition | Matches when |
| --- | --- |
| \`{ "type": "always" }\` | always — always keep one as the final fallback |
| \`{ "type": "step_result", "result": "x" }\` | the step returned exactly \`x\` |
| \`{ "type": "metadata_all_match", "key": "criteria", "field": "status", "value": "passed" }\` | every entry under \`key\` has \`field === value\` |
| \`{ "type": "metadata_all_in", "key": "criteria", "field": "status", "values": ["completed","passed"] }\` | every entry's \`field\` is one of \`values\` |

An **empty** entry list satisfies both metadata conditions. Conditions read the latest
metadata, so criteria updated during a step are visible to the next transition.

\`goto\` is a step \`id\`, \`$done\` or \`$blocked\`.

## 5. Template variables

\`{{workdir}}\`, \`{{reason}}\`, \`{{criteriaCount}}\`, \`{{pendingCount}}\`, \`{{criteriaList}}\`,
\`{{modifiedFiles}}\`, \`{{stepOutput.content}}\`, \`{{stepOutput.result}}\`,
\`{{stepOutput.stdout}}\`, \`{{stepOutput.stderr}}\`, \`{{stepOutput.exitCode}}\`,
\`{{stepOutput.stepDoneCalled}}\`, \`{{stepOutput.<childId>.<key>}}\`,
\`{{stepOutput.summary}}\`, \`{{params}}\`, \`{{<paramId>}}\`.

Built-ins win over launch parameters. Deprecated aliases: \`{{verifierFindings}}\` →
\`{{stepOutput.content}}\`, \`{{previousStepOutput}}\` → \`{{stepOutput.stdout}}\`.

## 6. Sub-groups

\`subGroup\` on a step groups steps so the group can be run alone (pass \`sub_group\` to
\`openfox_workflow_start\`). Only untagged transitions, transitions of the running group, and
transitions of an already-entered group are candidates. An untagged edge leaving the group
clamps to \`$done\`; an edge tagged with an entered group escapes and pulls its target in.

## 7. Acceptance criteria

Criteria live in session metadata, key \`criteria\`:

| Field | Meaning |
| --- | --- |
| \`id\` | auto-generated |
| \`description\` | what must be true and how to verify it |
| \`status\` | \`pending\` → \`completed\` (builder) → \`passed\` / \`failed\` (verifier) |

\`{{criteriaList}}\` renders \`[PASSED]\`, \`[NEEDS VERIFICATION]\` for \`completed\`,
\`[FAILED]\` and \`[NOT COMPLETED]\`. Gates normally use
\`metadata_all_in ["completed","passed"]\` to advance to verification, and
\`metadata_all_match "passed"\` to advance past it.

## 8. Authoring checklist

1. Choose the tier: project (\`.dsh/workflows/\`) unless it is machine-local.
2. Slug the id: \`[a-z0-9-]\`, filename \`{id}.workflow.json\`.
3. Fill \`metadata\` completely; add \`parameters\` for anything the user must supply.
4. Sketch the graph first; every step needs \`id\`, \`name\`, \`phase\`, \`transitions\`.
5. Agent prompts are concrete and end by calling \`openfox_step_done\`.
6. Order transitions specific-first and end with an \`always\` fallback.
7. Put a \`user\` step in front of anything irreversible.
8. Validate with \`openfox_workflow_get\` (it reports loader errors), then start it.

## 9. Troubleshooting

| Symptom | Cause |
| --- | --- |
| Workflow does not appear | invalid JSON, missing \`metadata.id\`, empty \`steps\`, or filename not \`*.workflow.json\` — \`openfox_workflow_list\` shows the diagnostic |
| Stuck on one agent step | \`openfox_step_done\` was never called |
| "No matching transition" | no condition matched — add an \`always\` fallback or fix the result string |
| Never leaves a step | result string mismatch (case/whitespace) |
| Blocked at start | \`startCondition\` evaluated false against current metadata |
| "Max iterations reached" | the loop has no terminating condition |
| Empty criteria gate passes | that is vacuous truth by design — define criteria first |
`
