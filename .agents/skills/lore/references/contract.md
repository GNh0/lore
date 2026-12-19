# Processing contract

## Reading rules

1. For each [kind](analysis.md#kinds), read manifest → registration → entry file → declarations (types/schemas) → kind trace.
2. Check traps across languages (e.g. loop receiver reassignment).

## Confirmed or candidate

Name the unread step. Use checklist markers at claim ends; see [findings](ledger.md#findings) for evidence.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Declaration + use; registration, binding and body resolve uniquely | observed, no marker | Wiring doesn't prove execution/deployment | Agent |
| Types, annotations, schemas | Confirm declared form; inspect validator for enforcement, executor for query strings | No facts from comments, prose, strings alone or disabled feature/build/preprocessor branches | Agent |
| Absent after full search | observed negative | Not from partial search | Agent |
| Name match or unresolved interface, virtual dispatch, callback, decorator, injection, overload | inferred (추정) | Not a binding | Agent |
| Unreadable body, reflection, dynamic target, external setting or prose-only state | unknown (확인 필요); identify candidates and selector | Don't assume enabled/disabled | Agent |
| Only execution settles order, actual target, cache or browser behavior | needs_runtime (실행 확인 필요) | Run claims require runtime evidence | Agent |
| Option/backend/command | Require shipped selection by entry, config or deployment | Test-only: no input, backend, connection user or remedy; 개발 참고 only to explain encountered branch | Agent |
| Stored, compared or lookup value | Keep whole (`Shop.Payments.CardGateway, Shop.Payments`) | Don't shorten | Agent |
| Limits | Count at comparison after increments; say which you count (tries or retries) | Increment then `tries >= 4`: four tries, three retries | Agent |

## Contract items

Use generic sections below or profile equivalents. Keep template headers. Require 1,2,10,11 for all, 6 for kinds 4/5/13 and 9 for transactional writes; if inapplicable give 없음 with negative evidence.

| # | Section | Extract | Evidence / mapping |
|---|---|---|---|
|1|개요|starter, source ID, path/command|entry|
|2|입력|source name, format, origin, requirement/default per row|input; field→param|
|3|동작|every path-changing condition|data_flow|
|4|동작|formulas, rounding, assignments, generated values|data_flow; via|
|5|동작 + overview 코드 규칙|state/code/flag assignments and comparisons|values; field→code_group|
|6|동작|per-item vs outside loop|data_flow|
|7|동작 + 데이터:|all reads including joins, filters, order, limits|columns; column→result|
|8|결과|targets, filled columns and origins including triggers/cascades|columns; param→column|
|9|동작|start/commit/rollback; undone vs surviving writes/external calls|declaration alone: inferred|
|10|결과|return slots, status/body, events, files, exit, display per result and condition|output; result→field|
|11|제한 및 오류|상황, propagation, caller outcome, cleanup|error per row|
|12|동작|name routine/helper/operation at first effect, including callee filters/secondary effects visible upstream; name registered/started units by source ID too|operation, param|
|13|입력 (own read), 개발 참고 (shared loader switching unit), connection 확인 방법|setting/env name, reader, absence effect; never value|input/config_loader|
|14|affected claim|missing bodies or unresolved calls|marker, not_read; open for checks|

## Input rows

Own external reads only (including headers and inline helpers; exclude layout/shared startup). One per row: actual property/binding/request field over message key over element ID, never local variable. Use `stdin`, `parent/child`.

| Kind | Row order |
|---|---|
|1/7/8|route/query → filled controls/form fields → cookies/session|
|11|properties → owned form fields|
|10|each action's arguments|
|2–6|request/message fields → arguments/options/env → checked caller identity|
|9|parameters → constructor/settings|
|13/14|all declared parameters|

Buttons → 동작. Exclude derived/display-only items; input-mode tables also show displayed fields with mode.
필수: 예 if missing/empty stops loader or path (설명: conditional mode and check time); 아니요 otherwise (설명: default).
No inputs: 없음 instead of table.

## Error rows

1. Trace reachable state → first failing stage (including shared auth/parsing) → caller result → remaining effects → remedy. Require an actual check, throw, error return or uncaught fallible call; exclude impossible or preempted failures.
2. Name caller condition (결재선이 비어 있음); event/check in evidence `where`. Give received status, exit or exception and exact message. Resolve constants/resources; keep fixed parts with `<…>` for variables.
3. Name surviving writes/sends; 변경 없음 only before effects or after proven full rollback. 조치 fixes that cause with source-backed checks/tools only.
4. Follow checklist error section scope (per view or shared).

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Same result and message incl. injected/inline errors | Group and list causes/codes | Separate distinct results | Agent |
| Callee or code table has doc | One row naming doc | Omit unexecuted constructors/registration | Agent |
| Catch-all | One 그 밖의 예외 row with outcome | Group uncaught DB/framework failure, not per call | Agent |
| Confirmation / empty success | 동작 / 결과 | Not errors | Agent |
| Speculative failure / library default / run question | 개발 참고 inference / affected claim inference / runtime marker | No error row | Agent |
| No errors raised or passed | One 없음 row with negative evidence | Keep the table headers the profile requires; the 없음 row is the table's only row | Agent |
