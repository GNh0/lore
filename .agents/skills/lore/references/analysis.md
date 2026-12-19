# Analysis

1. Read registration → kind → doc unit → key. Prefer profile guide.
2. Get checklist before deeper reading ([write](write.md) or [change](change.md)); follow section questions/needs. Apply [reading rules](contract.md#reading-rules), [language notes](#language-notes) and the trace below; extract all items.
3. Large unit: analyze one section question at a time; save once.

No source: follow checklist `no_source` route; cite analysis results as `tool`, missing answers as `unknown`.

## Kinds

First match wins. Type cell: `generic` type / `web-app` type. `default` or an empty left side = `component`; `views` = `component`, with `view_names` when it has several views; `inline` = no doc, describe it in the docs that use it; `rule 3` = `routine` only under doc-unit rule 3. For other profiles use matching `routes.when` → target. [Links](links.md) (F field, P param, C column, R result, G code_group, O operation).

| # | Entry evidence | Type | Trace | Links |
|---|---|---|---|---|
|1|Web view: router path or file route|views / `page`|path inputs → render conditions → events → state/calls → display|F→P/O/G, R→F|
|2|HTTP method/path registration, route file or API spec|/ server-route|prefix/middleware → validation → branches → data/external I/O → responses/errors|F→P→C, C→R→F, O|
|3|Client-callable export, RPC/IPC, command/tool registry|/ server-action|UI → arguments → validation → writes → return/navigation/refresh|as 2|
|4|In-process job: schedule, timer, hosted service or deployment|default|schedule → selection → per-item work → writes/logs → stop/retry|P→C, O|
|5|Queue/topic/channel subscription or messaging spec|default|subscription → message fields → handling → writes/republish → ack/retry/discard|O, P→C|
|6|CLI parser, manifest executable or main|/ server-action|registration → arguments/options/env → order → outputs/files/exit|option F→P, O|
|8|Profile screen route|route target|profile guide|as 7 + F→G|
|7|Native window/dialog class and opener|views|declaration → wiring → handlers → calls → display/saves|F(control)→P→C|
|9|Public package call without internal entry|default|exports → signature → rules → return/effects → exceptions|P→C/O|
|10|Store/provider/function with ≥2 subscribers|inline / store|initial state → readers → mutations → subscribers → persistence|O per action|
|11|UI with own properties/events and ≥2 parents|inline / component|properties/slots → render conditions → events → parent handling|in parents|
|12|Export assembling request|rule 3 / api-client|arguments → request fields → response mapping → errors|P/R→O|
|13|DB procedure/function/trigger meeting rule 3|routine|parameters/modes → branches → checks/errors → reads/writes → results → transaction|P→C via, C→R|
|14|Other internal call meeting rule 3|routine|callers → declaration → results/errors per path|P→C, C→R, O|

Network schedule: name it as caller of #2, not #4. No file resolution for [overview](project.md), [connection](connections.md) or [columns](imports.md).

## Doc units

1. One component per external entry (person, network, schedule, public API), at registration granularity: path, method/path, command/subcommand, job, subscription, window or public call.
2. Tabs/steps/modes are views within one doc. Split only for different controls or behavior, not simultaneous regions.
3. Internal unit called by name with named inputs/outputs: `routine` only for supplied non-file bodies or ≥2 distinct doc-unit callers. Count actual entries/routines even outside request or not yet documented; exclude tests. Search call sites; cite scope. Otherwise include its **whole** contract under caller 동작 and caller tables; give dispatched units separate subsections. Report embedding a requested unit.
4. Library: one doc per public call/method. Constructor and settings object under 입력 only for #9; apply [input rules](contract.md#input-rows). Private members follow 3.
5. Never split setters from #10.
6. Multiple registrations in one file: separate units by `member`.
7. Exclude unshared private helpers, pure dispatch/read loops (own message work such as writes/calls makes #5 even in-process), settings files, tests and generated code. Types/DTOs/schemas → user's 입력; middleware/layouts → overview 공통 구성요소.
8. Enumerate from registration points including exports and schedules, never folder scans.

## Key and member notation

1. Decide [tree](settings.md#project-settings) before first doc. Resolve the body file with chosen type and recognized manifests (path/content per tool) along root-to-file folders; cite separate registration too. For `routine` without file use routine name as key and `_` as module.
2. Pass source identifier as `member` for file routines (required under generic without explicit key) and multi-unit files. Class/window: `Panel`; methods: `Class.method` regardless of language syntax; nested handler: own name; overload: `name(type,type)`.
3. Unnamed route: `GET-orders-list`; other anonymous/default export: filename; executable: declared name; subcommand: handler ID. Put literal command or route in opening section. Static HTML/root without router and state owners use file rule (retain extension if matched); absent state rule use exported ID.
4. For `collisions: "not_checked"` repeat with all `collision_globs` matches as `paths`. On collision retry with distinct member **or** explicit `key` (e.g. `api.html`). Still unresolved: show candidates and stop for that target.
5. Use returned type/key/module unchanged even in links (sole [module exception](settings.md#project-settings)). In `member`, LORE replaces each run outside letters/numbers/`_.-` with a hyphen and trims outer hyphens. Keep returned container (`lib/member`); `items/qty` denotes a nested **link** member.

## Finding classes

See [confirmation](contract.md#confirmed-or-candidate) and [findings](ledger.md#findings).

## Concept map and views

1. Use checklist `concept_map` (project over profile) consistently. Follow sentences; for `none` answer 없음 with unit-specific negative evidence. Investigate nulls and correct conflicts per [settings](settings.md#concept-map).
2. Write each view under its own heading with the sections the checklist lists for it; shared behavior once in unprefixed sections, shared controls once in first view with per-view columns only for differences.

## Language notes

Only for languages/platforms seen in manifests or source: [csharp](lang/csharp.md), [powerbuilder](lang/powerbuilder.md), [python](lang/python.md), [js-ts](lang/js-ts.md), [java](lang/java.md), [go](lang/go.md), [rust](lang/rust.md), [sql/ORM/driver](lang/sql.md), [API/messaging specs, routes, schedules, DDL](lang/declarations.md).
