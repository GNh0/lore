# Generic profile

Read this guide for a stack without a dedicated profile or when writing a shared `columns` or `connection` doc.

## Concept map

Fill the map with the concept map steps of the LORE skill's `references/project.md`. Cite source declarations or handlers as `concept_source` in **구성**, and use this table to identify each key.

| Key | What to identify |
| --- | --- |
| `entry` | Declaration that starts a component |
| `action` | Handler or operation that performs work |
| `input` | Declaration of accepted items |
| `output` | Declaration of returned or emitted items |
| `collection` | Structure that groups records |
| `persistence` | Call path that writes retained data |
| `view` | Structure that separates what a user sees |
| `error` | Condition and response that stop processing |

Split the overview table by language, package, or entry point when the constructs differ. Keep the same row labels in each table. Omit a row for a concept verified absent in that scope.

## Component and routine docs

1. Choose `component` for work started by a person, a schedule, an event subscription, a network request, or a public API. Use a source identifier for the key and put an endpoint's method and path in **개요**.
2. Document each exported public method as a separate `component`. Choose `routine` for a named execution unit with named inputs and outputs that multiple documented components call, or whose body is supplied in `scope.inputs`. Describe other internal calls under the caller's **동작**.
3. Follow input through the declaration and processing paths to the visible result. Record missing evidence with a marker in the affected section and in the ledger. Record an observed negative finding only after checking the full applicable scope. Match each **상황** table row to the ledger's `row`.
4. Name routine members `<routine>.<member>` as written in the source. Use `/` within a nested member such as `items/qty`.

| Source unit | Placement |
| --- | --- |
| Shared store | Describe state and its changes under **동작** and **결과** in the docs of the components that use it. Give an individual operation a `routine` doc only when it meets the routine rule. |
| Core module | Use `component` for a public entry started from outside the project. For an internal module, document a named operation that meets the routine rule as `routine`; place the rest under the caller's **동작**. |
| Function with one caller | Put it under the caller's **동작**. Use `routine` if it meets the routine rule and its body comes from `scope.inputs`. |

Keep **개요** to one or two sentences. Use the template's fixed **입력** and **결과** headers. Put one input per row and one result and condition per row. State when a section has no applicable entries instead of inventing rows.

Use `view_names` in `docs_checklist` when the checklist supports views and a component has distinct modes or panels that a user can see. Keep **개요**, **개발 참고**, and **변경 이력** at doc level. Use the single template when there are no separate views or the applicable `view` concept is `none`. Without a capture, follow rule 4 of the LORE skill's `references/captures.md`.

| Kind | 개요 | 입력 | 동작 | 결과 | 제한 및 오류 |
| --- | --- | --- | --- | --- | --- |
| Web view | Route and audience | Form and query fields | Events and state changes | Display and requests | Validation message |
| API endpoint | Method, path, and caller | Request fields | Processing steps | Response and writes | Error response |
| CLI command | Command name | Arguments, options, and environment variables | Execution order | Output, exit status, and files | Error text and exit status |
| Background job | Schedule or host registration | Parameters and target selection | Per-item work and transaction scope | Written records and logs | Stop and retry conditions |
| Event consumer | Queue, topic or channel subscription | Message fields | Per-message processing and transaction scope | Writes, republished events and acknowledgement | Retry or discard conditions |
| Library call | Public entry and callers | Arguments | Processing rules | Returned values and side effects | Exceptions |
| App view | Opening action | Accepted items | Events | Display and writes | Error messages |

Prefer the example for the kind you are tracing. These paths are relative to the LORE checkout or package root. Each body has a matching ledger.

| Kind | Doc type | Body | Ledger |
| --- | --- | --- | --- |
| API endpoint | `component` | `profiles/generic/example.md` | `profiles/generic/example.ledger.json` |
| CLI command | `component` | `profiles/generic/cli-example.md` | `profiles/generic/cli-example.ledger.json` |
| Shared library function | `routine` | `profiles/generic/routine-example.md` | `profiles/generic/routine-example.ledger.json` |

Use the template returned by `docs_checklist` when none of these examples matches the target kind.

## Overview and shared doc types

1. Include **공통 구성요소**, **설정 방식**, and **코드 규칙** only when they apply. Use **코드 규칙** for named value sets such as states and error codes, not coding conventions. Leave the overview's **문서** column for wiki export.
2. Read the manifest scan in **외부 라이브러리**. The scan reads declared dependencies from .NET, Node, Maven, Python, Rust, and Go manifests. Go rows use the last module-name segment before a major-version suffix. Keep declared version ranges. Check unmatched declarations in the manifest and mark unconfirmed versions with `(확인 필요)`.
3. Use `docs_checklist({project, type: "columns", key: "<db>/common-columns", module: "_"})` for columns with the same meaning across tables in one database.
4. Use `docs_checklist({project, type: "connection", key: "<kind>/<name>", module: "_"})` for a connection.
5. Record setting names or source identifiers instead of addresses, connection values, or credentials.
6. Name each connection operation with a plain Korean phrase such as `승인 요청 보내기`. Use it unchanged in every table and after `#` in `ledger.links`, for example `api/approval#승인 요청 보내기`. Put source identifiers in evidence, not in the operation name.
7. Keep only the opening sentence under **사용처**. Wiki export fills the list from links.
8. Link fields or columns to `code_group` nodes by group ID after recording the code master with `docs_codes_put({project, content})`.
9. Replace `{name}` with a human-readable title that does not repeat `{key}`. Use `프로젝트 개요` for the overview when the display name duplicates the project ID. Set `--customer` only when the source identifies an actual customer, not from a product or folder name.
10. Record the build and deployment definitions separately in **빌드·배포**. When checking the relevant definitions finds no deployment setup, record a negative finding with the searched scope. Leave deployment unconfirmed when the necessary files are outside that scope.

## Evidence types

| Type | What to cite |
| --- | --- |
| `entry` | Route, callback registration, or declared entry function |
| `input` | Input declaration, parser, or request schema |
| `data_flow` | Input transformation, state change, or mapping to the result |
| `output` | Returned value, emitted record, or write statement |
| `error` | Rejection condition and caller-visible response |
| `project_purpose` | Entry point or declaration that shows who starts the program and for what |
| `project_manifest` | Declared runtime, project reference, or shared module |
| `concept_source` | Source declaration or implementation that establishes a scoped concept map value |
| `config_loader` | Setting declaration and code that reads it |
| `module_map` | Registered module code and its source location |
| `library_snapshot` | Manifest scan ID and the manifest it read |
| `build_definition` | Build output or deployment task definition |
| `call_site` | Source that shows the operation, its input, or its result |
| `source` | Declaration, binding, or shared usage that establishes the claim |
