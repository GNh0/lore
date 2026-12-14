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
7. An option, a backend or a command is an operating one only when something shipped sets or selects it: an entry, a settings file, a deployment definition. A branch that only tests switch on is test support: it gives no input row, backend, connection user or **조치**, and a mention under **개발 참고** only when it explains a branch the reader meets.
8. Write a value the code stores, compares or looks up whole, as the source holds it (`Shop.Payments.CardGateway, Shop.Payments`, not `CardGateway`): a shortened form is a different value.
9. Write a count or a limit from the comparison the code makes, after any increment before it: a loop that adds one to `tries` and stops at `tries >= 4` makes four tries, which is three retries. Say which one you count.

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
| 7 | Reads: every target, joined ones too, with filter, order and limit | 동작 and the `데이터:` line | `columns` (the `*` entry and the filter columns), `column`→`result` |
| 8 | Writes: target, the columns filled, where each value comes from; also a write the store adds itself (a trigger, a cascade) | 결과 | `columns`, `param`→`column` |
| 9 | Transaction: where it starts, commits and rolls back, what a failure undoes, and which writes and outside calls fall outside it and stay | 동작 | `inferred` when you read only a declaration |
| 10 | Outputs: return slots, status with body, events, files, exit code, display | 결과, one row per result and condition | `output` evidence, `result`→`field` |
| 11 | Errors: the condition, how it is passed (exception, error return, status code, exit code, message), what the caller sees, cleanup | 제한 및 오류, the **상황** table | one finding per `row`, `error` evidence |
| 12 | Calls that carry an effect: each routine, helper or connection operation, named once by its source identifier where the body first states the effect; a callee's filter or second effect that changes what this unit's caller sees. A unit this one registers or starts (a job, a handler, a window) counts too: name it by its source identifier, not only by the name it is registered under | 동작 | `operation` links, `param` links |
| 13 | Settings and environment: the name, what reads it, and what a missing value does. Never a value | 입력 when this unit's path reads it; 개발 참고 when a shared loader reads it and it switches this unit; a connection doc's **확인 방법** | `input` or `config_loader` evidence |
| 14 | Gaps: a body you could not read, a call you could not resolve | The end of the sentence it affects, as a marker | `open`, `scope.not_read` |

- Items 1, 2, 10 and 11 are required for every kind.
- Item 6 is required for kinds 4, 5 and 13. Item 9 is required when the unit writes to a store that has transactions.
- When a required item does not apply, write "없음" with a `negative` finding.
- Keep the table headers of the profile's `template` for **입력**, **결과** and **상황**. Write one input per row and never join several names in one row.

## Input rows

An input row is something the unit itself reads from outside. Name it as the source spells it, in this order of preference: the property, binding or request field that holds the value, then the message key, then the element id. Never name a row after a local variable. Standard input is `stdin`; a nested field is `parent/child`, one row each.

| Kind | Rows, in this order |
|---|---|
| Page, native window, screen (1, 7, 8) | Route and query parameters, each control or form field a person fills, then cookie and session names the unit reads |
| Shared UI (11) | Properties, then the form fields it owns |
| Client state (10) | The arguments of each action |
| Endpoint, action, job, consumer, CLI (2–6) | The request fields, message fields, arguments, options and environment names the unit reads, then the caller identity it checks |
| Library public API (9) | The call's parameters, then constructor and settings inputs |
| Routine (13, 14) | Every declared parameter |

- Never write a display-only item, a derived value or a button as an input. A button is an action under **동작** (or the profile's action section). A profile table with an input-mode column lists displayed fields too: write the mode there.
- A header, field, cookie, session value or setting gets a row only when this unit's own path reads it, directly or through a helper with no doc of its own. What a layout or the program's shared startup reads is not this unit's input.
- Write **필수** as `예` or `아니요`, from the code that reads the value: `예` when a missing or empty value stops the loader or this path; when only one mode or path needs it, name that mode and when the check runs under **설명**. For `아니요`, write the default under **설명**.
- When the unit reads nothing from outside, write one sentence, "없음", instead of the table.

## Error rows

A **상황** row is one condition and what the caller sees. Trace each row in this unit before writing or copying it: the state that reaches the check, the first stage that fails, what the caller receives, what is already written or sent, and what fixes that cause.

- Write only conditions the code has: a check, a `throw` or an error return you read, or a call that can fail and is not caught. Never add a row for a failure you imagine; a failure you infer from a chain of steps with no check in the code is an `(추정)` sentence under **개발 참고**, not a row.
- Write the condition in the words of the person or caller who meets it (`결재선이 비어 있음`), never as code (`onSave · rows = 0`). Put the event or check in the ledger `where`.
- Write the status, exit code or exception the caller receives, and the message text exactly as the source spells it. A message built from pieces: write the fixed text and put each variable part as `<…>`. A message held in a named error value, constant or resource key declared elsewhere: open the declaration and write its text; the name alone is not the message.
- Write in **조치** (when the template has that column) what fixes that cause, using only checks and tools the source shows. A yes/no confirmation is an action under **동작**, not an error row.
- Never join conditions that give different results with "또는". Conditions with the same result and message share a row that names each cause.
- An error raised inside a unit that has its own doc: one row that names that doc, not its error list. An error of a unit this one does not run (a constructor, a registration call) gets no row.
- Write "변경 없음" only when no effect precedes the failing step or a transaction you read undoes every one. Otherwise name the writes and sends that remain.
- A unit that raises and passes on nothing gets one row: "없음", with a `negative` finding.
- An injected dependency or a helper with no doc: one row per caller-visible result. Codes that give the same result share a row and are listed in it. When another doc holds the code table, one row names that doc.
- A boundary result (an empty list, no rows found) is a **결과** row, not an error.
- A catch-all handler is one row, "그 밖의 예외", with what the caller receives. An uncaught database or framework failure is one row, not one per call.
- A library's own default behavior is an `inferred` finding on the sentence it affects, not a row.
- An error at a shared stage the caller passes through first (authentication, parsing) goes in each unit's table, but only a condition this unit's path can reach: leave out a check its inputs cannot fail and one that an earlier stage always fails first.
- In a doc with views, write each error row in the error section `sections` returns: per view when listed per view, otherwise once in the shared section.
- A row whose only result is "check by running it" is not an error row. Put the open question on the sentence it affects with `(실행 확인 필요)`.

## Confirmed or candidate

| What you read | Finding |
|---|---|
| The declaration and the place that uses it, with one target | `observed` |
| The whole scope, and the thing is absent | `observed` with `negative: true` and `searched` |
| A matching name only; a call through an interface, a virtual member, a callback, a decorator, injection or an overload whose binding you did not read | `inferred` with `reason`: the one step you could not resolve |
| A dynamic target, reflection, a body you could not read, a setting outside the repository, a state only a document claims (deployed, switched off) | `unknown` with `open`, and the scope in `not_read` |
| Something only a run shows: order, the actual call target, cache contents, browser behavior | `needs_runtime` with `open` |

Before marking a claim, name the step you did not read. With none (registration, binding and body all read), it is `observed` whatever construct carries it: that confirms the wiring, not that it ran or is deployed. When data or a setting picks the target at run time, name the candidates and what picks one.
Never write a candidate or an unknown without its marker.
