# Project overview

How to write the one `project` doc of a project and fill the project's concept map. Read this when the user asks for a project overview or a wiki home, and at step 2 of a [full-scope run](../SKILL.md#full-scope-run).
The saved overview becomes the wiki home page. It describes how the project is built and organized, never a single component.

## Steps

1. Find the project per [source](../SKILL.md#source). Do not call `docs_resolve_key`.
2. Call `docs_checklist({project, type: "project", include: ["guide", "example", "template"]})`. It returns the fixed `key` (the project ID) and `module` (`_`). When `exists` is true, update the doc with [Change work](../SKILL.md#change-work) steps 6–8.
3. Call `docs_libs_put({project, manifests})` with each project file that matches `dependency_files`. It returns `snapshot_id` and the `manifests` it read.
4. Read the project manifests, the entry points, the modules that other modules share, the configuration loaders, and the build and deployment definitions.
5. Fill the [concept map](#concept-map).
6. Call `docs_ledger_get({project, key, type: "project", module: "_", scope_only: true, hashes})` with every file you read in steps 3–5, the sent manifests included. Copy the returned `scope` into the ledger.
7. Write the body from `template`, one section per question in `sections`.
8. Build the ledger, check and save as in [New doc](../SKILL.md#new-doc) steps 5–7 and 9. Cite the scan as `library_snapshot` evidence per [ledger](ledger.md#evidence).
9. When the scan runs after a save, call `docs_get` again before the next save: the scan may have created a new version.

## Section rules

| Section | Write |
|---|---|
| **개요** | Who uses the program and what they use it for. |
| **구성** | Runtime processes, entry points, framework names and versions, and the foundations that modules share. Record the concept-map findings here. When the template's table has concept rows, keep its row labels and write no row for a key set to `none`. |
| **모듈** | One row per module code that holds documented components. Keep the template's table header. Leave **문서** empty: LORE fills it on wiki export. Write each module's name in its row now and register the same name per [project settings](#project-settings) after that module's first doc is saved. |
| **외부 라이브러리** | One opening sentence. Leave the `lore:libraries` block as it is: LORE writes it from the latest scan. |
| **코드 규칙** | Where named values and their names are stored and how components load them. Later docs use this section to name code values. When units set one value for different reasons, write one row per reason and name the unit. |
| Any other section | Answer its `question` from `sections`. |

- A section about settings states the method only: where a setting is declared and how it is read. Never a value, address or credential.
- Leave out a section marked `optional: true` when the source shows nothing for it.
- Mark anything the source does not show with `(확인 필요)` and an `unknown` finding.

Name an actor in the overview (a plugin, an operator, a proxy) only when code or a declaration shows it; a README sentence is not enough.

## Concept map

The concept map names the source construct behind eight concepts, so every later doc and every host reads this project the same way. Fill it once per project, while writing the overview.

| Key | The construct that |
|---|---|
| `entry` | starts a component: a route, a command, a window, a job. |
| `action` | reacts to one request or event. |
| `input` | carries a named value in. |
| `output` | carries a result out. |
| `collection` | holds repeated records shown or returned together. |
| `persistence` | writes data that outlives the run. |
| `view` | splits one component into tabs, steps or modes. |
| `error` | stops the work and reports why. |

1. Read `concept_map` in the step 2 response. Keep each value that is already a sentence, and fill each `null`.
2. Read the framework name and version from the manifests and dependencies. Cite them as `project_manifest` evidence.
3. Find where components are registered: a router table, a command registration, a handler registration or the main function. Open two or three entry files from it.
4. Write one sentence per key: the source construct and where it is declared. Write `none` for a concept you checked and the project does not have. Leave a concept you could not check unset, which reads back as `null`.
   - When the construct differs by language, package or entry point, write one value with a label per scope: `[web] route records in routes.ts; [jobs] job registry in jobs.ts`.
5. Call `docs_project_set({project, concepts: ["<key>=<value>"]})`. List several keys in one call. Record the finding behind each value under **구성** in the overview, and cite a value read from code as `concept_source` evidence when the section lists it, otherwise as the section's own `needs` type.
6. Propose [key rules](#key-rules) from the same registration pattern, and write them when the user agrees. The `generic` rule `**/{key}.*` matches every file, so replace it with the project's entry-file pattern.
7. When a later analysis contradicts a stored value, run step 5 again for that key and update **구성** as a doc-only fix.

`docs_checklist` returns the stored values on every later call, laid over the profile's values. Do not fill the map again per doc.

## Terms

The terms are the project's glossary: the Korean word every doc uses for a domain word of the source (`task`, `deal`, `order`). `docs_checklist` returns them as `terms`, so docs written later, by any host, use the same words.

1. Before writing a doc, read `terms`. Use the stored term for each source word it lists, in titles, tables and sentences.
2. When the doc needs a domain word the glossary lacks, pick the term from the product's own Korean UI text or documents. Without one, use the plain Korean noun for what the code does with it.
3. Store each new term before saving the doc: `docs_project_set({project, terms: ["<source word>=<term>"]})`. List several words in one call.
4. Never rename a stored term on your own. When the user asks for another word, store it and update the docs that use the old one as doc-only fixes.

## Key rules

`key_rules` replace the profile's rules for one project. Write them in the project marker file `.lore.json`, or store them in the project settings with `docs_project_set({project, key_rules: [...]})`. Rules in the marker file win over stored rules.
`docs_resolve_key` matches each rule against the file path relative to the project root, written with forward slashes.

```json
{ "project": "shop-web",
  "key_rules": [
    { "type": "component", "file": "src/components/{key}.vue" },
    { "type": "component", "file": "app/{key}/page.tsx" },
    { "type": "routine", "file": "features/{module}/{key}.ts" }
  ] }
```

| Rule | Resolves | Use when |
|---|---|---|
| `src/components/{key}.vue` | `src/components/OrderForm.vue` to key `OrderForm`, module `_` | The file name identifies the component. |
| `app/{key}/page.tsx` | `app/orders/page.tsx` to key `orders`, module `_` | Every entry file has the same name and the folder identifies the component. |
| `features/{module}/{key}.ts` | `features/billing/createInvoice.ts` to key `createInvoice`, module `billing` | A folder groups the files of one module. |

- `type` is a doc type of the profile. `{key}` is required. `{key}` and `{module}` each match characters inside one path segment.
- `*` matches any characters inside one segment, `?` matches one character, and `**/` matches any number of folders.
- `extension`, such as `".html"`, limits a rule to files that end with it. A rule whose `{key}` ends the pattern then keeps the extension in the key.
- When rules of one type match the same file, the rule with the most literal characters wins. When a file still resolves to two candidates, or to none, `docs_resolve_key` fails and lists the candidates.
- `module` is decided in this order: the registered module whose path holds the file, the `{module}` of the matching rule, the name of the nearest package manifest between the file and the project root (not the root's own), then `_`. `docs_resolve_key` returns which one in `module_source`.
- A new project: list the kinds its registration points show ([kinds](analysis.md#kinds)). Pick a stack profile only when its doc types cover every one of them, otherwise `generic`: windows that fit a stack profile next to scheduled jobs and a worker command take `generic`. A route a schedule calls over the network is still a route, so it does not rule out a web profile. Then call `docs_project_init({project, profile})` and write the returned `marker` as `.lore.json` in the source root. Pass its contents as `marker` from then on.
- A checkout you must not write to gets no marker. Register it with `docs_project_init` without writing the marker, pass `project` from then on, and store its rules with `key_rules`: there is no marker file to hold them.
- A stored rule names a component or routine doc type of the profile. LORE rejects `project`, `connection` and `columns`.

## Project settings

- Customer name: when the source or its settings name the customer organization, call `docs_project_set({project, customer})`; a product, folder, publisher or vendor name is not one. Otherwise leave it unset.
- Modules: a module is one feature or package folder that holds documented components, and its code is that folder's name. `_` holds the files outside every module, and the wiki shows it as `기본`.
- Module names: call `docs_project_set({project, module: "<code>=<name>"})` once per module code, after a component or routine doc of that module is saved. LORE rejects a code that no saved doc uses. Doc keys and paths keep the code. A name changes only the label; it never moves a doc.
- Module paths: when two folders share a name, or a module spans a path, add `module_path: "<path from the project root>"` to that call. Every file under the path then resolves to the module. When no key rule or manifest gives a folder its module (`module_source` is `none`), save the folder's first doc with `module` set to that code, then register the path.
- Register module paths only for folders whose `module_source` is `none`, before their docs move on: a path registered after other docs were saved would resolve later files of the same folder to a different module. In a run of a few targets, keep the modules `docs_resolve_key` returns and add names only.
- Source tree: when the source names its units by the file or library that holds them (a library file that holds many objects), call `docs_project_set({project, tree: "source"})` before the first doc. Keys of those members then keep the container (`lib/member`). Where a package or module names the unit and the file does not, keep the default. Decide once: a later change changes keys.
- Terms: see [terms](#terms).
- Concept map: see [concept map](#concept-map) step 5.

## After the overview

Continue with the [order](links.md#order) in links: the connection docs, then the database steps when the project has a database.
