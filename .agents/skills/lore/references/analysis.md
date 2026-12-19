# Analysis

1. Read the registration, not just the folder name. Identify [kind](#kinds), [doc unit](#doc-units), then [key](#key-and-member-notation). Prefer the profile guide over general habits.
2. Before opening more files get the checklist per [write](write.md) or [change](change.md). Follow section questions and `needs`. Apply [reading rules](contract.md#reading-rules) and [language notes](#language-notes), then the kind trace. Extract every contract item.
3. For large units analyze one section question at a time and save once.

Without source follow the checklist `no_source` route. Cite analysis results as `tool` evidence and classify missing answers as `unknown`.

## Kinds

Choose the first matching entry in display order. Type gives the `generic` type first and any `web-app` override second. Use the matching `routes.when` target from `docs_project_get` for other profiles. Use `component` with [view handling](write.md) for “views”, describe “inline” units in caller docs without separate docs and apply [doc-unit rule 3](#doc-units) to “rule 3”. Trace in arrow order and record [links](links.md) for actual flows (F field, P param, C column, R result, G code_group, O operation).

| # | Entry evidence | Type (generic then web-app) | Trace | Links |
|---|---|---|---|---|
|1|Web view: router path or file route|views, `page`|path inputs → render conditions → events → state and calls → display|F→P, F→O, F→G, R→F|
|2|HTTP method and path in registration, route file or API specification|component, server-route|prefix and middleware → validation → branches → reads, writes and outside calls → response → errors|F→P→C, C→R→F, O|
|3|Client-callable export, RPC or IPC command, command or tool registry|component, server-action|calling UI → arguments → validation → writes → return, navigation and refresh|F→P→C, C→R→F, O|
|4|In-process job: schedule in code or deployment, timer or hosted service|component|schedule → selection → per-item work → writes and logs → stop and retry|P→C, O|
|5|Queue, topic or channel subscription in code or messaging specification|component|subscription → message fields → handling → writes and republication → acknowledge, retry or discard|O, P→C|
|6|CLI parser registration, manifest executable or main|component, server-action|registration → arguments, options and environment → execution order → output, files and exit code|option F→P, O|
|8|Matching profile screen route|route target|Follow the profile guide|F(control)→P→C, F→G|
|7|Native window or dialog class and opener|views|declaration → event wiring → handlers → calls → display and saves|F(control)→P→C|
|9|Public package export without entry inside repository|component|exports → signature → processing rules → return and effects → exceptions|P→C, P→O|
|10|State store, provider or function with ≥2 subscribers|inline, store|initial state → readers → mutations → subscribers → persistence|O per action|
|11|UI with own properties and events and ≥2 parents|inline, component|properties and slots → render conditions → events → parent handling|Record links in parent docs|
|12|Export assembling a request|rule 3, api-client|arguments → request fields → response mapping → errors|P→O, R→O|
|13|DB procedure, function or trigger meeting rule 3|routine|parameters and modes → branches → checks and errors → reads and writes → result sets → transaction|P→C with `via`, C→R|
|14|Other internal call meeting rule 3|routine|callers → declaration → results and errors per path|P→C, C→R, O|

If a schedule calls a route over the network, name the schedule as caller in the endpoint doc (row 2), not as a job (row 4). Follow [overview](project.md), [connection](connections.md) or [columns](imports.md) rules for non-component docs.

## Doc units

1. Write one doc per external entry (person, network, schedule or public API) as registered: path, method and path, command or subcommand, job, subscription, window or public call.
2. Keep tabs, steps and modes as views within one doc. Split views only for different controls or behavior, not simultaneous regions.
3. Give an internal unit called by name with named inputs and outputs a `routine` doc only for a supplied non-file body or ≥2 distinct doc-unit callers. Search call sites, record search scope in the finding and count only callers qualifying for their own docs (entries and routines) even outside the request or not yet documented. Exclude tests. If the called unit does not qualify, cover the whole contract under the caller’s 동작 and merge inputs, reads, writes, calls and errors into caller tables. Give dispatched units separate subsections. Report embedding a requested unit.
4. Write one library doc per exported call or public method of an exported class. Only for library public APIs list constructor and settings object inputs under 입력 per [input rules](contract.md#input-rows). Apply rule 3 to non-public members.
5. Never split setters from the state owner into routines.
6. For multiple units registered in one file write separate docs distinguished by `member`.
7. Exclude unshared private helpers, pure dispatch or read loops, settings files, tests and generated code. Treat receivers doing their own work per message (writes or outside calls) as consumers even in-process. Cover types, data transfer objects and schemas in the using doc's 입력 and middleware and layouts in overview 공통 구성요소.
8. For batch work enumerate from registration points including exports and schedules, never folder scans.

## Key and member notation

1. Decide [tree](settings.md#project-settings) before the first doc. Call `docs_resolve_key` with the body file, chosen type and path and content of every recognized manifest from root through the file's folder. Read and cite separate registration files too. For a fileless routine skip resolution and use type `routine`, routine name as key and module `_`.
2. Name the unit by its source shape and pass that name as `member`, also when the file holds only this unit. The file name alone names a unit only where the table says so. Where a key rule takes the key from the folder because every entry file shares one name (`app/orders/entry.txt`), pass no `member` for a file with one handler: the rule's key names it. Under `generic` a `routine` has no file rule: pass `member` or `key` for every routine.

| Source shape | `member` (or the key LORE returns) |
|---|---|
| Class or window that is itself the unit | The class identifier as the source spells it: `Panel` |
| Method of a class, whatever the language's own syntax (`Type::method`, `(*T).Method`) | `Class.method`: `Type.method`, `T.Method` |
| Function nested in another function and registered as a timer, callback or handler | Its own identifier, never `Class.method` |
| Overload | `name(type,type)` |
| Route handler without a name of its own, including one exported under its method name (`POST`), in a file with several handlers or without such a key rule | Method and path segments: `GET-orders-list` |
| Default export or unnamed function | The file name |
| Executable that a manifest declares by name (a script or binary entry mapped to a function) | The declared name |
| Program whose manifest sets only an output type and whose entry is a named method | That method: `Program.Main` |
| Subcommand that a parser registers on a handler | The handler's identifier. Write the command as typed in 개요 |
| Static HTML file, or root view mounted without a router | The file rule's result, with the extension when the rule keeps it (`api.html`) |
| Store or state-holding function | The file name the key rule gives. Without a rule, the exported identifier |

3. Write a literal command or route in 개요, never as a routine key.
4. For `collisions: "not_checked"` repeat with all `collision_globs` matches as `paths`. On collision retry with distinct `member` or explicit `key` such as the full filename `api.html`. If unresolved show candidates and stop for that target.
5. Keep returned type, key (including any container such as `lib/member`) and module in all later calls and [links](links.md#links), except for the [module exception](settings.md#project-settings). LORE converts runs outside letters, digits and `_.-` in `member` to hyphens and trims outer hyphens.

## Finding classes

[Classify each claim](contract.md#confirmed-or-candidate) and [record the finding](ledger.md#findings).

## Concept map and views

1. Locate each construct using checklist `concept_map` (project over profile) and name the construct consistently across docs. Follow each sentence to the stated declaration. For `none` answer 없음 with a negative finding from this unit. Before writing investigate `null` (unchecked, not absent) and correct conflicts per [settings](settings.md#concept-map).
2. Give each view its own heading and checklist sections. Write shared behavior once in unprefixed sections. Put shared controls in one table in the first view with per-view columns only for differences.

## Language notes

Read each note whose language or platform appears in manifests or source and no others: [csharp](lang/csharp.md), [powerbuilder](lang/powerbuilder.md), [python](lang/python.md), [js-ts](lang/js-ts.md), [java](lang/java.md), [go](lang/go.md), [rust](lang/rust.md), [SQL, ORM or driver](lang/sql.md), [API or messaging specs, routes, schedules or DDL](lang/declarations.md).
