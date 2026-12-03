# Processing contract

What to extract from every unit, so every host writes the same facts. Read this at [New doc](../SKILL.md#new-doc) step 3, after the kind is decided per [analysis](analysis.md#kinds).

## Reading rules

These apply to every language.

1. Read in this order: manifest, registration point, entry file, declarations (schemas and types).
2. A claim is confirmed only when you read both the declaration and the place that uses it, and the target is exactly one. A matching name alone is a candidate.
3. Comments, strings, prose documents and disabled code (preprocessor, feature and build-tag branches) are not facts. Use a query inside a string only after reading the place that runs it.
4. Type notations, annotations and schema files are declarations. The declared form is confirmed. Whether it is checked at run time is confirmed only after you read the checking code.
5. Write "none" only after reading the whole scope: `negative: true` with `searched`.
6. When one language shows a trap, check the project's other languages for it. Re-assignment of a receiver inside a loop misleads in every language.

## Contract items

Extract each item and write it in the section named here. The table gives the `generic` sections. A stack profile's `guide` maps the items to its own sections.

| # | Extract | Section | Ledger and links |
|---|---|---|---|
| 1 | Start and identity: what starts the unit, its source identifier, its path or command name | 개요 | `entry` evidence |
| 2 | Inputs: the name as the source spells it, format, required or default, where it comes from | 입력, one row per input | `input` evidence, `field`→`param` |
| 3 | Conditions and branches: every condition that changes the path | 동작 | `data_flow` evidence |
| 4 | Calculations and assignments: formulas, rounding, values the unit sets itself | 동작 | `data_flow` evidence, `via` on the link to the column |
| 5 | Value lists: where states, codes and flags are set and compared | 동작, and the overview's **코드 규칙** | `columns[].values`, `field`→`code_group` |
| 6 | Loops: the work per item and the work outside the loop | 동작 | `data_flow` evidence |
| 7 | Reads: target, filter, order and limit | 동작 and the `데이터:` line | `columns` (the `*` entry and the filter columns), `column`→`result` |
| 8 | Writes: target, the columns filled, where each value comes from | 결과 | `columns`, `param`→`column` |
| 9 | Transaction: where it starts, commits and rolls back, and what a failure undoes | 동작 | `inferred` when you read only a declaration |
| 10 | Outputs: return slots, status with body, events, files, exit code, display | 결과, one row per result and condition | `output` evidence, `result`→`field` |
| 11 | Errors: the condition, how it is passed (exception, error return, status code, exit code, message), what the caller sees, cleanup | 제한 및 오류, the **상황** table | one finding per `row`, `error` evidence |
| 12 | Outside calls: documented routines and connection operations | 동작 | `operation` links, `param` links |
| 13 | Settings and environment: names only | 입력 or 개발 참고; a connection doc's **확인 방법** | `input` or `config_loader` evidence |
| 14 | Gaps: a body you could not read, a call you could not resolve | The end of the sentence it affects, as a marker | `open`, `scope.not_read` |

- Items 1, 2, 10, 11 and 14 are required for every kind.
- Item 6 is required for kinds 4, 5 and 13. Item 9 is required for kinds 2–5 and 13, and for any unit that writes.
- When a required item does not apply, write "없음" with a `negative` finding.
- Keep the table headers of the profile's `template` for **입력**, **결과** and **상황**. Write one input per row and never join several names in one row. Write the **필수** value as `예` or `아니요`.

## Input rows

An input row is something the unit itself reads from outside. Name it as the source spells it, in this order of preference: the property, binding or request field that holds the value, then the message key, then the element id. Never name a row after a local variable. Standard input is `stdin`; a nested field is `parent/child`, one row each.

| Kind | Rows, in this order |
|---|---|
| Page, native window, screen (1, 7, 8) | Route and query parameters, each control or form field a person fills, then cookie and session names the unit reads |
| Shared UI (11) | Properties, then the form fields it owns |
| Client state (10) | The arguments of each action |
| Endpoint, action, job, consumer, CLI (2–6) | The request fields, message fields, arguments, options and environment names the unit reads, then the caller identity it checks |
| Library public API (9) | The call's parameters, then constructor and settings inputs |
| Routine (13, 14) | Parameters |

- Never write a display-only item, a derived value or a button as an input. A button is an action under **동작** (or the profile's action section).
- A header or field the unit never reads gets no row.
- What a helper with no doc of its own reads for this unit (a cookie, a session value, a setting) is this unit's input.
- An option only tests inject (a clock, a replacement for a process call) goes under **동작**, not **입력**.
- Name the caller-identity row by the source parameter (`actor`). A field only a dispatcher reads to pick the unit belongs in **개요**.
- When the unit reads nothing from outside, write one sentence, "없음", instead of the table.

## Error rows

A **상황** row is one condition and what the caller sees.

- Write only conditions the code has: a check, a `throw` or an error return you read, or a call that can fail and is not caught. Never add a row for a failure you imagine.
- Write the condition in the words of the person or caller who meets it (`결재선이 비어 있음`), never as code (`pb_ok.clicked · ll_row = 0`). Put the event or check in the ledger `where`.
- Write the status, exit code or exception the caller receives, and the message text exactly as the source spells it. A message built from pieces: write the fixed text and put each variable part as `<…>`.
- Write in **조치** what fixes that condition. A yes/no confirmation is an action under **동작**, not an error row.
- Never join conditions that give different results with "또는". Conditions with the same result and message share a row.
- An error raised inside a unit that has its own doc: one row that names that doc, not its error list.
- An error of another unit (a constructor, a registration call) belongs to that unit's doc, not to this one.
- A unit that raises and passes on nothing gets one row: "없음", with a `negative` finding.
- An injected dependency or a helper with no doc: one row per caller-visible result. Codes that give the same result share a row and are listed in it. When another doc holds the code table, one row names that doc.
- A boundary result (an empty list, no rows found) is a **결과** row, not an error.
- A catch-all handler is one row, "그 밖의 예외", with what the caller receives.
- An uncaught database or framework failure is one row (inside the transaction and outside it when they differ), not one per call.
- A library's own default behavior (its default message, NULL ordering, dropping unknown keys) is an `inferred` finding on the sentence it affects, not a row.
- Errors at a stage several commands share on one route (authentication, framing, parsing) go in each command's table.
- In a doc with views, write an error row under the view whose control raises it; only rows three or more views share go in the shared section.
- A row whose only result is "check by running it" is not an error row. Put the open question on the sentence it affects with `(실행 확인 필요)`.

## Confirmed or candidate

| What you read | Finding |
|---|---|
| The declaration and the place that uses it, with one target | `observed` |
| The whole scope, and the thing is absent | `observed` with `negative: true` and `searched` |
| A matching name only; a call through an interface, a virtual member, a callback, a decorator, injection or an overload | `inferred` with `reason`: the one step you could not resolve |
| A dynamic target, reflection, a body you could not read, a setting outside the repository, a state only a document claims (deployed, switched off) | `unknown` with `open`, and the scope in `not_read` |
| Something only a run shows: order, the actual call target, cache contents, browser behavior | `needs_runtime` with `open` |

Never write a candidate or an unknown without its marker. A wrong confirmation is worse than an open finding.
