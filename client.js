/**
 * OpenFox composer menu — a vertical-dots control above Send.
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

    // ── i18n ────────────────────────────────────────────────────────────────
    // One dictionary per shipped language, registered with the DSH locale
    // service at mount. `t` resolves the active language at render time, so a
    // shell language switch repaints the plugin's own surfaces.
    const STRINGS = {
      en: {
        'app.title': 'OpenFox — commands and workflows',
        'app.workflows': 'Workflows',
        'app.commands': 'Commands',
        'app.manageWorkflows': 'Manage workflows…',
        'app.manageCommands': 'Manage commands…',
        'app.launch': 'Launch a workflow',
        'app.leave': 'Leave the workflow',
        'app.status': 'Workflow status',
        'app.start': 'Start the workflow, switching the session to the OpenFox builder',
        'app.run': 'Run',
        'app.searchWorkflow': 'Search a workflow…',
        'app.searchCommand': 'Search a command…',
        'app.noResult': 'No result',
        'app.loading': 'Loading…',
        'app.retry': 'Retry',
        'app.listUnavailable': 'List unavailable — check that the host plugin is active, then retry.',
        'tier.bundled': 'Built-in',
        'tier.custom': 'Custom',
        'tier.global': 'Global',
        'tier.project': 'Project',
        'wf.none': 'No workflow.',
        'wf.add': '+ Add',
        'wf.edit': 'Edit',
        'wf.clone': 'Clone',
        'wf.delete': 'Delete',
        'wf.deleteBuiltin': 'A built-in workflow cannot be deleted',
        'wf.editCreatesCopy': 'Edit (creates an editable copy)',
        'wf.flow': 'Flux',
        'wf.addStep': '+ Add Step',
        'wf.zoom': 'Flow zoom',
        'wf.zoomIn': 'Zoom in',
        'wf.zoomOut': 'Zoom out',
        'wf.jsonView': 'JSON view',
        'wf.blockView': 'Block view',
        'wf.save': 'Save',
        'wf.saving': 'Saving…',
        'wf.saveClose': 'Save & Close',
        'wf.saveKeep': 'Save',
        'wf.close': 'Close',
        'wf.cancel': 'Cancel',
        'wf.properties': 'Properties',
        'wf.emptyPanel': 'Click a block or a transition to edit it.',
        'wf.dragHint': 'Drag from the bottom port of a block onto another block to create a transition.',
        'wf.dragPort': 'Drag onto a block to create a transition',
        'wf.savedTo': 'Saved to {scope}.',
        'wf.intro': 'Workflows define multi-step agentic processes with conditional transitions.',
        'wf.deleteTransition': 'Delete the transition',
        'wf.setEntry': 'Set as entry',
        'wf.entry': 'ENTRY',
        'wf.start': 'Start',
        'wf.done': 'Done',
        'wf.doneTarget': '$done — finish',
        'wf.transition': 'Transition',
        'wf.stepNotFound': 'Selection not found — click another block.',
        'wf.newStepName': 'New step',
        'wf.field.name': 'Name',
        'wf.field.id': 'Id',
        'wf.field.description': 'Description',
        'wf.field.maxIter': 'Max iter.',
        'wf.field.color': 'Color',
        'wf.field.type': 'Type',
        'wf.field.agent': 'Agent',
        'wf.field.subAgentType': 'Sub-Agent Type',
        'wf.field.command': 'Command',
        'wf.field.timeout': 'Timeout (ms)',
        'wf.field.children': 'Children (JSON)',
        'wf.field.prompt': 'Prompt',
        'wf.field.nudge': 'Nudge prompt',
        'wf.field.phase': 'Phase',
        'wf.field.subGroup': 'Sub-group',
        'wf.field.condition': 'Condition',
        'wf.field.expectedResult': 'Expected result',
        'wf.field.metaKey': 'Metadata key',
        'wf.field.metaField': 'Field',
        'wf.field.expectedValue': 'Expected value',
        'wf.field.acceptedValues': 'Accepted values (comma separated)',
        'wf.field.goto': 'Go to',
        'wf.field.requiredGroup': 'Required group (optional)',
        'wf.transitions': 'Transitions',
        'wf.addTransition': '+ Add',
        'wf.parameters': 'PARAMETERS',
        'wf.addParameter': '+ Add parameter',
        'wf.saveTo': 'Save to:',
        'wf.paramsHint': 'List of { id, type: "shell" | "sub_agent", command | subAgentType, prompt }.',
        'wf.nudgeHint': 'Injected when the step is resumed.',
        'wf.userPauses': 'The engine pauses the workflow and waits for the result sent by the user.',
        'cmd.builtin': 'Built-in',
        'cmd.noneGlobal': 'No global command.',
        'cmd.noneProject': 'No project command.',
        'cmd.hint': 'A command is a reusable prompt: `/openfox run <id>` injects it into the conversation.',
        'cmd.field.id': 'Id (slug [a-z0-9-])',
        'cmd.field.name': 'Name',
        'cmd.field.description': 'Description',
        'cmd.field.scope': 'Scope',
        'cmd.field.prompt': 'Injected prompt',
        'cmd.scopeProject': 'Project — .dsh/commands of the workspace',
        'cmd.scopeGlobal': 'Global — $DSH_HOME/openfox/commands',
        'wf.scopeGlobal': 'Global — $DSH_HOME/workflows',
        'wf.scopeProject': 'Project — .dsh/workflows',
        'err.slug': 'The id must be a [a-z0-9-] slug.',
        'err.emptySteps': 'The workflow must contain at least one block.',
        'err.emptyId': 'A block has an empty id.',
        'err.duplicateId': 'Duplicate block id: "{id}".',
        'err.unknownTarget': 'Block "{from}" points to an unknown block: "{to}".',
        'err.noEntry': 'The entry block does not exist.',
        'err.invalidJson': 'Invalid JSON: {message}',
        'err.unreadable': 'Unreadable response from the plugin (HTTP {status}) — check that the host restarted.',
        'err.idMismatch': 'metadata.id "{id}" must match [a-z0-9-].',
        'info.name': 'Human-readable title of the workflow — shown as the card title in the list and in the workflow bar while a run is active.',
        'info.id': 'Stable slug [a-z0-9-] that identifies the workflow. It is also the filename ({id}.workflow.json) and the id passed to openfox_workflow_start. A higher tier (project > user > bundled) with the same id replaces the whole workflow.',
        'info.description': 'One-line summary shown under the workflow name in the list — say what the workflow does. Optional: leave empty and the card renders without this line.',
        'info.descriptionHint': 'Shown under the workflow name in the list; leave empty to keep the card compact.',
        'info.maxIter': 'Safety cap on how many steps one run may take. Exceeding it blocks the run with "Max iterations reached" — protects against a loop with no terminating condition.',
        'info.color': 'Tint for the dot beside the workflow name and for the progress bar of an active run. Defaults to the tier colour (bundled blue, project green, user purple).',
        'info.stepName': 'Label of this block on the flow canvas and in the status line. Purely descriptive — transitions target the Id, not the name.',
        'info.stepDescription': 'What this step accomplishes, in one line. Shown on the flow block under its name — it is the note that tells a reader why the step exists.',
        'info.stepId': 'Unique identifier of the step inside this workflow. Every transition points to it, and $done is the reserved exit. Renaming rewrites the transitions that pointed to the old id.',
        'info.stepType': 'What the step does: Agent runs a turn in this session, Sub-Agent delegates to a child, Shell runs a command and branches on its exit code, User pauses for a human choice, Parallel runs several children at once.',
        'info.agent': 'Which persona this step expects (openfox-builder, openfox-planner…). Advisory: pick the matching preset in the session to honour it. The step advances only after the agent calls openfox_step_done.',
        'info.subAgentType': 'Role of the isolated child to spawn (verifier, code_reviewer, explorer…). The step returns a delegation instruction: spawn it with the subagent tool, then report back through openfox_step_done.',
        'info.command': 'Shell command run in the workspace. Its stdout/stderr/exitCode are exposed as {{stepOutput.stdout}} and {{stepOutput.exitCode}}; the step branches on the exit code via its transitions. Runs with Host privileges.',
        'info.timeout': 'How long the command may run before it is killed. A timeout counts as a failure, which your transitions can catch.',
        'info.children': 'Steps executed at once — only shell and sub_agent children. All run, nothing is cancelled, then results aggregate: all success → success, none → failure, otherwise partial. A parallel step costs one iteration regardless of child count.',
        'info.prompt': 'Instructions for this step. Use the variable chips below to interpolate values such as {{criteriaList}}, {{workdir}} or a launch parameter. End it by telling the agent to call openfox_step_done.',
        'info.nudge': 'Extra instructions injected when the step is resumed instead of started fresh — {{reason}} carries why it is being nudged.',
        'info.phase': 'Where this step sits in the lifecycle — build, verification, waiting, blocked or done. It drives how the run is reported, not how it executes.',
        'info.subGroup': 'Optional tag grouping steps so the group can be run alone with openfox_workflow_start(sub_group). Steps without a tag always run.',
        'info.condition': 'Guard that decides whether this edge is taken. Transitions are evaluated in order and the first match wins, so keep an "always" fallback last — otherwise the run blocks with "No matching transition".',
        'info.expectedResult': 'Exact string the previous step must return to take this edge (case-sensitive). On a user step, each result becomes a button the human clicks.',
        'info.metaKey': 'Which metadata list to inspect — usually "criteria" for acceptance criteria. Note that an empty list satisfies the condition (vacuous truth).',
        'info.metaField': 'Field read on each entry of the list — "status" for criteria.',
        'info.expectedValue': 'Every entry must equal this exact value. Typical gate past verification: all criteria must be "passed".',
        'info.acceptedValues': 'Every entry must be one of these values. Typical gate into verification: every criterion is "completed" or "passed".',
        'info.goto': 'Target step when the condition matches, or $done to finish the run successfully.',
        'info.requiredGroup': 'Restricts this edge to a sub-group run: it is only a candidate while that group is running or has already been entered. Left empty, the edge applies to every run.',
        'info.paramId': 'Parameter id: this is the key used in openfox_workflow_start(params) and the {{id}} variable in prompts.',
        'info.paramLabel': 'Short human label shown when the value is requested.',
        'info.paramDescription': 'Explains to the user what value to supply for this parameter.',
        'info.paramRequired': 'When checked, the run will not start until this parameter is supplied.',
        'info.cmdId': 'Slug that names the command. `/openfox run <id>` injects its prompt into the conversation, so keep it short and typeable.',
        'info.cmdName': 'Display name shown as the card title in the Commands list.',
        'info.cmdDescription': 'One-line summary of what the command does, shown under its name in the list.',
        'info.cmdScope': 'Where the command is stored. Project commands live with the repo and apply to that workspace; global commands follow you across every session.',
        'info.cmdPrompt': 'The reusable prompt inserted into the conversation when the command runs. This is the body that does the work.',
        'help.show': 'Explain this field',
        'help.hide': 'Hide the explanation',
        // Built-in commands (labels and prompts, resolved at render time).
        'cmd.list.label': 'List the workflows',
        'cmd.list.prompt': 'List the OpenFox workflows available in this workspace, then ask which one to start.',
        'cmd.status.prompt': 'Report the current OpenFox workflow run: step, phase, iterations and criteria progress.',
        'cmd.start.prompt': 'Start the OpenFox workflow I name, and carry out its first step.',
        'cmd.template.name': 'My command',
        'cmd.template.description': 'What it does',
        // A new workflow is authored copy: its defaults follow the UI language.
        'wf.template.name': 'My workflow',
        'wf.template.description': 'What this workflow does.',
        'wf.template.stepName': 'Implement',
        'wf.template.prompt': 'Implement the task, mark each criterion `completed` with `openfox_criteria`, then call `openfox_step_done`.',
        'wf.unnamed': 'Workflow',
        'wf.copySuffix': '{name} (copy)',
        'wf.transitionGone': 'This transition no longer exists.',
        'wf.required': 'required',
        'wf.placeholder.description': 'Implement, verify, summarize.',
        'wf.placeholder.stepDescription': 'Implement the feature and mark the criteria completed.',
        'wf.placeholder.label': 'label',
        'type.agent': 'Agent',
        'type.sub_agent': 'Sub-Agent',
        'type.shell': 'Shell',
        'type.user': 'User',
        'type.parallel': 'Parallel',
        'type.done': 'Done',
        'cond.always': 'always',
        'cond.result': 'result',
        'cond.stepResult': 'step result =',
        'cond.allMatch': 'every entry matches',
        'cond.allIn': 'every entry in […]',
        'app.new': '+ New',
        'app.runNamed': '▶ Run {name}',
        'app.runHint': 'Run {name}',
        'confirm.deleteStep': 'Delete block "{name}"?',
        'confirm.deleteWorkflow': 'Delete "{name}" ({tier})?',
        'confirm.deleteCommand': 'Delete command "{name}" ({tier})?',
      },
      fr: {
        'app.title': 'OpenFox — commandes et workflows',
        'app.workflows': 'Workflows',
        'app.commands': 'Commandes',
        'app.manageWorkflows': 'Gérer les workflows…',
        'app.manageCommands': 'Gérer les commandes…',
        'app.launch': 'Lancer un workflow',
        'app.leave': 'Quitter le workflow',
        'app.status': 'État du workflow',
        'app.start': 'Démarrer le workflow, en passant la session en OpenFox builder',
        'app.run': 'Exécuter',
        'app.searchWorkflow': 'Rechercher un workflow…',
        'app.searchCommand': 'Rechercher une commande…',
        'app.noResult': 'Aucun résultat',
        'app.loading': 'Chargement…',
        'app.retry': 'Réessayer',
        'app.listUnavailable': 'Liste indisponible — vérifiez que le plugin hôte est actif, puis réessayez.',
        'tier.bundled': 'Intégré',
        'tier.custom': 'Personnalisé',
        'tier.global': 'Global',
        'tier.project': 'Projet',
        'wf.none': 'Aucun workflow.',
        'wf.add': '+ Ajouter',
        'wf.edit': 'Modifier',
        'wf.clone': 'Cloner',
        'wf.delete': 'Supprimer',
        'wf.deleteBuiltin': 'Un workflow intégré ne se supprime pas',
        'wf.editCreatesCopy': 'Modifier (crée une copie éditable)',
        'wf.flow': 'Flux',
        'wf.addStep': '+ Ajouter un bloc',
        'wf.zoom': 'Zoom du flux',
        'wf.zoomIn': 'Zoomer',
        'wf.zoomOut': 'Dézoomer',
        'wf.jsonView': 'Vue JSON',
        'wf.blockView': 'Vue blocs',
        'wf.save': 'Enregistrer',
        'wf.saving': 'Enregistrement…',
        'wf.saveClose': 'Enregistrer et fermer',
        'wf.saveKeep': 'Enregistrer',
        'wf.close': 'Fermer',
        'wf.cancel': 'Annuler',
        'wf.properties': 'Propriétés',
        'wf.emptyPanel': 'Cliquez sur un bloc ou une transition pour l’éditer.',
        'wf.dragHint': 'Glissez depuis le port du bas d’un bloc vers un autre bloc pour créer une transition.',
        'wf.dragPort': 'Glisser jusqu’à un bloc pour créer une transition',
        'wf.savedTo': 'Enregistré dans {scope}.',
        'wf.intro': 'Les workflows définissent des processus agentiques multi-étapes avec des transitions conditionnelles.',
        'wf.deleteTransition': 'Supprimer la transition',
        'wf.setEntry': 'Définir comme entrée',
        'wf.entry': 'ENTRÉE',
        'wf.start': 'Début',
        'wf.done': 'Fin',
        'wf.doneTarget': '$done — terminer',
        'wf.transition': 'Transition',
        'wf.stepNotFound': 'Sélection introuvable — cliquez sur un autre bloc.',
        'wf.newStepName': 'Nouveau bloc',
        'wf.field.name': 'Nom',
        'wf.field.id': 'Id',
        'wf.field.description': 'Description',
        'wf.field.maxIter': 'Itér. max',
        'wf.field.color': 'Couleur',
        'wf.field.type': 'Type',
        'wf.field.agent': 'Agent',
        'wf.field.subAgentType': 'Type de sous-agent',
        'wf.field.command': 'Commande',
        'wf.field.timeout': 'Délai (ms)',
        'wf.field.children': 'Enfants (JSON)',
        'wf.field.prompt': 'Prompt',
        'wf.field.nudge': 'Prompt de relance',
        'wf.field.phase': 'Phase',
        'wf.field.subGroup': 'Sous-groupe',
        'wf.field.condition': 'Condition',
        'wf.field.expectedResult': 'Résultat attendu',
        'wf.field.metaKey': 'Clé de métadonnée',
        'wf.field.metaField': 'Champ',
        'wf.field.expectedValue': 'Valeur attendue',
        'wf.field.acceptedValues': 'Valeurs acceptées (séparées par des virgules)',
        'wf.field.goto': 'Aller à',
        'wf.field.requiredGroup': 'Groupe requis (optionnel)',
        'wf.transitions': 'Transitions',
        'wf.addTransition': '+ Ajouter',
        'wf.parameters': 'PARAMÈTRES',
        'wf.addParameter': '+ Ajouter un paramètre',
        'wf.saveTo': 'Enregistrer vers :',
        'wf.paramsHint': 'Liste de { id, type: "shell" | "sub_agent", command | subAgentType, prompt }.',
        'wf.nudgeHint': 'Injecté quand l’étape est relancée.',
        'wf.userPauses': 'Le moteur met le workflow en pause et attend le résultat envoyé par l’utilisateur.',
        'cmd.builtin': 'Intégrées',
        'cmd.noneGlobal': 'Aucune commande globale.',
        'cmd.noneProject': 'Aucune commande de projet.',
        'cmd.hint': 'Une commande est un prompt réutilisable : `/openfox run <id>` l’injecte dans la conversation.',
        'cmd.field.id': 'Identifiant (slug [a-z0-9-])',
        'cmd.field.name': 'Nom',
        'cmd.field.description': 'Description',
        'cmd.field.scope': 'Portée',
        'cmd.field.prompt': 'Prompt injecté',
        'cmd.scopeProject': 'Projet — .dsh/commands du workspace',
        'cmd.scopeGlobal': 'Global — $DSH_HOME/openfox/commands',
        'wf.scopeGlobal': 'Global — $DSH_HOME/workflows',
        'wf.scopeProject': 'Projet — .dsh/workflows',
        'err.slug': 'L’identifiant doit être un slug [a-z0-9-].',
        'err.emptySteps': 'Le workflow doit contenir au moins un bloc.',
        'err.emptyId': 'Un bloc a un id vide.',
        'err.duplicateId': 'Id de bloc en double : « {id} ».',
        'err.unknownTarget': 'Le bloc « {from} » pointe vers un bloc inconnu : « {to} ».',
        'err.noEntry': 'Le bloc d’entrée n’existe pas.',
        'err.invalidJson': 'JSON invalide : {message}',
        'err.unreadable': 'Réponse illisible du plugin (HTTP {status}) — vérifiez que l’hôte a bien redémarré.',
        'err.idMismatch': 'metadata.id « {id} » doit correspondre à [a-z0-9-].',
        'info.name': 'Titre lisible du workflow — affiché comme titre de la carte dans la liste et dans la barre pendant une exécution.',
        'info.id': 'Slug stable [a-z0-9-] qui identifie le workflow. C’est aussi le nom de fichier ({id}.workflow.json) et l’id passé à openfox_workflow_start. Un niveau supérieur (projet > utilisateur > intégré) avec le même id remplace tout le workflow.',
        'info.description': 'Résumé en une ligne affiché sous le nom du workflow dans la liste — dites ce que fait le workflow. Optionnel : laissé vide, la carte s’affiche sans cette ligne.',
        'info.descriptionHint': 'Affiché sous le nom dans la liste ; laisser vide garde la carte compacte.',
        'info.maxIter': 'Plafond de sécurité du nombre d’étapes d’une exécution. Le dépasser bloque le run avec « Max iterations reached » — protège d’une boucle sans condition de sortie.',
        'info.color': 'Teinte de la pastille à côté du nom et de la barre de progression d’un run actif. Par défaut la couleur du niveau (intégré bleu, projet vert, utilisateur violet).',
        'info.stepName': 'Libellé de ce bloc sur le canevas et dans la ligne d’état. Purement descriptif — les transitions ciblent l’Id, pas le nom.',
        'info.stepDescription': 'Ce que cette étape accomplit, en une ligne. Affiché sur le bloc sous son nom — c’est la note qui explique pourquoi l’étape existe.',
        'info.stepId': 'Identifiant unique de l’étape dans ce workflow. Toutes les transitions le ciblent, et $done est la sortie réservée. Le renommer réécrit les transitions qui pointaient vers l’ancien id.',
        'info.stepType': 'Ce que fait l’étape : Agent joue un tour dans cette session, Sous-agent délègue à un enfant, Shell exécute une commande et branche sur son code de sortie, Utilisateur met en pause pour un choix humain, Parallèle lance plusieurs enfants à la fois.',
        'info.agent': 'Persona attendu par cette étape (openfox-builder, openfox-planner…). Indicatif : choisissez le preset correspondant dans la session. L’étape n’avance qu’après l’appel à openfox_step_done.',
        'info.subAgentType': 'Rôle de l’enfant isolé à lancer (verifier, code_reviewer, explorer…). L’étape renvoie une instruction de délégation : lancez-la avec l’outil subagent, puis rendez compte via openfox_step_done.',
        'info.command': 'Commande shell exécutée dans le workspace. Sa sortie et son code sont exposés via {{stepOutput.stdout}} et {{stepOutput.exitCode}} ; l’étape branche sur le code de sortie. S’exécute avec les privilèges de l’hôte.',
        'info.timeout': 'Durée maximale avant que la commande soit tuée. Un délai dépassé compte comme un échec, que vos transitions peuvent intercepter.',
        'info.children': 'Étapes exécutées en parallèle — uniquement des enfants shell et sub_agent. Toutes s’exécutent, rien n’est annulé, puis les résultats s’agrègent : tout succès → succès, aucun → échec, sinon partiel. Une étape parallèle coûte une itération quel que soit le nombre d’enfants.',
        'info.prompt': 'Instructions pour cette étape. Utilisez les puces de variables ci-dessous pour interpoler {{criteriaList}}, {{workdir}} ou un paramètre. Terminez en demandant à l’agent d’appeler openfox_step_done.',
        'info.nudge': 'Instructions supplémentaires injectées quand l’étape est relancée plutôt que démarrée à neuf — {{reason}} porte la raison.',
        'info.phase': 'Position de l’étape dans le cycle de vie — build, verification, waiting, blocked ou done. Cela pilote le compte rendu du run, pas son exécution.',
        'info.subGroup': 'Étiquette facultative regroupant des étapes pour lancer le groupe seul avec openfox_workflow_start(sub_group). Les étapes sans étiquette s’exécutent toujours.',
        'info.condition': 'Garde qui décide si cette transition est prise. Les transitions sont évaluées dans l’ordre et la première correspondance gagne : gardez un repli « always » en dernier, sinon le run bloque avec « No matching transition ».',
        'info.expectedResult': 'Chaîne exacte que l’étape précédente doit renvoyer pour prendre cette transition (sensible à la casse). Sur une étape user, chaque résultat devient un bouton cliquable.',
        'info.metaKey': 'Liste de métadonnées à inspecter — généralement « criteria » pour les critères d’acceptation. Notez qu’une liste vide satisfait la condition (vérité par vacuité).',
        'info.metaField': 'Champ lu sur chaque entrée de la liste — « status » pour les critères.',
        'info.expectedValue': 'Chaque entrée doit être égale à cette valeur exacte. Garde typique après vérification : tous les critères doivent être « passed ».',
        'info.acceptedValues': 'Chaque entrée doit valoir l’une de ces valeurs. Garde typique vers la vérification : chaque critère est « completed » ou « passed ».',
        'info.goto': 'Étape cible quand la condition correspond, ou $done pour terminer le run avec succès.',
        'info.requiredGroup': 'Restreint cette transition à un run de sous-groupe : elle n’est candidate que pendant ce groupe ou après son entrée. Laissé vide, la transition s’applique à tous les runs.',
        'info.paramId': 'Id du paramètre : c’est la clé utilisée dans openfox_workflow_start(params) et la variable {{id}} dans les prompts.',
        'info.paramLabel': 'Libellé court affiché lorsque la valeur est demandée.',
        'info.paramDescription': 'Explique à l’utilisateur quelle valeur fournir pour ce paramètre.',
        'info.paramRequired': 'Coché, le run ne démarre pas tant que ce paramètre n’est pas fourni.',
        'info.cmdId': 'Slug qui nomme la commande. `/openfox run <id>` injecte son prompt dans la conversation : gardez-le court et facile à taper.',
        'info.cmdName': 'Nom affiché comme titre de la carte dans la liste des commandes.',
        'info.cmdDescription': 'Résumé en une ligne de ce que fait la commande, affiché sous son nom dans la liste.',
        'info.cmdScope': 'Où la commande est stockée. Les commandes de projet vivent avec le dépôt et s’appliquent à ce workspace ; les commandes globales vous suivent dans toutes les sessions.',
        'info.cmdPrompt': 'Le prompt réutilisable inséré dans la conversation quand la commande s’exécute. C’est le corps qui fait le travail.',
        'help.show': 'Expliquer ce champ',
        'help.hide': 'Masquer l’explication',
        // Commandes intégrées (libellés et prompts, résolus au rendu).
        'cmd.list.label': 'Lister les workflows',
        'cmd.list.prompt': 'Liste les workflows OpenFox disponibles dans ce workspace, puis demande lequel démarrer.',
        'cmd.status.prompt': 'Indique l’état du workflow OpenFox en cours : étape, phase, itérations et progression des critères.',
        'cmd.start.prompt': 'Démarre le workflow OpenFox que je nomme et exécute sa première étape.',
        'cmd.template.name': 'Ma commande',
        'cmd.template.description': 'Ce qu’elle fait',
        // Un nouveau workflow est un contenu modèle : ses valeurs par défaut
        // suivent la langue de l’interface.
        'wf.template.name': 'Mon workflow',
        'wf.template.description': 'Ce que fait ce workflow.',
        'wf.template.stepName': 'Implémenter',
        'wf.template.prompt': 'Implémente la tâche, marque chaque critère `completed` avec `openfox_criteria`, puis appelle `openfox_step_done`.',
        'wf.unnamed': 'Workflow',
        'wf.copySuffix': '{name} (copie)',
        'wf.transitionGone': 'Cette transition n’existe plus.',
        'wf.required': 'requis',
        'wf.placeholder.description': 'Implémenter, vérifier, résumer.',
        'wf.placeholder.stepDescription': 'Implémente la fonctionnalité et marque les critères comme terminés.',
        'wf.placeholder.label': 'libellé',
        'type.agent': 'Agent',
        'type.sub_agent': 'Sous-agent',
        'type.shell': 'Shell',
        'type.user': 'Utilisateur',
        'type.parallel': 'Parallèle',
        'type.done': 'Terminé',
        'cond.always': 'toujours',
        'cond.result': 'résultat',
        'cond.stepResult': 'résultat =',
        'cond.allMatch': 'chaque entrée correspond',
        'cond.allIn': 'chaque entrée dans […]',
        'app.new': '+ Nouveau',
        'app.runNamed': '▶ Lancer {name}',
        'app.runHint': 'Lancer {name}',
        'confirm.deleteStep': 'Supprimer le bloc « {name} » ?',
        'confirm.deleteWorkflow': 'Supprimer « {name} » ({tier}) ?',
        'confirm.deleteCommand': 'Supprimer la commande « {name} » ({tier}) ?',
      },
    }

    /**
     * DSH locale namespace carrying every OpenFox string. Registering the
     * dictionaries lets a language pack override them; the lookup below keeps
     * working without the locale service (tests, non-web compositions).
     */
    const NS = 'openfox'

    /** Locale service, set by `apply()` once the host provides it. */
    let localeFace
    /** Explicit `en`/`fr` override from the plugin config; '' follows DSH. */
    let languageOverride = ''
    const languageListeners = new Set()

    function normalizeLanguage(value) {
      const code = String(value ?? '').trim().toLowerCase().slice(0, 2)
      return code === 'fr' ? 'fr' : code === 'en' ? 'en' : ''
    }

    /** The browser's own preference, used only when no locale service exists. */
    function browserLanguage() {
      if (typeof navigator !== 'undefined') {
        const preferred = normalizeLanguage(navigator.language ?? (navigator.languages ?? [])[0])
        if (preferred !== '') return preferred
      }
      return 'en'
    }

    /**
     * Active language: an explicit plugin override wins, otherwise OpenFox
     * follows the DSH UI language (Settings → General → Language), exactly like
     * the rest of the shell. Only English and French ship dictionaries.
     */
    function activeLanguage() {
      if (languageOverride !== '') return languageOverride
      const dsh = normalizeLanguage(localeFace?.getSnapshot?.().active)
      return dsh === '' ? browserLanguage() : dsh
    }

    function notifyLanguage() {
      for (const listener of [...languageListeners]) listener(activeLanguage())
    }

    /** Pin the plugin's own copy; '' or 'auto' follows the DSH UI language. */
    function setLanguage(value) {
      const next = normalizeLanguage(value)
      if (next === languageOverride) return
      languageOverride = next
      notifyLanguage()
    }

    /** `t('key')` with `{name}` interpolation; unknown keys fall back to English. */
    function t(key, vars) {
      const table = STRINGS[activeLanguage()] ?? STRINGS.en
      const template = table[key] ?? STRINGS.en[key] ?? key
      if (vars === undefined) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])))
    }

    /** Subscribe a component to the active language, so a change repaints it. */
    function useLanguage() {
      const [, repaint] = React.useState(0)
      React.useEffect(() => {
        const listener = () => repaint((value) => value + 1)
        languageListeners.add(listener)
        const unsubscribe = localeFace?.subscribe?.(listener)
        return () => {
          languageListeners.delete(listener)
          if (typeof unsubscribe === 'function') unsubscribe()
        }
      }, [])
      return activeLanguage()
    }

    /**
     * Read the plugin config once per page: `en`/`fr` pin OpenFox's own copy,
     * `auto` keeps following the DSH UI language. The request only refines the
     * locale-resolved default; rendering never waits for it.
     */
    let languageLoaded = false
    function loadLanguage() {
      if (languageLoaded) return
      languageLoaded = true
      fetch(`${BASE}/config`, { headers: { accept: 'application/json' } })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => {
          setLanguage(normalizeLanguage(payload?.language))
        })
        .catch(() => {
          // Host unreachable: keep following the DSH UI language.
          setLanguage('')
        })
    }
    // Resolved per render so a language change repaints the section headers.
    const tierLabel = (tier) =>
      tier === 'bundled' ? t('tier.bundled') : tier === 'project' ? t('tier.project') : t('tier.custom')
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


    /**
     * Built-in OpenFox commands. Labels and prompts are dictionary keys, not
     * resolved strings: the list is built once at materialization time, while
     * the active language can still change afterwards.
     */
    const COMMANDS = [
      {
        id: 'list',
        labelKey: 'cmd.list.label',
        detail: '/openfox list',
        promptKey: 'cmd.list.prompt',
      },
      {
        id: 'status',
        labelKey: 'app.status',
        detail: '/openfox status',
        promptKey: 'cmd.status.prompt',
      },
      {
        id: 'start',
        labelKey: 'app.launch',
        detail: '/openfox start <id>',
        promptKey: 'cmd.start.prompt',
      },
    ]
    const commandLabel = (entry) => t(entry.labelKey)
    const commandPrompt = (entry) => t(entry.promptKey)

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
/* The trigger floats just above the composer's Send button: a vertical
   ellipsis in the card's right margin, where the row has no other control.
   Absolute positioning resolves against the composer card, which is the
   nearest positioned ancestor in both the hero and the bar composer. */
.ofx-trigger {
  position: absolute; right: 14px; bottom: 48px; z-index: 2;
  width: 22px; height: 26px; min-width: 0; padding: 0; border-radius: 7px;
  border: 1px solid transparent; background: transparent; cursor: pointer;
  color: var(--dsw-alias-label-secondary);
  display: inline-flex; align-items: center; justify-content: center;
}
.ofx-trigger:hover, .ofx-trigger[aria-expanded="true"] {
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary);
}
/* A host that does not position the composer card would send the floating
   button to the page corner: the effect below flags that case. */
.ofx-trigger[data-ofx-anchored="false"] {
  position: static; right: auto; bottom: auto; margin-left: 4px;
}
.ofx-trigger-dots { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.ofx-trigger-dot { display: block; width: 3px; height: 3px; border-radius: 50%; background: currentColor; }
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
.ofx-row-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; align-self: flex-start; margin-top: 6px; }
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
.ofx-field-label { display: inline-flex; align-items: center; gap: 4px; }
/* CSS-only fallback for the hover reveal: even if React's mouse events never
   fire (an injected bundle can end up outside the host's event tree), the
   explanation still opens on hover. It expands in flow, so nothing clips it. */
.ofx-field-label:hover .ofx-info { opacity: 1; color: var(--dsw-alias-label-primary); }
.ofx-field-label.is-open .ofx-info { opacity: 1; color: var(--dsw-alias-label-primary); }
.ofx-info {
  position: relative;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 11px; line-height: 1; cursor: help; opacity: .7;
  color: var(--dsw-alias-label-secondary);
}
.ofx-info:hover, .ofx-info:focus-visible { opacity: 1; color: var(--dsw-alias-label-primary); outline: none; }
/* The explanation, rendered inline under the control when the ⓘ is toggled.
   In flow rather than floating, so no scrolling panel can clip it and no
   stacking context can hide it behind the next field. */
.ofx-info-bubble {
  position: fixed; transform: translate(-50%, -100%);
  z-index: 2147483647; width: max-content; max-width: 300px;
  margin-top: -8px; padding: 7px 9px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font-size: 11px; line-height: 1.45; font-weight: 400; text-align: left;
  white-space: normal;
  box-shadow: 0 8px 24px rgba(0,0,0,.32);
}
.ofx-field input, .ofx-field select {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 8px; font: inherit; font-size: 12px;
}
.ofx-field textarea {
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 8px; font: inherit; font-size: 12px;
  resize: vertical; min-height: 34px;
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
/* Top-align the header fields: the Description field is taller (two-row
   textarea plus its hint), and bottom alignment would float its label above
   the Name/Id/Max iter/Color rows. */
.ofx-wf-grid { display: flex; gap: 10px 10px; align-items: flex-start; flex-wrap: wrap; }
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
.ofx-zoom { display: flex; align-items: center; gap: 2px; }
.ofx-zoom-btn { min-width: 18px; padding: 2px 4px; font-size: 12px; line-height: 1; }
.ofx-zoom-btn:disabled { opacity: .4; cursor: default; background: transparent; }
.ofx-zoom-level {
  min-width: 34px; text-align: center; font-size: 10px; letter-spacing: .06em;
  color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums;
}
.ofx-zoom-frame { position: relative; margin: 0 auto; }
.ofx-edges { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
.ofx-edge-hit { pointer-events: stroke; cursor: pointer; }
.ofx-edge-label {
  position: absolute; transform: translate(-50%, -50%); box-sizing: border-box;
  display: flex; align-items: center; justify-content: center; gap: 0;
  font-size: 10px; line-height: 13px; padding: 1px 5px; border-radius: 6px;
  white-space: normal; text-align: center; overflow-wrap: anywhere;
  pointer-events: none;
  background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
}
.ofx-edge-label.is-selected { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
.ofx-node {
  position: absolute; box-sizing: border-box; display: flex; flex-direction: column;
  justify-content: center; gap: 2px; padding: 7px 11px; border-radius: 12px;
  min-height: 62px;
  border: 1.5px solid; cursor: grab; user-select: none;
}
.ofx-node.is-selected { box-shadow: 0 0 0 2px var(--dsw-alias-brand-primary); }
.ofx-node-name { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Per-step description: every line is shown in full. The block is not clamped:
   its measured height feeds back into the canvas layout, so the rows below and
   the outgoing edges stay clear of the text. */
.ofx-node-desc {
  margin-top: 2px; font-size: 10px; line-height: 14px; opacity: .85;
  white-space: normal; overflow-wrap: anywhere;
}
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
        throw new Error(t('err.unreadable', { status: response.status }))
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
      useLanguage()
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
          running ? String(run?.workflow?.name ?? run?.workflow?.id ?? t('wf.unnamed')) : String(launcher?.name ?? t('wf.unnamed')),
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
                title: t('app.leave'),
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
                  title: t('app.start'),
                  onClick: () => void act('start', '/start', { id: launcher.id }),
                },
                t('app.runNamed', { name: String(launcher.name ?? launcher.id) }),
              )
            : null,
      )
    }

    // ── workflow document helpers ────────────────────────────────────────────
    const SLUG = /^[a-z0-9][a-z0-9-]*$/
    const NODE_W = 214
    const NODE_H = 62
    // A described block grows by one line of description per wrapped line.
    const DESC_LINE_H = 14
    const DESC_GAP = 2
    // Glyphs a 10px description fits on one line of a 214px block (measured:
    // 4.65px per glyph over a 190px content width, minus the waste of wrapping
    // whole words). It only seeds the first paint: the mounted block then
    // reports the height its text really needs.
    const DESC_COLUMNS = 36
    const COL_GAP = 62
    const ROW_GAP = 74
    const PILL_W = 92
    const PILL_H = 34
    /** Flow zoom bounds and step: a view setting, never part of the definition. */
    const ZOOM_MIN = 0.5
    const ZOOM_MAX = 1.6
    const ZOOM_STEP = 0.1
    const STEP_TYPES = ['agent', 'sub_agent', 'shell', 'user', 'parallel']
    const TYPE_COLOR = {
      agent: '#3b82f6',
      sub_agent: '#22c55e',
      shell: '#a371f7',
      user: '#d5a021',
      parallel: '#ec5fa8',
      done: '#7d8590',
    }
    const TYPE_LABEL_KEYS = {
      agent: 'type.agent',
      sub_agent: 'type.sub_agent',
      shell: 'type.shell',
      user: 'type.user',
      parallel: 'type.parallel',
      done: 'type.done',
    }
    const CONDITION_TYPES = [
      ['always', 'cond.always'],
      ['step_result', 'cond.stepResult'],
      ['metadata_all_match', 'cond.allMatch'],
      ['metadata_all_in', 'cond.allIn'],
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
    const typeLabel = (type) => {
      const key = TYPE_LABEL_KEYS[type]
      return key === undefined ? String(type ?? '') : t(key)
    }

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
      if (when === null || typeof when !== 'object') return `${t('cond.always')}${gate}`
      switch (when.type) {
        case 'step_result':
          return `${t('cond.result')} = ${JSON.stringify(String(when.result ?? ''))}${gate}`
        case 'metadata_all_match':
          return `${String(when.key ?? '?')}.${String(when.field ?? '?')} = ${JSON.stringify(String(when.value ?? ''))}${gate}`
        case 'metadata_all_in': {
          const values = Array.isArray(when.values) ? when.values : []
          return `${String(when.key ?? '?')}.${String(when.field ?? '?')} ∈ {${values.join(', ')}}${gate}`
        }
        default:
          return `${t('cond.always')}${gate}`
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
     * Greedy word wrap used to estimate how many lines a description takes.
     * Word-by-word, so a long sentence is counted the way the browser breaks
     * it; a word wider than the block still consumes the lines it overflows.
     */
    function descriptionLines(text) {
      const words = String(text ?? '').split(/\s+/).filter((word) => word !== '')
      if (words.length === 0) return 0
      let lines = 1
      let used = 0
      for (const word of words) {
        const length = word.length
        if (used === 0) used = length
        else if (used + 1 + length <= DESC_COLUMNS) used += 1 + length
        else {
          lines += 1
          used = length
        }
        while (used > DESC_COLUMNS) {
          used -= DESC_COLUMNS
          lines += 1
        }
      }
      return lines
    }

    /**
     * Height of one block. The whole description is shown, so the block grows
     * with its wrapped line count instead of clamping the text.
     */
    function nodeHeight(step) {
      const lines = descriptionLines(step?.description)
      return lines === 0 ? NODE_H : NODE_H + DESC_GAP + lines * DESC_LINE_H
    }

    /**
     * Column layout: shortest distance from the entry step. A saved position
     * (workflow.layout.nodes) wins over the computed one, so dragging sticks.
     * `measured` carries the heights the mounted blocks reported, so a full
     * description never overlaps the row below it; the estimate only seeds the
     * first paint.
     */
    function layoutWorkflow(input, measured) {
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

      // Blocks with a description are taller, so rows advance by the tallest
      // block they contain instead of a fixed step. A height measured in the
      // DOM wins over the estimate: it is the height of the text in full.
      const heights = {}
      for (const step of steps) {
        const reported = Number(measured?.[String(step.id)])
        heights[String(step.id)] = Number.isFinite(reported) && reported > 0 ? Math.round(reported) : nodeHeight(step)
      }

      let cursorY = 96
      for (const level of levels) {
        const row = columns.get(level)
        const rowWidth = row.length * NODE_W + (row.length - 1) * COL_GAP
        const rowHeight = Math.max(...row.map((id) => heights[id] ?? NODE_H))
        row.forEach((id, index) => {
          const saved = stored[id]
          if (saved !== null && typeof saved === 'object' && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
            positions[id] = { x: Math.round(saved.x), y: Math.round(saved.y) }
            return
          }
          positions[id] = {
            x: Math.round(40 + (fullWidth - rowWidth) / 2 + index * (NODE_W + COL_GAP)),
            y: Math.round(cursorY),
          }
        })
        cursorY += rowHeight + rowGap
      }

      let maxX = 40
      let maxY = 96
      for (const [id, position] of Object.entries(positions)) {
        maxX = Math.max(maxX, position.x + NODE_W)
        maxY = Math.max(maxY, position.y + (heights[id] ?? NODE_H))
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
        heights,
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

    function edgeGeometry(from, box, self, fromHeight) {
      const sourceHeight = Number.isFinite(fromHeight) ? fromHeight : NODE_H
      const start = { x: from.x + NODE_W / 2, y: from.y + sourceHeight }
      const end = { x: box.x + box.w / 2, y: box.y }

      if (self) {
        const side = { x: from.x + NODE_W, y: from.y + sourceHeight / 2 }
        const control1 = { x: side.x + 62, y: side.y - 26 }
        const control2 = { x: side.x + 62, y: from.y + sourceHeight + 34 }
        return {
          d: `M ${side.x} ${side.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${start.x} ${start.y}`,
          at: cubicAt(side, control1, control2, start),
          label: { x: side.x + 46, y: from.y + sourceHeight + 2 },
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
      // Back edge: leave the source sideways, run in the gutter to the right of
      // the cards and come back into the target's top. The lane sits past the
      // widest block so the dashed curve never disappears behind a card.
      const lane = Math.max(from.x, box.x) + NODE_W + 78
      const control1 = { x: lane, y: start.y + 44 }
      const control2 = { x: lane, y: end.y - 44 }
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
      if (!SLUG.test(id)) throw new Error(t('err.slug'))
      document.metadata.id = id
      document.steps = Array.isArray(document.steps) ? document.steps : []
      if (document.steps.length === 0) throw new Error(t('err.emptySteps'))

      const ids = new Set()
      for (const step of document.steps) {
        const stepId = typeof step.id === 'string' ? step.id.trim() : ''
        if (stepId === '') throw new Error(t('err.emptyId'))
        if (ids.has(stepId)) throw new Error(t('err.duplicateId', { id: stepId }))
        step.id = stepId
        ids.add(stepId)
      }
      for (const step of document.steps) {
        step.name = String(step.name ?? step.id)
        step.transitions = Array.isArray(step.transitions) ? step.transitions : []
        for (const transition of step.transitions) {
          const target = String(transition?.goto ?? '')
          if (target !== '$done' && !ids.has(target)) {
            throw new Error(t('err.unknownTarget', { from: step.id, to: target }))
          }
        }
      }
      document.entryStep = String(document.entryStep ?? '')
      if (!ids.has(document.entryStep)) throw new Error(t('err.noEntry'))
      document.settings = document.settings !== null && typeof document.settings === 'object' ? document.settings : {}
      if (!(Number(document.settings.maxIterations) > 0)) document.settings.maxIterations = 40
      if (document.startCondition === null || typeof document.startCondition !== 'object') {
        document.startCondition = { type: 'always' }
      }
      const nodes = document.layout?.nodes !== null && typeof document.layout?.nodes === 'object' ? document.layout.nodes : {}
      for (const key of Object.keys(nodes)) if (!ids.has(key)) delete nodes[key]
      document.layout = { nodes }
      // Per-step description: kept only when non-empty, so a block the author
      // never annotated does not gain a blank "" key in the saved file.
      for (const step of document.steps) {
        const text = String(step.description ?? '').trim()
        if (text === '') delete step.description
        else step.description = text
      }
      return document
    }

    function newStep(id) {
      return {
        id,
        name: t('wf.newStepName'),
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
    // ── tooltip ──────────────────────────────────────────────────────────────
    /**
     * A single floating bubble serves every ⓘ in the editor.
     *
     * It is rendered once by `TipLayer` at the plugin root, which portals it to
     * <body>. It must NOT live next to the field: the editor sits inside
     * `.ofx-modal-host`, whose `transform` makes that element the containing
     * block for fixed descendants, so a nested bubble is trapped by the transform
     * and clipped by the scrolling panels around it.
     */
    const tipStore = { current: null, listeners: new Set() }

    function publishTip(next) {
      tipStore.current = next
      for (const listener of [...tipStore.listeners]) listener(next)
    }

    function useTip() {
      const [tip, setLocal] = React.useState(tipStore.current)
      React.useEffect(() => {
        const listener = (next) => setLocal(next)
        tipStore.listeners.add(listener)
        setLocal(tipStore.current)
        return () => {
          tipStore.listeners.delete(listener)
        }
      }, [])
      return tip
    }

    /** The bubble itself: a body-level sibling, so nothing can clip or cover it. */
    function TipLayer() {
      useLanguage()
      const tip = useTip()
      React.useEffect(
        () => () => {
          // A tooltip left open while its field unmounts would stay on screen.
          publishTip(null)
        },
        [],
      )
      if (tip === null) return null
      return h(
        'span',
        {
          className: 'ofx-info-bubble',
          role: 'tooltip',
          style: { left: `${tip.left}px`, top: `${tip.top}px` },
        },
        tip.text,
      )
    }

    /**
     * `info` is the "what does this property do" sentence, floated above the ⓘ
     * while it is hovered (or focused from the keyboard).
     */
    function InfoTip({ text, open }) {
      if (text === undefined || text === '') return null
      const show = (event) => {
        const box = event.currentTarget.getBoundingClientRect()
        publishTip({ text, left: box.left + box.width / 2, top: box.top })
      }
      const hide = () => publishTip(null)
      return h(
        'span',
        {
          className: `ofx-info${open ? ' is-open' : ''}`,
          role: 'img',
          'aria-label': text,
          tabIndex: 0,
          onMouseOver: show,
          onMouseOut: hide,
          onFocus: show,
          onBlur: hide,
        },
        'ⓘ',
      )
    }

    /**
     * `info` is the "what does this property do" sentence: the ⓘ glyph in this
     * label row is what carries it, and hovering that glyph floats the sentence
     * in a bubble (see `InfoTip`).
     */
    function Field({ label, className, hint, info, children }) {
      return h(FieldWithTip, { label, className, hint, info, children, open: undefined })
    }

    /** Same field, but able to render the explanation open — used by the tests. */
    function FieldWithTip({ label, className, hint, info, children, open: forcedOpen }) {
      const hasInfo = info !== undefined && info !== ''
      // The reveal itself is pure CSS (hovering the label row, or focusing the ⓘ);
      // `forcedOpen` only exists so the tests can render the text without a mouse.
      const open = forcedOpen === true
      return h(
        'label',
        { className: `ofx-field${className === undefined ? '' : ` ${className}`}` },
        h(
          'span',
          { className: `ofx-field-label${open ? ' is-open' : ''}` },
          h('span', null, label),
          hasInfo ? h(InfoTip, { text: info, open }) : null,
        ),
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
          {
            label: t('wf.field.condition'),
            info: t('info.condition'),
          },
          h(
            'select',
            {
              value: when.type ?? 'always',
              onChange: (event) => onChange((target) => { target.when = conditionDefaults(event.target.value, target.when) }),
            },
            CONDITION_TYPES.map(([value, labelKey]) => h('option', { key: value, value }, t(labelKey))),
          ),
        ),
        when.type === 'step_result'
          ? h(
              Field,
              {
                label: t('wf.field.expectedResult'),
                info: t('info.expectedResult'),
              },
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
              {
                label: t('wf.field.metaKey'),
                info: t('info.metaKey'),
              },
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
              { label: t('wf.field.metaField'), info: t('info.metaField') },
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
              {
                label: t('wf.field.expectedValue'),
                info: t('info.expectedValue'),
              },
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
              {
                label: t('wf.field.acceptedValues'),
                info: t('info.acceptedValues'),
              },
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
          {
            label: t('wf.field.goto'),
            info: t('info.goto'),
          },
          h(
            'select',
            {
              value: transition.goto ?? '$done',
              onChange: (event) => onChange((target) => { target.goto = event.target.value }),
            },
            ids.map((id) => h('option', { key: id, value: id }, id === '$done' ? t('wf.doneTarget') : id)),
          ),
        ),
        h(
          Field,
          {
            label: t('wf.field.requiredGroup'),
            info: t('info.requiredGroup'),
          },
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
          h('button', { type: 'button', className: 'ofx-mini is-danger', title: t('wf.delete'), onClick: onRemove }, '×'),
        ),
        open
          ? h('div', { className: 'ofx-trans-body' }, h(TransitionFields, { transition, ids, onChange }))
          : null,
      )
    }

    // ── flow canvas ─────────────────────────────────────────────────────────
    function FlowCanvas({ def, selection, onSelect, onMove, onConnect, zoom }) {
      useLanguage()
      // Blocks report the height their full description needs; the layout uses
      // it so the rows below and the outgoing edges clear the text.
      const [measured, setMeasured] = React.useState({})
      const layout = React.useMemo(() => layoutWorkflow(def, measured), [def, measured])
      const scale = typeof zoom === 'number' && zoom > 0 ? zoom : 1
      const canvasRef = React.useRef(null)
      const stageRef = React.useRef(null)
      const linkRef = React.useRef(null)
      const [drag, setDrag] = React.useState(null)
      const [link, setLink] = React.useState(null)

      // One observer for the whole canvas; the block refs stay stable per step
      // so React does not re-observe them on every render.
      const observerRef = React.useRef(null)
      const nodeRefs = React.useRef(new Map())
      const nodeRefCallbacks = React.useRef(new Map())

      const readNodeHeights = React.useCallback((entries) => {
        setMeasured((previous) => {
          let next = null
          for (const entry of entries) {
            const id = entry.target.dataset.ofxStep
            if (id === undefined) continue
            const box = entry.borderBoxSize?.[0] ?? entry.borderBoxSize
            const height = Math.round(Number(box?.blockSize ?? entry.target.offsetHeight))
            if (!Number.isFinite(height) || height <= 0 || previous[id] === height) continue
            next = { ...(next ?? previous), [id]: height }
          }
          return next ?? previous
        })
      }, [])

      const observeNode = React.useCallback((id, element) => {
        const previous = nodeRefs.current.get(id)
        if (previous !== undefined && previous !== element) observerRef.current?.unobserve(previous)
        if (element === null) {
          nodeRefs.current.delete(id)
          return
        }
        nodeRefs.current.set(id, element)
        if (typeof ResizeObserver !== 'function') return
        if (observerRef.current === null) observerRef.current = new ResizeObserver(readNodeHeights)
        observerRef.current.observe(element)
      }, [readNodeHeights])

      const nodeRef = React.useCallback((id) => {
        const cached = nodeRefCallbacks.current.get(id)
        if (cached !== undefined) return cached
        const callback = (element) => observeNode(id, element)
        nodeRefCallbacks.current.set(id, callback)
        return callback
      }, [observeNode])

      React.useEffect(
        () => () => {
          observerRef.current?.disconnect()
          observerRef.current = null
          nodeRefs.current.clear()
        },
        [],
      )

      // Pointer to stage coordinates. The stage is measured directly instead of
      // the scrolling canvas: its own box already carries the scroll offset, the
      // centring margin and the zoom scaling, so one division undoes the zoom.
      const toStage = React.useCallback((clientX, clientY) => {
        const node = stageRef.current ?? canvasRef.current
        if (node === null) return { x: 0, y: 0 }
        const rect = node.getBoundingClientRect()
        return { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale }
      }, [scale])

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
              point.y <= position.y + (layout.heights?.[id] ?? NODE_H)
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
          else if (layout.positions[target] !== undefined) box = { ...layout.positions[target], w: NODE_W, h: layout.heights?.[target] ?? NODE_H }
          if (box === null) return
          const self = target === String(step.id)
          const geometry = edgeGeometry(from, box, self, layout.heights?.[String(step.id)])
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

      // Condition labels carry the whole condition (no ellipsis) and must stay
      // readable on a dense graph: every candidate spot is checked against the
      // blocks, the pills, the labels already placed, the unrelated edges and
      // the canvas bounds.
      const overlaps = (left, right) =>
        left.x < right.x + right.w && right.x < left.x + left.w && left.y < right.y + right.h && right.y < left.y + left.h
      const obstructed = [
        ...Object.entries(layout.positions).map(([id, position]) => ({
          x: position.x - 4,
          y: position.y - 4,
          w: NODE_W + 8,
          h: (layout.heights?.[id] ?? NODE_H) + 8,
        })),
        { x: layout.start.x, y: layout.start.y, w: PILL_W, h: PILL_H },
        { x: layout.done.x, y: layout.done.y, w: PILL_W, h: PILL_H },
      ]
      // Sampled points of every curve: a label may sit on its own edge, never on
      // another one.
      const strokes = edges.map((edge) => {
        const points = []
        for (let step = 0; step <= 25; step += 1) points.push(edge.geometry.at(step / 25))
        return points
      })
      // Glyph budget per character: the wider figure sizes the pill so no text
      // is ever clipped, the narrower one decides whether it needs a second
      // line (so an uppercase-heavy label does not get an empty second line).
      const LABEL_CHAR_W = 5.6
      const LABEL_WRAP_CHAR_W = 4.9
      const LABEL_PAD = 14
      const LABEL_MAX_W = 260
      const LABEL_LINE_H = 13
      const LABEL_H = 18
      // Slack the canvas may grow by so a wide condition still finds a free
      // spot beside its edge instead of landing on a block.
      const LABEL_MARGIN_X = 260
      const LABEL_MARGIN_Y = 80
      // A label is one line until the text no longer fits, then it wraps.
      const labelSize = (text) => {
        const width = Math.min(LABEL_MAX_W, Math.round(text.length * LABEL_CHAR_W) + LABEL_PAD)
        const needed = text.length * LABEL_WRAP_CHAR_W + LABEL_PAD
        const lines = needed <= width ? 1 : Math.ceil(needed / width)
        return { width, height: LABEL_H + (lines - 1) * LABEL_LINE_H }
      }
      const placed = []
      const labelBox = (point, size) => ({
        x: point.x - size.width / 2,
        y: point.y - size.height / 2,
        w: size.width,
        h: size.height,
      })
      const fits = (box, ownStroke) => {
        if (box.x < 2 || box.y < 2) return false
        if (box.x + box.w > layout.size.width + LABEL_MARGIN_X - 2) return false
        if (box.y + box.h > layout.size.height + LABEL_MARGIN_Y - 2) return false
        if (obstructed.some((obstacle) => overlaps(box, obstacle))) return false
        if (placed.some((obstacle) => overlaps(box, obstacle))) return false
        return !strokes.some(
          (points, index) =>
            index !== ownStroke &&
            points.some(
              (point) =>
                point.x >= box.x - 1 && point.x <= box.x + box.w + 1 && point.y >= box.y - 1 && point.y <= box.y + box.h + 1,
            ),
        )
      }

      for (const [edgeIndex, edge] of edges.entries()) {
        // An unconditional transition says nothing worth a label: the arrow
        // alone carries the meaning. A sub-group gate is information, so it
        // keeps its label even when the condition is "always".
        const when = edge.transition?.when
        const unconditional = when === null || typeof when !== 'object' || when.type === 'always'
        const gated = typeof edge.transition?.subGroup === 'string' && edge.transition.subGroup !== ''
        if (unconditional && !gated) continue
        const text = conditionLabel(when, edge.transition)
        const size = labelSize(text)
        const candidates = []
        if (edge.self) {
          const anchor = edge.geometry.label
          const side = size.width / 2 + 10
          for (const [dx, dy] of [
            [0, 0],
            [side, 0],
            [-side, 0],
            [side, 20],
            [-side, 20],
            [0, 24],
            [side, -20],
            [-side, -20],
          ]) {
            candidates.push({ x: anchor.x + dx, y: anchor.y + dy })
          }
        } else {
          // Walk the curve, staying near the preferred point, then step aside
          // from the stroke when another label already owns that spot.
          for (const t of [edge.labelT, 0.5, 0.62, 0.38, 0.74, 0.26, 0.86, 0.14, 0.92, 0.08, 0.96]) {
            const point = edge.geometry.at(t)
            const before = edge.geometry.at(Math.max(0, t - 0.03))
            const after = edge.geometry.at(Math.min(1, t + 0.03))
            const dx = after.x - before.x
            const dy = after.y - before.y
            const length = Math.hypot(dx, dy) || 1
            const push = size.height / 2 + 6
            candidates.push(point)
            candidates.push({ x: point.x - (dy / length) * push, y: point.y + (dx / length) * push })
            candidates.push({ x: point.x + (dy / length) * push, y: point.y - (dx / length) * push })
          }
        }
        let anchor = candidates.find((candidate) => fits(labelBox(candidate, size), edgeIndex)) ?? null
        if (anchor === null) {
          // Dense corner: widen the search ring by ring around the preferred
          // point instead of dropping the label on top of a block.
          const base = edge.self ? edge.geometry.label : edge.geometry.at(edge.labelT)
          const stepX = size.width / 2 + 12
          const stepY = size.height + 10
          for (let ring = 1; ring <= 8 && anchor === null; ring += 1) {
            for (const [dx, dy] of [
              [0, ring * stepY],
              [0, -ring * stepY],
              [ring * stepX, 0],
              [-ring * stepX, 0],
              [ring * stepX, ring * stepY],
              [-ring * stepX, ring * stepY],
              [ring * stepX, -ring * stepY],
              [-ring * stepX, -ring * stepY],
            ]) {
              const candidate = { x: base.x + dx, y: base.y + dy }
              if (fits(labelBox(candidate, size), edgeIndex)) {
                anchor = candidate
                break
              }
            }
          }
        }
        if (anchor === null) anchor = edge.self ? edge.geometry.label : edge.geometry.at(edge.labelT)
        placed.push(labelBox(anchor, size))
        edge.label = { x: anchor.x, y: anchor.y, text, width: size.width, height: size.height }
      }

      // A label placed in the margin is still part of the drawing: size the
      // stage for it so the canvas can scroll to it.
      const canvasSize = { width: layout.size.width, height: layout.size.height }
      for (const edge of edges) {
        if (edge.label === undefined) continue
        canvasSize.width = Math.max(canvasSize.width, Math.ceil(edge.label.x + edge.label.width / 2) + 12)
        canvasSize.height = Math.max(canvasSize.height, Math.ceil(edge.label.y + edge.label.height / 2) + 12)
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
          {
            className: 'ofx-zoom-frame',
            style: {
              width: `${Math.round(canvasSize.width * scale)}px`,
              height: `${Math.round(canvasSize.height * scale)}px`,
            },
          },
          h(
          'div',
          {
            ref: stageRef,
            className: 'ofx-stage',
            style: {
              width: `${canvasSize.width}px`,
              height: `${canvasSize.height}px`,
              margin: '0',
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
            },
          },
          h(
            'svg',
            { className: 'ofx-edges', width: canvasSize.width, height: canvasSize.height },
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
                    d: `M ${from.x + NODE_W / 2} ${from.y + (layout.heights?.[link.from] ?? NODE_H)} L ${link.point.x} ${link.point.y}`,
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
            t('wf.start'),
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
                ref: nodeRef(String(step.id)),
                'data-ofx-step': String(step.id),
                className: `ofx-node${selected ? ' is-selected' : ''}`,
                style: {
                  left: `${position.x}px`,
                  top: `${position.y}px`,
                  width: `${NODE_W}px`,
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
              // A step description is optional. It is rendered in full: the
              // block grows and its measured height feeds the layout, so no
              // line is clipped and the next row stays clear.
              String(step.description ?? '').trim() === ''
                ? null
                : h('div', { className: 'ofx-node-desc' }, step.description),
              h(
                'div',
                { className: 'ofx-node-meta', style: { color } },
                h('span', null, typeLabel(step.type)),
                typeof step.subGroup === 'string' && step.subGroup !== ''
                  ? h('span', { className: 'ofx-node-sub' }, `· ${step.subGroup}`)
                  : null,
                def.entryStep === step.id ? h('span', { className: 'ofx-node-entry' }, t('wf.entry')) : null,
              ),
              h('span', { className: 'ofx-port is-in', style: { background: color } }),
              h('span', {
                className: 'ofx-port is-out',
                title: t('wf.dragPort'),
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
            t('wf.done'),
          ),
          edges
            .filter((edge) => edge.label !== undefined)
            .map((edge) =>
              h(
                'div',
                {
                  key: `label:${edge.key}`,
                  className: `ofx-edge-label${edge.selected ? ' is-selected' : ''}`,
                  title: edge.label.text,
                  style: {
                    left: `${Math.round(edge.label.x)}px`,
                    top: `${Math.round(edge.label.y)}px`,
                    width: `${edge.label.width}px`,
                    height: `${edge.label.height}px`,
                  },
                },
                edge.label.text,
              ),
            ),
          ),
        ),
      )
    }

    // ── properties panel ────────────────────────────────────────────────────
    function StepProperties({ def, step, ids, setStep, setEntry, renameStep, removeStep, addTransition, removeTransition, setTransition }) {
      useLanguage()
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
                t('wf.entry'),
              )
            : h('button', { type: 'button', className: 'ofx-mini', onClick: () => setEntry(step.id) }, t('wf.setEntry')),
          h('span', { className: 'ofx-spacer' }),
          h('button', { type: 'button', className: 'ofx-mini is-danger', onClick: () => removeStep(step.id) }, t('wf.delete')),
        ),
        h(
          Field,
          { label: t('wf.field.name'), info: t('info.stepName') },
          h('input', { value: step.name ?? '', onChange: (event) => setStep((target) => { target.name = event.target.value }) }),
        ),
        h(
          Field,
          {
            label: t('wf.field.description'),
            info: t('info.stepDescription'),
          },
          h('textarea', {
            rows: 2,
            value: step.description ?? '',
            placeholder: t('wf.placeholder.stepDescription'),
            onChange: (event) => setStep((target) => { target.description = event.target.value }),
          }),
        ),
        h(
          Field,
          { label: t('wf.field.id'), info: t('info.stepId') },
          h(IdField, { value: step.id, onCommit: (next) => renameStep(step.id, next) }),
        ),
        h(
          Field,
          {
            label: t('wf.field.type'),
            info: t('info.stepType'),
          },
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
              { label: t('wf.field.agent'), info: t('info.agent') },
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
              { label: t('wf.field.subAgentType'), info: t('info.subAgentType') },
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
              { label: t('wf.field.command'), info: t('info.command') },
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
              { label: t('wf.field.timeout'), info: t('info.timeout') },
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
              {
                label: t('wf.field.children'),
                info: t('info.children'),
                hint: t('wf.paramsHint'),
              },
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
              { label: t('wf.field.prompt'), info: t('info.prompt') },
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
              {
                label: t('wf.field.nudge'),
                info: t('info.nudge'),
                hint: t('wf.nudgeHint'),
              },
              h('textarea', {
                className: 'ofx-textarea is-small',
                spellCheck: false,
                value: step.nudgePrompt ?? '',
                onChange: (event) => setStep((target) => { target.nudgePrompt = event.target.value }),
              }),
            )
          : null,
        step.type === 'user'
          ? h('div', { className: 'ofx-hint-line' }, t('wf.userPauses'))
          : null,
        h(
          Field,
          {
            label: t('wf.field.phase'),
            info: t('info.phase'),
          },
          h('input', {
            value: step.phase ?? '',
            placeholder: 'build',
            onChange: (event) => setStep((target) => { target.phase = event.target.value }),
          }),
        ),
        h(
          Field,
          {
            label: t('wf.field.subGroup'),
            info: t('info.subGroup'),
          },
          h('input', {
            value: step.subGroup ?? '',
            placeholder: 'build',
            onChange: (event) => setStep((target) => { target.subGroup = event.target.value }),
          }),
        ),
        h(
          'div',
          { className: 'ofx-props-section' },
          h('span', null, `${t('wf.transitions')} (${(step.transitions ?? []).length})`),
          h('button', { type: 'button', className: 'ofx-mini', onClick: () => addTransition(step.id) }, t('wf.addTransition')),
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
      useLanguage()
      const step = (def.steps ?? []).find((item) => item.id === selection.id)
      const transition = step?.transitions?.[selection.index]
      if (transition === undefined) {
        return h('div', { className: 'ofx-props-empty' }, t('wf.transitionGone'))
      }
      return h(
        'div',
        { className: 'ofx-props-body' },
        h(
          'div',
          { className: 'ofx-props-title' },
          h('span', { className: 'ofx-tag', style: { color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-base)' } }, t('wf.transition')),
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
          t('wf.deleteTransition'),
        ),
      )
    }

    function PropertiesPanel({ def, selection, actions }) {
      useLanguage()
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
              t('wf.emptyPanel'),
              h('br'),
              t('wf.dragHint'),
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
              : h('div', { className: 'ofx-props-empty' }, t('wf.stepNotFound'))

      return h(
        'div',
        { className: 'ofx-props' },
        h(
          'div',
          { className: 'ofx-props-head' },
          h('span', null, t('wf.properties')),
          selection !== null && selection.kind === 'step' && step !== undefined
            ? h('span', { className: 'ofx-props-hint' }, `${step.id} · ${typeLabel(step.type)}`)
            : null,
        ),
        body,
      )
    }

    // ── workflow editor ─────────────────────────────────────────────────────
    function WorkflowEditor({ sessionId, initial, onDone, onCancel }) {
      useLanguage()
      const [def, setDef] = React.useState(() => normalizeDefinition(initial.definition))
      const [scope, setScope] = React.useState(initial.scope ?? 'global')
      const [selection, setSelection] = React.useState(null)
      const [mode, setMode] = React.useState('visual')
      // Flow zoom: a pure view setting, never saved with the definition.
      const [zoom, setZoom] = React.useState(1)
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
        if (!window.confirm(t('confirm.deleteStep', { name: step?.name ?? id }))) return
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
          setNotice(t('wf.savedTo', { scope: scope === 'project' ? t('tier.project') : t('tier.global') }))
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
          setError(t('err.invalidJson', { message: parseError instanceof Error ? parseError.message : String(parseError) }))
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
              {
                label: t('wf.field.name'),
                info: t('info.name'),
              },
              h('input', {
                value: metadata.name ?? '',
                onChange: (event) => mutate((next) => { next.metadata.name = event.target.value }),
              }),
            ),
            h(
              Field,
              {
                label: t('wf.field.id'),
                className: 'is-size',
                info: t('info.id'),
              },
              h('input', {
                value: metadata.id ?? '',
                spellCheck: false,
                onChange: (event) => mutate((next) => { next.metadata.id = event.target.value.trim() }),
              }),
            ),
            h(
              Field,
              {
                label: t('wf.field.description'),
                className: 'is-grow',
                info: t('info.description'),
                hint: t('info.descriptionHint'),
              },
              h('textarea', {
                rows: 2,
                value: metadata.description ?? '',
                placeholder: t('wf.placeholder.description'),
                onChange: (event) => mutate((next) => { next.metadata.description = event.target.value }),
              }),
            ),
            h(
              Field,
              {
                label: t('wf.field.maxIter'),
                className: 'is-size',
                info: t('info.maxIter'),
              },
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
              {
                label: t('wf.field.color'),
                className: 'is-color',
                info: t('info.color'),
              },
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
              `${paramsOpen ? '▾' : '▸'} ${t('wf.parameters')} (${parameters.length})`,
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
                        title: t('info.paramId'),
                        onChange: (event) => mutate((next) => { next.metadata.parameters[index].id = event.target.value.trim() }),
                      }),
                      h('input', {
                        value: parameter.label ?? '',
                        placeholder: t('wf.placeholder.label'),
                        title: t('info.paramLabel'),
                        onChange: (event) => mutate((next) => { next.metadata.parameters[index].label = event.target.value }),
                      }),
                      h('input', {
                        value: parameter.description ?? '',
                        placeholder: 'description',
                        title: t('info.paramDescription'),
                        onChange: (event) => mutate((next) => { next.metadata.parameters[index].description = event.target.value }),
                      }),
                      h(
                        'label',
                        { className: 'ofx-param-required', title: t('info.paramRequired') },
                        h('input', {
                          type: 'checkbox',
                          checked: parameter.required === true,
                          onChange: (event) => mutate((next) => { next.metadata.parameters[index].required = event.target.checked }),
                        }),
                        t('wf.required'),
                      ),
                      h('button', { type: 'button', className: 'ofx-mini is-danger', title: t('wf.delete'), onClick: () => removeParameter(index) }, '×'),
                    ),
                  ),
                  h('button', { type: 'button', className: 'ofx-mini', onClick: addParameter }, t('wf.addParameter')),
                )
              : null,
          ),
          h(
            'div',
            { className: 'ofx-wf-saverow' },
            h('span', null, t('wf.saveTo')),
            h(
              'select',
              { value: scope, onChange: (event) => setScope(event.target.value) },
              h('option', { value: 'global' }, t('wf.scopeGlobal')),
              initial.canProject ? h('option', { value: 'project' }, t('wf.scopeProject')) : null,
            ),
            h('span', { className: 'ofx-spacer' }),
            h('button', { type: 'button', className: 'ofx-mini', onClick: toggleJson }, mode === 'json' ? t('wf.blockView') : t('wf.jsonView')),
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
                h('button', { type: 'button', className: 'ofx-secondary', onClick: toggleJson }, t('wf.blockView')),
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
                  h('span', null, t('wf.flow')),
                  h(
                    'div',
                    { className: 'ofx-zoom' },
                    h('button', {
                      type: 'button',
                      className: 'ofx-mini ofx-zoom-btn',
                      title: t('wf.zoomOut'),
                      disabled: zoom <= ZOOM_MIN,
                      onClick: () => setZoom((value) => Math.max(ZOOM_MIN, Math.round((value - ZOOM_STEP) * 100) / 100)),
                    }, '\u2212'),
                    h('span', { className: 'ofx-zoom-level', title: t('wf.zoom') }, Math.round(zoom * 100) + '%'),
                    h('button', {
                      type: 'button',
                      className: 'ofx-mini ofx-zoom-btn',
                      title: t('wf.zoomIn'),
                      disabled: zoom >= ZOOM_MAX,
                      onClick: () => setZoom((value) => Math.min(ZOOM_MAX, Math.round((value + ZOOM_STEP) * 100) / 100)),
                    }, '+'),
                    h('button', { type: 'button', className: 'ofx-mini', onClick: addStep }, t('wf.addStep')),
                  ),
                ),
                h(FlowCanvas, {
                  def,
                  selection,
                  onSelect: setSelection,
                  onMove: moveNode,
                  onConnect: connect,
                  zoom,
                }),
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
            h('button', { type: 'button', className: 'ofx-secondary', onClick: onCancel }, t('wf.close')),
            h('button', { type: 'button', className: 'ofx-secondary', disabled: busy, onClick: () => void save(false) }, busy ? t('wf.saving') : t('wf.saveKeep')),
            h('button', { type: 'button', className: 'ofx-primary', disabled: busy, onClick: () => void save(true) }, t('wf.saveClose')),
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
      useLanguage()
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
          Field,
          {
            label: t('cmd.field.id'),
            info: t('info.cmdId'),
          },
          h('input', { value: id, spellCheck: false, onChange: (event) => setId(event.target.value.trim()) }),
        ),
        h(
          Field,
          { label: t('cmd.field.name'), info: t('info.cmdName') },
          h('input', { value: name, onChange: (event) => setName(event.target.value) }),
        ),
        h(
          Field,
          {
            label: t('wf.field.description'),
            info: t('info.cmdDescription'),
          },
          h('input', { value: description, onChange: (event) => setDescription(event.target.value) }),
        ),
        h(
          Field,
          {
            label: t('cmd.field.scope'),
            info: t('info.cmdScope'),
          },
          h(
            'select',
            { value: scope, onChange: (event) => setScope(event.target.value) },
            h('option', { value: 'project' }, t('cmd.scopeProject')),
            h('option', { value: 'global' }, t('cmd.scopeGlobal')),
          ),
        ),
        h(
          Field,
          {
            label: t('cmd.field.prompt'),
            info: t('info.cmdPrompt'),
          },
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
          h('button', { type: 'button', className: 'ofx-secondary', onClick: onCancel }, t('wf.cancel')),
          h('button', { type: 'button', className: 'ofx-primary', disabled: busy, onClick: save }, busy ? t('wf.saving') : t('wf.save')),
        ),
      )
    }

    function ManageModal({ sessionId, initialEditId, canProject, mode, onClose }) {
      useLanguage()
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
        // The template is authored copy, not user content: localize it here so
        // a new workflow opens in the language the editor is already showing.
        draft.metadata.name = t('wf.template.name')
        draft.metadata.description = t('wf.template.description')
        for (const step of draft.steps) {
          if (step.id === 'build') {
            step.name = t('wf.template.stepName')
            step.prompt = t('wf.template.prompt')
          }
        }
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
          draft.metadata = { ...(draft.metadata ?? {}), id: newId, name: t('wf.copySuffix', { name: workflow.name ?? workflow.id }) }
          setView({
            kind: 'editor',
            initial: { id: newId, scope: canProject ? 'project' : 'global', definition: draft, canProject },
          })
        } catch (cloneError) {
          setError(cloneError instanceof Error ? cloneError.message : String(cloneError))
        }
      }

      const remove = async (workflow) => {
        if (!window.confirm(t('confirm.deleteWorkflow', { name: workflow.name ?? workflow.id, tier: workflow.tier }))) return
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
          initial: {
            ...COMMAND_TEMPLATE,
            name: t('cmd.template.name'),
            description: t('cmd.template.description'),
            scope: scopeFor(scope),
          },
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
              name: t('wf.copySuffix', { name: command.name ?? command.id }),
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
            name: t('wf.copySuffix', { name: command.name ?? command.id }),
            description: source === undefined ? '' : source.detail,
            prompt: source === undefined ? '' : commandPrompt(source),
            scope: canProject ? 'project' : 'global',
          },
        })
      }

      const removeCommand = async (command) => {
        if (!window.confirm(t('confirm.deleteCommand', { name: command.name ?? command.id, tier: command.tier }))) return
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
              title: builtIn ? t('wf.editCreatesCopy') : t('wf.edit'),
              onClick: () => (builtIn ? openCommandCloneBuiltIn(command) : void openCommandEdit(command)),
            },
            ICON_EDIT,
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'ofx-icon',
              title: builtIn ? t('wf.clone') : t('wf.clone'),
              onClick: () => (builtIn ? openCommandCloneBuiltIn(command) : void openCommandClone(command)),
            },
            ICON_COPY,
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'ofx-icon is-danger',
              title: builtIn ? t('wf.deleteBuiltin') : t('wf.delete'),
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
          h('button', { type: 'button', className: 'ofx-foot-action', onClick: () => openCommandNew(scope) }, t('wf.add')),
        )

      const storedCommands = commands ?? []
      const globalCommands = storedCommands.filter((command) => command.tier !== 'project')
      const projectCommands = storedCommands.filter((command) => command.tier === 'project')
      const builtInCommands = COMMANDS.map((entry) => ({ id: entry.id, name: commandLabel(entry), description: entry.detail }))

      const commandsBody = h(
        'div',
        { className: 'ofx-modal-body' },
        commandError === '' ? null : h('div', { className: 'ofx-error' }, commandError),
        h('div', { className: 'ofx-section' }, t('tier.bundled')),
        commandCards(builtInCommands, 'bundled', 'builtin'),
        h('div', { className: 'ofx-section' }, t('tier.global')),
        commands === null
          ? h('div', { className: 'ofx-empty' }, t('app.loading'))
          : globalCommands.length === 0
            ? emptySection(t('cmd.noneGlobal'), 'global')
            : commandCards(globalCommands, 'global', 'full'),
        h('div', { className: 'ofx-section' }, t('tier.project')),
        projectCommands.length === 0
          ? emptySection(t('cmd.noneProject'), 'project')
          : commandCards(projectCommands, 'project', 'full'),
        h(
          'div',
          { className: 'ofx-empty' },
          t('cmd.hint'),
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
                ? h('div', { className: 'ofx-empty' }, t('app.loading'))
                : SECTIONS.map((tier) =>
                    grouped[tier].length === 0
                      ? h(
                          React.Fragment,
                          { key: tier },
                          h('div', { className: 'ofx-section' }, tierLabel(tier)),
                          h(
                            'div',
                            { className: 'ofx-empty' },
                            t('wf.none'),
                            tier === 'bundled'
                              ? null
                              : h(
                                  'button',
                                  { type: 'button', className: 'ofx-foot-action', onClick: () => openNew(tier) },
                                  t('wf.add'),
                                ),
                          ),
                        )
                      : h(
                          React.Fragment,
                          { key: tier },
                          h('div', { className: 'ofx-section' }, tierLabel(tier)),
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
                                // metadata.description: no div at all when empty,
                                // so a description-less card keeps its compact height.
                                String(workflow.description ?? '').trim() === ''
                                  ? null
                                  : h('div', { className: 'ofx-card-desc', title: workflow.description }, workflow.description),
                              ),
                              h(
                                'div',
                                { className: 'ofx-card-actions' },
                                h(
                                  'button',
                                  { type: 'button', className: 'ofx-icon', title: t('wf.edit'), onClick: () => void openEdit(workflow.id) },
                                  ICON_EDIT,
                                ),
                                h(
                                  'button',
                                  { type: 'button', className: 'ofx-icon', title: t('wf.clone'), onClick: () => void openClone(workflow) },
                                  ICON_COPY,
                                ),
                                h(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'ofx-icon is-danger',
                                    title: tier === 'bundled' ? t('wf.deleteBuiltin') : t('wf.delete'),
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
        { className: `ofx-modal${view.kind === 'editor' ? ' is-editor' : ''}`, role: 'dialog', 'aria-label': t('app.workflows') },
        h(
          'div',
          { className: 'ofx-modal-head' },
          h('span', { className: 'ofx-modal-title' }, isCommands ? t('app.commands') : t('app.workflows')),
          h('button', { type: 'button', className: 'ofx-close', title: t('wf.close'), onClick: onClose }, '✕'),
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
                  ? t('cmd.hint')
                  : t('wf.intro'),
              ),
              h(
                'button',
                { type: 'button', className: 'ofx-primary', onClick: () => (isCommands ? openCommandNew() : openNew()) },
                t('app.new'),
              ),
            ),
        body,
      )
    }

    function Menu({ sessionId, canProject, onClose, onManage }) {
      const language = useLanguage()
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
            if (alive) setError(t('app.listUnavailable'))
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
          const builtIn = COMMANDS.filter((entry) => matches(`${commandLabel(entry)} ${entry.detail}`)).map((entry) => ({
            key: `builtin:${entry.id}`,
            title: commandLabel(entry),
            sub: entry.detail,
            badge: '',
            color: '',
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
              badge: tierLabel(entry.tier) ?? entry.tier ?? '',
              color: '',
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
            badge: tierLabel(entry.tier) ?? entry.tier ?? '',
            // The workflow's own colour when it sets one, otherwise its tier's.
            color: dotColor({ color: entry.color, tier: entry.tier }),
            command: `/openfox start ${entry.id}`,
            run: { kind: 'workflow', id: entry.id },
            edit: () => onManage('workflows', entry.id),
          }))
      }, [tab, workflows, commands, needle, onManage, language])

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
              h('button', { type: 'button', className: 'ofx-retry', onClick: () => setAttempt((value) => value + 1) }, t('app.retry')),
            )
          : tab === 'workflows' && workflows === null
            ? h('div', { className: 'ofx-empty' }, t('app.loading'))
            : rows.length === 0
              ? h('div', { className: 'ofx-empty' }, t('app.noResult'))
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
                      title: row.run === null || row.run === undefined ? row.command ?? row.sub : t('app.runHint', { name: row.title }),
                    },
                    row.color === '' || row.color === undefined
                      ? null
                      : h('span', { className: 'ofx-row-dot', style: { background: row.color } }),
                    h(
                      'span',
                      { className: 'ofx-row-main' },
                      h('span', { className: 'ofx-row-title' }, row.title),
                      h('span', { className: 'ofx-row-sub' }, row.sub),
                    ),
                    row.badge === '' ? null : h('span', { className: 'ofx-badge' }, row.badge),
                    row.edit === null
                      ? h('span', { className: 'ofx-hint', title: t('app.run') }, '⏎')
                      : h(
                          'span',
                          {
                            className: 'ofx-hint',
                            role: 'button',
                            title: t('wf.edit'),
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
            placeholder: tab === 'commands' ? t('app.searchCommand') : t('app.searchWorkflow'),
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
              key === 'commands' ? t('app.commands') : `${t('app.workflows')}${workflows === null ? '' : ` (${workflows.length})`}`,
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
            tab === 'commands' ? t('app.manageCommands') : t('app.manageWorkflows'),
          ),
        ),
      )
    }

    function Trigger(props) {
      useLanguage()
      const sessionId = props === undefined || props === null ? undefined : props.sessionId
      const canProject = props === undefined || props === null ? false : props.canProject === true
      // This slot always receives the session id; the dock relies on it.
      if (typeof sessionId === 'string' && sessionId !== '') rememberSession(sessionId)
      const [open, setOpen] = React.useState(false)
      const [anchor, setAnchor] = React.useState(null)
      const [manage, setManage] = React.useState(null)
      const buttonRef = React.useRef(null)

      // The button is positioned against the composer card. When another host
      // renders this slot without a positioned card, fall back to the inline
      // layout instead of pinning the button to some far ancestor.
      React.useEffect(() => {
        const node = buttonRef.current
        if (node === null || node === undefined) return
        const anchor = node.offsetParent
        const anchored =
          anchor !== null && anchor !== undefined && String(anchor.className ?? '').includes('_card')
        node.setAttribute('data-ofx-anchored', anchored ? 'true' : 'false')
      }, [])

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
            title: t('app.title'),
            'aria-label': t('app.title'),
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            onClick: toggle,
          },
          h(
            'span',
            { className: 'ofx-trigger-dots', 'aria-hidden': true },
            h('span', { className: 'ofx-trigger-dot' }),
            h('span', { className: 'ofx-trigger-dot' }),
            h('span', { className: 'ofx-trigger-dot' }),
          ),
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
        // The tooltip bubble lives directly on <body>, beside the modal — never
        // inside it — so the modal's transform cannot trap it and no scrolling
        // panel can clip it.
        ReactDOM.createPortal(h(TipLayer, null), document.body),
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
      window.__OPENFOX_DEBUG__.pure = { normalizeDefinition, layoutWorkflow, buildDocument, conditionLabel, conditionDefaults, nodeHeight }
      window.__OPENFOX_DEBUG__.pure.InfoTip = InfoTip
      window.__OPENFOX_DEBUG__.pure.Field = Field
      window.__OPENFOX_DEBUG__.pure.FieldWithTip = FieldWithTip
      window.__OPENFOX_DEBUG__.pure.TipLayer = TipLayer
      window.__OPENFOX_DEBUG__.i18n = { STRINGS, setLanguage, t, current: activeLanguage }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        // The DSH locale service owns the UI language (Settings → General):
        // register the dictionaries so OpenFox follows a switch live, and keep
        // the service for `t()` and for repainting mounted components.
        localeFace = typeof ctx.get === 'function' ? ctx.get('locale') : ctx.locale
        if (localeFace !== undefined && localeFace !== null && typeof localeFace.register === 'function') {
          ctx.effect(() => {
            try {
              return localeFace.register(NS, { en: STRINGS.en, fr: STRINGS.fr })
            } catch (error) {
              // A re-apply (hot reload) can meet an already-registered namespace;
              // the existing dictionaries and the local lookup keep working.
              console.warn('openfox: dictionaries already registered', error)
              return () => {}
            }
          }, 'openfox: dictionaries')
        }
        // Only the optional explicit override is read from the plugin config.
        loadLanguage()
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
