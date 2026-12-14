# Analysis method

How to decide what a target is, what becomes one doc, and how to read it. Read this before `docs_resolve_key` for a new target, at [New doc](../SKILL.md#new-doc) step 3, and whenever a finding must be re-read.

## Steps

1. Decide the kind with the [kind table](#kinds). Read the registration point, never a folder name alone.
2. Decide the unit with the [doc units](#doc-units) rules, then spell `key` or `member` per the [notation table](#key-and-member-notation).
3. Read `sections[].question` and `needs` in `docs_checklist` before opening further files. They define what to look for.
4. Read in the order of [reading rules](contract.md#reading-rules) rule 1, then follow the kind's trace order.
5. Read the [language note](#language-notes) of each language the manifests or sources show. Follow the profile's `guide` over general habits.
6. Extract every item of the [contract](contract.md). Write each claim with its [finding class](#finding-classes).
7. Cite evidence as file or routine, then method or branch, then a short quote. Never cite line numbers.
8. Split a large unit into one question per section for analysis. Save the doc once.

Use the `no_source` route of `docs_checklist` `routes` when no source is available. Record an analysis tool's result as `tool` evidence, and an `unknown` finding when you have none.

## Kinds

The kind is set by what starts the unit. Use the first row that matches, from the top.
G is the `generic` profile, W is `web-app`, E is `winforms-erp`. Under another stack profile, `docs_project_get` lists every route; the route whose `when` matches names the doc type.

| # | Kind | Recognize it by (where the entry is declared) | Doc type | Trace order | Links to record |
|---|---|---|---|---|---|
| 1 | Page | A router table row that maps a path to a view, or a file whose path is the route | G `component` with views · W `page` | path input → render conditions → events → state and calls → what the person sees | `field`→`param`, `result`→`field`, `field`→`operation`, `field`→`code_group` |
| 2 | HTTP endpoint | A method and path registration (a call, a decorator, an annotation, a route file), or a path entry of an API description file | G `component` · W `server-route` | registration (prefix, middleware) → validation → branches → reads, writes and outside calls → response → error responses | `field`→`param`→`column`, `column`→`result`→`field`, `operation` |
| 3 | Server action, RPC or IPC command | A function exported for a client to call directly, or an entry of a command or tool registration list | G `component` · W `server-action` | calling UI → arguments → validation → writes → return value, navigation, refresh | As row 2. |
| 4 | Background job | A schedule declaration (a schedule expression, a timer registration, a hosted service), or a schedule in a deployment definition | G `component` | schedule → target selection → per-item work → writes and logs → stop and retry | `param`→`column`, `operation` |
| 5 | Event consumer | A queue, topic or channel subscription, or a subscribe entry of a messaging description file | G `component` | subscription → message fields → handling → writes and re-publish → acknowledge, retry, discard | `operation`→`param`, `param`→`column` |
| 6 | CLI command | A command registered with an argument parser, an executable a manifest declares, or the main function | G `component` · W `server-action` | registration → arguments, options, environment variables → execution order → output, files, exit code | `field` (an option) → `param`, `operation` |
| 7 | Native window | A window or dialog class and the call that opens it | G `component` with views | window declaration → event wiring → handlers → calls → display and saves | `field` (with `control`) → `param` → `column` |
| 8 | Screen of a stack profile | The `when` of a screen route in the profile's `routes` | The route's `target`: E `screen` | The order in the profile's `guide` | As row 7, plus `field`→`code_group`. |
| 9 | Library public API | A call the package exports, with no starting point inside the repository | G `component` | exported surface → signature → processing rules → return values and side effects → exceptions | `param`→`column`, `param`→`operation` |
| 10 | Client state | A store definition, a provider, or a function that holds state for several components | W `store` · G: inside the docs that use it | initial value → readers → actions that change it → subscribers → persistence | `operation` of each action |
| 11 | Shared UI | Its own property and event declarations, and two or more parents | W `component` · G: inside the parent's doc | properties and slots → render conditions → emitted events → how the parents receive them | The parent's doc records them. |
| 12 | Request wrapper | An exported function that assembles a request | W `api-client` · G `routine` under unit rule 3 | arguments → request fields → response mapping → error handling | `param`→`operation`→`result` |
| 13 | DB routine | The body of a procedure, function or trigger, passed as `inputs`, or as a file that two or more doc-unit callers call | `routine` | header (parameters, mode) → branches → checks and errors → reads and writes → result sets → transaction | `param`→`column` with `via`, `column`→`result` |
| 14 | Shared internal unit | Not started from outside, and called by two or more doc-unit callers | `routine` (W inherits it from G) | callers → declaration → result and error per path | `param` and `result` ↔ `column`, `operation` |

A row 8 screen is checked before row 7 when the project's profile defines a screen route.
A schedule that calls a route over the network (a crontab line that sends a request, a scheduler that posts to a URL) is that route's caller, not a row 4 job: the route stays row 2, and its doc names the schedule as a caller. Row 4 is code the scheduler runs in its own process.
The `project`, `connection` and `columns` docs keep their own rules: [project](project.md), [links](links.md).

## Doc units

1. One doc is one unit started from outside, at the size its registration declares: one path, one method and path, one command or subcommand, one job, one subscription, one window, one public call, one DB routine.
2. Tabs, steps and modes split a doc into views, never into docs. Regions shown together are one view: split only where the controls or the behavior differ.
3. A unit not started from outside is a `routine` only when two or more doc-unit callers call it, or when its body is passed as `inputs`. A doc-unit caller is a unit that gets its own doc under these rules (an entry point, or a routine), whether or not the request names it or its doc exists yet. Describe any other called unit under the calling doc's **동작**, with its whole contract: its inputs, reads, writes, calls and error rows join the caller's tables. When the caller dispatches to several such units (message types, commands, routes of one handler), give each its own subsection; a one-line mention is not a description. Count callers by searching the call sites, and record the searched scope in the finding. Tests do not count as callers. When the request names a unit that fails this rule, write it inside the caller's doc and say so in the report.
4. A library gets one doc per public call the package exports, so a public class gets one doc per public method. Write a constructor and a settings object under that call's **입력**. Only kind 9 docs list constructor inputs; a setting or environment name follows the contract's [input rows](contract.md#input-rows). A non-public member becomes a doc only through rule 3.
5. A state owner with two or more subscribers is one `store` doc under W. Never split one setter off as a routine.
6. When a unit fits two kinds, the row nearer the top of the [kind table](#kinds) wins. When one file registers two units, write two docs and tell them apart with `member`.
7. These are never doc units: a private helper (including a read loop or a dispatcher that one owner starts and that only hands each item to other units; a receiver that does its own work per message, such as writes or outside calls, is a row 5 consumer even on an in-process channel), a type, DTO or schema definition (write it under **입력** of the doc that uses it), middleware and layouts (the overview's **공통 구성요소**), a settings file, a test, generated code.
8. For a full-scope run, list the targets from the registration points: the router table, the command registration, the exported surface, the schedule declarations. Never pick targets by scanning folders.

## Key and member notation

`docs_resolve_key` takes `file` plus `member` or `key`. Pass the file that holds the unit's body. When the registration is in another file, read it for the entry and cite it as evidence.

| Source shape | Write `key` or `member` as |
|---|---|
| A class or a window that is itself the unit | `member` is the class identifier as the source spells it: `Panel` |
| A method of a class | `Class.method` |
| A function nested in another function and registered as a timer, callback or handler | Its own identifier. `Class.method` is only for class members. |
| A static HTML file; a root view mounted without a router | The key rule's result, with the extension when the rule keeps it (`api.html`). |
| A method whose language joins owner and name another way (`Type::method`, `(*T).Method`) | `Type.method`, `T.Method` |
| A default export or an unnamed function | The file name |
| A route handler without a name | The method and the path segments: `GET-orders-list` |
| An executable a manifest declares | The declared name |
| A subcommand a parser registers on a handler | The handler's identifier. Write the command as typed in the first section. |
| A store or a state-holding function | The file name the key rule gives. Without a rule, the exported identifier. |
| A nested member; an overload | `items/qty`; `name(type,type)` |

- `member` is what you pass; the `key` in the reply is the doc's identity. Use that key unchanged in every later call and link, also when it carries a container you did not write (`lib/member`).
- LORE decides `module` (the response's `module_source` says from what). Use it as returned, except when `module_source` is `none` for a module folder: see module paths in [project settings](project.md#project-settings). Add `key_rules` only as [key rules](project.md#key-rules) says; register module names and paths only as project settings says.
- LORE replaces every character of `member` other than a letter, a digit, `_`, `.` and `-` with `-`.
- Under `generic`, a `routine` has no file rule. Pass `member` or `key` for every routine.
- When two files resolve to one key, pass `key` with the full file name, for example `api.html`.
- Link nodes use the same spelling: [links](links.md#links) rule 2.

## Finding classes

Decide the class with the [confirmation table](contract.md#confirmed-or-candidate), then write it as follows.

| Kind | Body marker | The ledger needs |
|---|---|---|
| `observed` | none | evidence with `ref` and `where` |
| `inferred` | `(추정)` | evidence and `reason`: the one step you could not resolve |
| `unknown` | `(확인 필요)` | `open`: what to check and where |
| `needs_runtime` | `(실행 확인 필요)` | `open`: the action to run |

Never write static analysis as a run result. A sentence such as "실행으로 확인했습니다" needs `runtime` evidence.
The ledger fields of each class, and the evidence a "none" finding needs: [ledger](ledger.md#findings).

## Concept map and views

1. Read `concept_map` in `docs_checklist`. It names the source construct behind `entry`, `action`, `input`, `output`, `collection`, `persistence`, `view` and `error` in this project. The response holds the profile's values with the project's stored values laid over them.
2. Use each value to find that construct in the unit you are reading. Use the same word for it in every doc of the project.
3. Read each value as one of three states:

   | Value | Meaning | Do |
   |---|---|---|
   | a sentence | The construct and where it is declared. | Follow it. |
   | `none` | Checked: this project has no such construct. | Write "없음" for that question with a `negative` finding from this unit's source. |
   | `null` | Not filled yet. It is not evidence that the concept is absent. | Fill it per [concept map](project.md#concept-map) before writing. Without an overview, set the values now and record them under **구성** when the overview is written. |

4. When the source you read contradicts a stored value, correct the value per [concept map](project.md#concept-map) step 7.
5. Write each view under its own heading with the sections that `sections` lists under that view. Write behavior shared by all views once, in the sections that `sections` lists without a view prefix.
6. Put controls shared by the views in the first view as one table. Add one column per view only where behavior differs. Number columns belong to a doc with images: see [captures](captures.md).

## Language notes

Each note lists what to read first, what counts as confirmed, what stays a candidate, and the traps of one language. Read only the notes of languages that the project's manifests or sources show.

| The manifests or sources show | Read |
|---|---|
| C# projects | [csharp](lang/csharp.md) |
| PowerBuilder workspaces, targets or libraries (`.pbw`, `.pbt`, `.pbl`) | [powerbuilder](lang/powerbuilder.md) |
| Python packages | [python](lang/python.md) |
| JavaScript or TypeScript, server or browser | [js-ts](lang/js-ts.md) |
| Java builds | [java](lang/java.md) |
| Go modules | [go](lang/go.md) |
| Rust crates | [rust](lang/rust.md) |
| SQL routines, an ORM or a database driver | [sql](lang/sql.md) |
| API or messaging description files, route tables, schedule definitions, DDL files | [declarations](lang/declarations.md) |
