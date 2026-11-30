# dsh-openfox

Le système de workflows pilotés par contrat d'OpenFox, porté sur DeepSeek Harness.

Il apporte trois choses de [co-l/openfox](https://github.com/co-l/openfox) :

1. **Les mêmes fichiers de workflow.** Les documents `.workflow.json` gardent le format
   d'OpenFox — cinq types d'étape, transitions ordonnées, les quatre types de condition,
   variables de template et sous-groupes. Un fichier écrit pour OpenFox se charge tel quel.
2. **Les agents planner et builder**, sous forme de deux presets d'agent sélectionnables.
3. **Le système d'acceptance criteria** : les critères vivent dans les métadonnées de
   session, le builder les passe en `completed`, le vérificateur en `passed`/`failed`, et les
   transitions de workflow dépendent de ces statuts.

## Installation

Empaquetez d'abord le dossier, puis installez l'archive :

```powershell
cd <ce dossier>
& "C:\Program Files\nodejs\npm.cmd" pack          # -> dsh-openfox-0.1.0.tgz
plugin_manager install_bundle  target: <ce dossier>/dsh-openfox-0.1.0.tgz
```

Installer le dossier lui-même ne fonctionne pas dans un Harness packagé : `install_bundle`
le lie (`link:`), et un paquet lié ne résout pas les modules `@deepseek-ai/*` de l'hôte.
La route par archive copie le paquet dans le profil, ce qui rend ces imports résolubles.
Après une modification des sources, re-empaquetez et réinstallez — la copie installée est
un instantané.

Le bundle insère six lignes Loader : `openfox` (les outils) plus cinq presets d'agent, calqués
sur le roster d'agents d'OpenFox :

| Preset | Ligne | Rôle |
| --- | --- | --- |
| OpenFox planner | `preset-openfox-planner` | exploration en lecture seule et critères |
| OpenFox builder | `preset-openfox-builder` | implémente les critères (tous les outils) |
| OpenFox Verifier | `preset-openfox-verifier` | vérifie les critères, pose `passed`/`failed` |
| OpenFox Code Reviewer | `preset-openfox-code-reviewer` | relit le diff git, consigne `review_findings` |
| OpenFox Explorer | `preset-openfox-explorer` | cartographie du code en lecture seule |

Les trois personas de sous-agent sont portées depuis
`src/server/agents/defaults/*.agent.md`. L'outil `subagent` de cet hôte n'accepte pas de preset :
une étape `sub_agent` transporte donc sa persona dans l'instruction de délégation, que le modèle
transmet telle quelle à l'enfant ; choisir le preset à la main donne le même comportement.

Démarrer un workflow **force le preset de la session** sur l'agent du workflow (le builder
d'OpenFox, sauf si une étape en nomme un autre). `agentPresets.select` refuse dès que la session a
un tour terminé (`agent-presets/locked`), donc le plugin retombe sur `agentPresets.recompose` —
le même montage que `select` fait en interne, sans le garde-fou. Une session planner récupère donc
sur place les outils et la persona du builder, et `▶ Lancer Build & Verify` fonctionne depuis une
conversation de plan.

Deux conséquences assumées : la pastille de preset dans l'en-tête est lue depuis le journal de
session, elle garde donc son ancien libellé jusqu'au rechargement ; et un rechargement restaure le
preset enregistré — le plugin réapplique le rebind au start/step suivant, donc un run en cours
continue en mode builder. Si les deux chemins échouent, `POST /start` répond `409` et le bandeau
affiche la raison.

## Stockage des workflows

| Niveau | Emplacement | Remarques |
| --- | --- | --- |
| projet | `<workspace>/.dsh/workflows/{id}.workflow.json` | commité avec le dépôt, priorité maximale |
| utilisateur | `$DSH_HOME/workflows/` | propre à la machine |
| bundlé | `workflows/` de ce paquet | `build-verify` |

Fusion par `metadata.id`, projet > utilisateur > bundlé. L'état d'exécution et les
métadonnées de session sont conservés dans `$DSH_HOME/openfox/state/<sessionId>.json` :
le dépôt reste propre et une exécution survit d'un tour à l'autre.

## Outils

| Outil | Rôle |
| --- | --- |
| `openfox_workflow_list` | liste les workflows fusionnés et explique les fichiers ignorés |
| `openfox_workflow_get` | lit une définition, avec son chemin et son niveau |
| `openfox_workflow_spec` | la référence d'écriture (format, étapes, conditions, templates) |
| `openfox_workflow_start` | démarre à `entryStep`, avec `params` ou une tranche `sub_group` |
| `openfox_step_done` | termine l'étape en attente et avance |
| `openfox_workflow_status` | étape courante, phase, itérations, avancement des critères, nudge |
| `openfox_workflow_abort` | arrête l'exécution et la marque bloquée |
| `openfox_criteria` | CRUD sur `criteria` / `todos` / `review_findings` |

### Déroulement d'une exécution

Les étapes `shell` s'exécutent pendant l'appel d'outil. Les étapes `agent`, `sub_agent` et
`user` rendent la main :

- **agent** — faire le travail dans cette session, puis appeler `openfox_step_done` ;
- **sub_agent** — lancer l'enfant avec l'outil `subagent`, puis rapporter son résultat ;
- **user** — demander à l'humain, puis appeler `openfox_step_done` avec le choix ;
- **parallel** avec enfants sub-agent — lancer un enfant par délégation et tous les
  rapporter via `children`.

Rien n'avance sans `openfox_step_done` : c'est ce qui fait des critères d'acceptation un
contrat plutôt qu'une suggestion.

### Qui peut modifier les critères

Le plan est gelé dès qu'une étape tourne. `openfox_criteria` applique le rôle de l'étape en
attente : un rôle ne peut plus remodeler en silence le contrat que lisent les transitions — un
`remove` isolé vidait la barrière et faisait perdre le plan.

| Propriétaire de l'étape | Autorisé |
| --- | --- |
| builder (`openfox-builder`) | `update` d'un critère existant vers `completed`. Ni `add`, ni `remove`, ni réécriture du texte, jamais `passed`/`failed`. Clore un `review_findings` reste permis. |
| vérificateur | `update` d'un critère vers `passed` ou `failed`. Rien d'autre. |
| code reviewer | `add`/`update` sur `review_findings` uniquement. |
| planner, ou aucune exécution | tout — la phase de plan possède les critères. |

Un appel refusé lève une erreur contenant la marche à suivre au lieu d'abandonner l'écriture en
silence. Un sous-agent enfant écrit dans le document de son **parent** : le verdict du
vérificateur atterrit donc dans l'exécution qui l'a lancé, et non dans un état vide.

## Workflows fournis

- **default** — *Build & Verify*, portage du fichier d'OpenFox
  `src/server/workflows/defaults/default.workflow.json` : mêmes ids et même ordre
  (`work_location` → `setup_workspace` → `build` → `verify` → `code_review` → `finalize` →
  `summarize`), mêmes types d'étapes (1 barrière utilisateur, 4 agents, 2 sub-agents), mêmes
  transitions (`criteria.status ∈ {completed, passed}` pour atteindre le vérificateur, retour à
  `build` derrière la barrière de sous-groupe `verify` quand un critère échoue,
  `review_findings ∈ {resolved, dismissed}` pour sortir de `finalize`), même
  `maxIterations: 12` et même version `1.3.2`.
  Seules substitutions : les noms d'outils dans les prompts (`openfox_criteria`,
  `openfox_step_done`, `subagent`) et l'agent builder, `openfox-builder`, qui est le preset
  enregistré par cet hôte.

## Configuration

| Clé | Défaut | Rôle |
| --- | --- | --- |
| `stateDir` | `$DSH_HOME/openfox/state` | stockage de l'état et des critères |
| `userWorkflowDir` | `$DSH_HOME/workflows` | le niveau utilisateur |
| `bundledWorkflows` | `true` | inclure les workflows fournis |
| `allowProjectWorkflows` | `true` | lire `<workspace>/.dsh/workflows` |
| `shellSteps` | `true` | exécuter les étapes `shell` |
| `shellTimeoutMs` | `60000` | délai par défaut d'une étape shell |
| `maxOutputChars` | `10000` | limite de troncature de la sortie |
| `language` | `auto` | langue de l'interface : `en`, `fr`, ou `auto` (suit le navigateur) |

## Bouton ⋯ dans le composeur

Un contrôle « ⋯ » s'ajoute à droite du composeur (slot `conversation.input.right`, juste avant
Envoyer). Il ouvre un panneau façon sélecteur de modèle : champ de recherche, onglets
**Commandes** et **Workflows**, badges `Built-in` / `Global` / `Project`.

- L'onglet Workflows lit `GET /api/dsh-openfox/workflows?session=<id>`, servi par le plugin
  hôte, qui résout le workspace de la session : les trois niveaux (projet, global, bundlé)
  apparaissent enfin, avec leur badge.
- Cliquer une ligne copie la commande correspondante (`/openfox start <id>`).
- La commande elle-même est la vraie capacité : `/openfox start <id>` démarre le run et
  **injecte l'étape en attente dans la session** (`agent.followup`), donc le modèle se met au
  travail. `/openfox list` et `/openfox status` répondent dans le fil.

Le workflow **Build & Verify** fourni est le `default` d'OpenFox — voir *Workflows fournis*.

## Barre de workflow au-dessus du composeur

Le slot `conversation.input.dock` affiche la barre d'OpenFox, alimentée par
`GET /api/dsh-openfox/session?session=<id>` :

- **Critères dans la todo, aucun run** — `▶ Lancer Build & Verify` apparaît, démarre le
  workflow et passe sa première étape au modèle (`POST /api/dsh-openfox/start` → `agent.followup`).
- **Run en cours** — nom du workflow, sa couleur, l'étape courante et
  `n / m critères vérifiés`.
- **Étape `user` en attente** — un bouton par transition `step_result` sortante
  (*Work in current workspace*, *Start a new workspace*) : la barrière se franchit au clic
  (`POST /api/dsh-openfox/step`) au lieu de la saisie, plus `✕` pour abandonner le run
  (`POST /api/dsh-openfox/abort`).
- Les lignes du menu ⋯ **exécutent** désormais ce qu'elles listent (`/start` pour les workflows,
  `/command` pour les commandes stockées) au lieu de copier une commande slash.

## Éditeur visuel de workflow

Éditer un workflow ouvre l'éditeur en blocs d'OpenFox, plus le JSON brut :

- **En-tête** — `Name`, `Id`, `Description`, `Max iter.` et `Color` éditent `metadata` et
  `settings`. La description s'affiche sous le nom du workflow dans la liste de gestion : c'est
  la ligne qui explique ce que fait un workflow d'un coup d'œil ; la laisser vide garde la
  carte compacte (aucune ligne vide n'est rendue).
- **Canevas Flow** — un bloc par étape, coloré par type (agent, sub-agent, shell, user,
  parallel), une pastille `Start` au-dessus de l'étape d'entrée et une pastille `Done` sous le
  graphe. Chaque transition est tracée comme une courbe, étiquetée avec sa condition ; une
  transition inconditionnelle `always` n'a pas d'étiquette (la flèche suffit), alors qu'un
  garde de sub-group garde la sienne. Les auto-boucles et les retours (verifier → builder)
  sont dessinés comme boucle et courbe pointillée, et un retour passe dans la gouttière à
  droite des cartes au lieu de traverser derrière elles. Une étiquette de condition n'est jamais
  tronquée : elle est dimensionnée sur son
  texte (deux lignes si c'est long) et placée à l'écart des blocs, des pastilles, des autres
  étiquettes et des courbes voisines — sur un graphe dense, le canevas s'élargit plutôt que de
  poser une étiquette sur un bloc.
- **Blocs** — glisser un bloc le déplace ; la position est enregistrée dans `layout.nodes`
  dans le fichier workflow, donc le graphe se rouvre tel quel. Glisser depuis le port du bas
  d'un bloc jusque sur un autre bloc (ou `Done`) crée une transition.
- **Propriétés** — sélectionner un bloc affiche nom, id, type et les champs propres au type
  (agent id, sub-agent type, commande shell et timeout, children du parallel), phase,
  sub-group, prompt avec les puces de variables (`{{workdir}}`, `{{criteriaList}}`,
  `{{modifiedFiles}}`, paramètres du workflow…), nudge prompt, et la liste des transitions.
  Sélectionner une transition édite sa condition, sa cible et son garde de sub-group.
  Chaque propriété porte une petite infobulle ⓘ qui explique ce qu'elle fait et comment le
  moteur l'utilise — la survoler ou la focaliser affiche l'explication.
- **Description par élément** — chaque élément porte sa propre `description` : le workflow
  lui-même (affichée dans la liste) et chaque étape (affichée sous son nom sur le bloc du
  flow). La description d'étape s'affiche en entier : le bloc grandit pour tenir chaque ligne
  repliée, et la hauteur mesurée par le navigateur revient dans le calcul du canvas pour que
  les rangées suivantes et les flèches sortantes restent dégagées. La description d'étape
  documente pour l'humain ; le moteur ne la lit jamais, et la laisser vide garde le bloc et
  le fichier enregistré compacts.
- **Paramètres** — l'en-tête repliable `PARAMETERS (n)` édite `metadata.parameters`.
- **Save to** — config globale ou projet, comme avant. `Vue JSON` bascule sur le document
  brut ; `Save` garde la fenêtre ouverte, `Save & Close` revient à la liste.

L'éditeur valide avant d'écrire : id slug, liste d'étapes non vide, ids uniques, chaque
transition vers une étape existante ou `$done`, étape d'entrée joignable. L'hôte revalide
ensuite le même document avec le `validateWorkflow` du moteur.

## Langue de l'interface

Le plugin embarque deux dictionnaires, `en` et `fr`, couvrant chaque libellé,
infobulle, fenêtre et message d'erreur de ses propres surfaces. Par défaut,
OpenFox suit la langue de l'interface DSH (**Réglages → Général → Langue**) et se
repeint immédiatement quand vous en changez. Réglez `language` dans la
configuration du plugin uniquement pour figer l'habillage OpenFox indépendamment
du shell :

| Valeur | Effet |
| --- | --- |
| `auto` | suit la langue de l'interface DSH (par défaut) |
| `en` | anglais pour OpenFox, quelle que soit la langue du shell |
| `fr` | français pour OpenFox, quelle que soit la langue du shell |

Le réglage est lu depuis `GET /api/dsh-openfox/config` au montage du plugin ; un
`en`/`fr` explicite s'applique au prochain chargement de page, tandis qu'un
changement de langue DSH est pris en compte immédiatement. Le *contenu* des
workflows et des commandes (noms, prompts, descriptions que vous écrivez) n'est
jamais traduit — seulement l'habillage du plugin.

## Commandes

Une commande est un **prompt réutilisable**, stocké comme les workflows :

| Niveau | Emplacement |
| --- | --- |
| global | `$DSH_HOME/openfox/commands/{id}.command.json` |
| projet | `<workspace>/.dsh/commands/{id}.command.json` |

Un fichier porte `{ "id", "name", "description", "prompt" }`. `/openfox run <id>` injecte le
prompt dans la conversation (`agent.followup`), donc le modèle s'exécute.

L'onglet **Commandes** du panneau liste les commandes built-in (`/openfox list|status|start|run`)
puis les commandes globales et de projet, avec les badges correspondants. « Gérer les
commandes… » ouvre le même modal que pour les workflows : sections **Built-in / Global /
Project**, édition, clonage et suppression, et « + Nouveau » pour partir d'un modèle.

## Panneau Todo

Les critères d'acceptation sont publiés sur le canal todo natif du Harness
(`todo/write`), donc le panneau **Todo** de la barre latérale affiche le contrat du workflow
au lieu de rester vide. Correspondance des statuts :

| Critère | Todo |
| --- | --- |
| `pending` | `pending` |
| `completed` (construit, pas encore vérifié) | `in_progress` |
| `passed` | `completed` |
| `failed` | `pending` |

DSH remet cette projection à zéro au début de chaque tour : le plugin la republie donc à
chaque appel d'outil `openfox_*`, et pas seulement quand un critère change.

## Sécurité

**Les étapes shell s'exécutent avec les privilèges du processus Host du Harness**, et non
via le bac à sable et les approbations de l'agent. Un fichier de workflow est donc une
entrée de confiance : n'exécutez que des workflows que vous avez lus. Mettez
`shellSteps: false` pour les refuser entièrement.

## Écarts avec OpenFox amont

- `session_metadata` devient `openfox_criteria` (mêmes clés et actions).
- `step_done` / `return_value` sont fusionnés en `openfox_step_done`, avec `result` et `content`.
- Les étapes `sub_agent` sont déléguées à l'outil `subagent` du Harness, pour que l'enfant
  ait un contexte réellement isolé.
- `workspace` et `project_tasks` ne sont pas implémentés ; utilisez une porte `user`.

Suite de tests sans interface : `node test/run.mjs`.
