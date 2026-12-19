# Processing contract

## Reading rules

1. For each [kind](analysis.md#kinds) read manifest → registration → entry file → declarations (types and schemas) → kind trace.
2. Check traps across languages (e.g. loop receiver reassignment).

## Confirmed or candidate

Name any unread step. End each uncertain claim with the literal checklist marker and [record its finding](ledger.md#findings).

| Case | Do | Not / exception |
|---|---|---|
| Declaration and use with one target after reading registration, binding and body | Mark observed without a marker regardless of construct | Never infer execution or deployment from wiring |
| Types, annotations, schemas or embedded queries | Confirm declared form from types, annotations or schemas. Read validator before claiming enforcement and executor before using query text | No facts from comments, prose, strings alone or disabled feature, build or preprocessor branches |
| Absent after full search | Record an observed negative finding | Never infer absence from partial searches |
| Name match alone or unresolved binding through interface, virtual member, callback, decorator, injection or overload | Mark inferred (추정) | Never treat a name as binding |
| Unreadable body, unresolved reflection, dynamic target, setting outside the repository or prose-only state | Mark unknown (확인 필요) and list unread scope in `not_read`. For data or setting selection name candidates and selector | Never assume deployment or activation |
| Only execution settles order, actual target, cache or browser behavior | Mark needs_runtime (실행 확인 필요) | No run claims without `runtime` evidence |
| Option, backend or command | Require selection by shipped entry, configuration or deployment. Mention a test-only branch in 개발 참고 only to explain an encountered path | No test-only input, backend, connection user or remedy |
| Stored, compared or lookup value | Preserve the whole source value (`Shop.Payments.CardGateway, Shop.Payments`) | Never shorten |
| Limits | Count at the comparison after preceding increments. Distinguish attempts from retries: increment then `tries >= 4` means four attempts and three retries | — |

## Contract items

Extract each item into the generic section shown or the profile guide's equivalent. Keep the template's table headers for 입력, 결과 and 상황. Require items 1, 2, 10 and 11 for all units, 6 for [kinds](analysis.md#kinds) 4, 5 and 13, and 9 whenever writing to a transaction-capable store. If a required item does not apply write 없음 with a negative finding.

| # | Section | Extract | Evidence and [mappings](links.md) |
|---|---|---|---|
|1|개요|Identify starter, source identifier and path or command|entry|
|2|입력|Give source name, format, origin and requirement or default per row|input, field→param|
|3|동작|Describe every path-changing condition|data_flow|
|4|동작|Give formulas, rounding, assignments and self-set values|data_flow, `via` on column link|
|5|동작 and overview 코드 규칙|Locate state, code and flag assignments and comparisons|columns[].values, field→code_group|
|6|동작|Separate per-item work from work outside the loop|data_flow|
|7|동작 and 데이터: line|List every read including joins, filters, order and limits|table and filter columns, column→result|
|8|결과|Give write targets, filled columns and origins including trigger and cascade writes|columns, param→column|
|9|동작|Locate transaction start, commit and rollback. Distinguish undone effects from surviving writes and outside calls|Mark declaration alone inferred|
|10|결과|Give return slots, status with body, events, files, exit code and display in one row per result and condition|output, result→field|
|11|제한 및 오류|Give condition, propagation, caller outcome and cleanup in 상황|one finding with error evidence per row|
|12|동작|Name each routine, helper or operation by source identifier once at first effect. Include callee filters and secondary effects visible to callers. Identify registered or started units by source identifier too|operation, param|
|13|입력 for own reads, 개발 참고 for shared loaders changing this unit’s behavior, connection 확인 방법|Name setting or environment variable, reader and effect of absence. Omit values|input or config_loader|
|14|affected claim|Mark missing bodies or unresolved calls|`not_read` and `open` for checks|

## Input rows

Give each outside input read on this unit's path its own row, including headers and reads through helpers without docs. Exclude layout and shared startup reads. Use source spelling: prefer property, binding or request field, then message key, then element ID, never local variables. Write `stdin` for standard input and `parent/child` per nested field.

| [Kind number](analysis.md#kinds) | Row order |
|---|---|
|1, 7, 8|route and query parameters → controls or form fields a person fills → cookie and session names|
|11|properties → owned form fields|
|10|each action's arguments|
|2–6|request and message fields → arguments, options and environment names → checked caller identity|
|9|parameters → constructor and settings inputs|
|13, 14|all declared parameters|

Put buttons in 동작, not inputs. Exclude derived and display-only items except that input-mode tables list displayed fields with their mode.
Set 필수 from reader code. Write 예 if absence or emptiness stops the loader or path. For conditional requirements give mode or path and check time in 설명. If absence and emptiness are allowed write 아니요 and give the default in 설명.
If nothing enters from outside write 없음 instead of a table.

## Error rows

1. Before writing or copying each 상황 row trace reachable state → first failing stage → caller result → remaining effects → remedy. Include shared authentication or parsing failures in each reachable unit. Require a check, throw, error return or uncaught fallible call. Exclude impossible or preempted failures.
2. State the condition in caller terms (결재선이 비어 있음), not code. Put the event or check in evidence `where`. Give received status, exit code or exception and exact message. Open named error, constant or resource declarations. Keep fixed text with `<…>` per variable.
3. Name surviving writes and sends. Write 변경 없음 only before any effects or after verified full rollback. Where present fill 조치 with a fix for that cause using only source-backed checks and tools.
4. Use each view's error section if listed per view, otherwise the shared section once.

| Case | Do | Not / exception |
|---|---|---|
| Same result and message including injected dependencies and helpers without docs | Write one row per distinct outcome and message listing all causes and codes | Never combine distinct results |
| Callee or code table has a doc | Write one row naming the doc instead of copying errors | No rows for units this path never runs, including constructors and registration |
| Catch-all | Write one 그 밖의 예외 row with caller outcome | — |
| Uncaught database or framework failure | Group in one row | No row per call |
| Confirmation or empty success | Put yes-or-no confirmations in 동작 and empty successes in 결과 | No error row |
| Speculation, library default or runtime question | Put chain-based failure inferences in 개발 참고. Mark library defaults inferred and run-only questions needs_runtime on affected claims | No imagined failures or error rows for these cases |
| No errors raised or passed | Keep required table headers and write only one 없음 row with a negative finding | — |
