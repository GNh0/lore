---
name: lore
description: Use before writing or updating a LORE operating doc, and when changing a component (screen, routine, API, batch) of a LORE-registered project — "문서 만들어줘", "문서화해줘", "이력 남겨줘", "프로젝트 개요 써줘", "전체 화면 문서화". Not for changing LORE's own code or for answers that record nothing.
metadata:
  version: 2.9.2
---

# LORE

Reply to the user in Korean. Write doc bodies in Korean, in the tone of the profile's template and example.
LORE keeps three records per component: a doc for maintainers, a ledger with the evidence for each claim, and a history entry for each real change.
Call the `docs_*` tools as listed here. Run `lore <command>` in a shell only where a step names it.

## Always

1. Resolve the target first: `docs_resolve_project({cwd})`, then `docs_resolve_key({cwd, file})`. Pass the returned project ID (`project.id`), `type`, `key` and `module` to every later call. When either call fails, show the user the candidates in the error and stop.
   - Decide the target's kind before `docs_resolve_key`: read its registration point and use the [kind table](references/analysis.md#kinds). The kind sets the doc type, the unit that becomes one doc and the trace order. Pass that doc type as `type` to `docs_resolve_key`; it also settles a file that rules of two types match.
   - The overview, a connection doc and a common-columns doc have no source file to resolve. Call `docs_resolve_project` only, and take `type`, `key` and `module` from [project](references/project.md) or [links](references/links.md). A routine whose body is only an input: `type: "routine"`, `key` the routine name, `module: "_"`.
   - When one file holds several documented units (routes, functions, scripts), add `member`, spelled per the [notation table](references/analysis.md#key-and-member-notation). Add `type: "routine"` for a unit that meets the routine rule under [New doc](#new-doc). When the error says two files share a key, call again with `member` or `key` instead of stopping. Before the first doc of a project, decide the tree setting per [project settings](references/project.md#project-settings): it changes keys.
2. The doc body holds only facts a maintainer acts on. Leave out notes about the capture, the analysis, and what was not checked.
3. End each uncertain claim with the literal marker from `docs_checklist` `markers`: `(추정)` for `inferred`, `(확인 필요)` for `unknown`, `(실행 확인 필요)` for `needs_runtime`. An `observed` claim has no marker.
   - Write the follow-up action of an `unknown` or `needs_runtime` finding in its ledger `open` field. An `inferred` finding needs `reason`, not `open`: see [ledger](references/ledger.md#findings).
4. Gate every save on `docs_check` `ok`. Fix every `error` rule. A `warning` is a hint: rewrite only a sentence that reads badly, and never move prose into a table, split related facts or rename a number to clear it.
5. Record history only for real component work. A first write, a typo, a number, a capture or an evidence fix is a doc version without `history_id`.
6. Cite a credential-bearing setting by name only. Never put a connection string, password, token or address in a body, ledger, history entry or capture.
7. Never write to a project database. Read schema metadata, code-master rows and aggregates only.
8. Record a column's label and code meanings as this component uses them. Never copy them from another doc.

## Pick the flow

| The request | Flow | Read before starting |
|---|---|---|
| Document a component that has no doc | [New doc](#new-doc) | [analysis](references/analysis.md), [contract](references/contract.md), [ledger](references/ledger.md) |
| Change a component's code; reflect a change someone made; answer a `(확인 필요)` | [Change work](#change-work) | [ledger](references/ledger.md) for `ledger_patch` |
| Project overview, wiki home, concept map | [project](references/project.md) | — |
| DB schema, code master, connection docs, field ↔ routine ↔ column links | [links](references/links.md) | — |
| Attach or replace view images | [captures](references/captures.md) | — |
| Many components at once ("전체", a module, a folder, an overview with a list of components) | [Full-scope run](#full-scope-run) | — |

## New doc

1. Call `docs_checklist({project, type, key, module, include: ["guide", "example", "template"]})`. For a component with several views (tabs, steps, modes), add `view_names`, and `common_toolbar: true` when the views share a toolbar. A doc type without views rejects `view_names` with an error: call again without it and write that component as one doc. When `exists` is true, update the doc with [Change work](#change-work) steps 6–8 as a doc-only fix.
2. Call `docs_ledger_get({project, key, type, module, scope_only: true, cwd, files, inputs})` with the files you will read and each body that is not a project file as `{name, content}`. Copy the returned `scope` into the ledger. When the analysis opens a file that this call did not list, repeat the call with the complete list before step 5 and use the new `scope`.
3. Analyze per [analysis](references/analysis.md) and extract every item of the [contract](references/contract.md). Answer each `sections[].question` with the evidence types in its `needs`.
   - Read a language note only when the project's manifests or sources show that language: [csharp](references/lang/csharp.md), [powerbuilder](references/lang/powerbuilder.md), [python](references/lang/python.md), [js-ts](references/lang/js-ts.md), [java](references/lang/java.md), [go](references/lang/go.md), [rust](references/lang/rust.md), [sql](references/lang/sql.md), [declarations](references/lang/declarations.md).
4. Use the project's [terms](references/project.md#terms) for domain words, and store new ones first. Write the body from `template`. Imitate the form of `example` and of its ledger in `example_ledger`, never their facts. When `example_warning` says the doc type has no example, follow the template alone. Keep the template's **변경 이력** line and fill in today's date.
5. Build the ledger per [ledger](references/ledger.md): `findings`, `checklist`, then `columns` and `links` for the data the component reads or writes.
6. Call `docs_check({project, key, type, module, content, ledger})`. Repeat until `ok` is true. Read the `ledger_status` rule for sections that still lack evidence.
7. Call `docs_save({project, type, key, module, content, ledger, initial: true})`. Keep the returned `version` and `hash`.
8. When images exist, attach them per [captures](references/captures.md).
9. Run the [review loop](#review-loop) on the saved doc.

A routine is a unit that documented components call by name, with named inputs and outputs: a DB procedure, a server handler, a shared function.

- Write a `routine` doc when two or more components call the unit, or when its body is not a project file. Describe any other called unit inside the calling component's doc.
- A unit started from outside (a person, a schedule, the network, a public API) is a component, not a routine. A unit that fits both follows [doc units](references/analysis.md#doc-units) rule 6.
- A routine doc uses `type: "routine"` and the routine's source identifier as `key`. Write a route such as `POST /orders` in the first section, never in the key.
- Pass a body that is not a project file through `inputs` with `name` equal to the routine name. For a database procedure, read its definition through the read-only database tool you have and pass it this way; without access, record that with `(확인 필요)`.

## Review loop

Review the stored copy against the source, not your memory of writing it. At most two rounds.

1. Call `docs_get` and `docs_ledger_get` for the doc.
2. Re-open the cited source places and check, in this order:
   1. Every error path of contract item 11: timeouts, size and count limits, panics, catch-all handlers, a dependency's error codes.
   2. Links: the ledger holds a link for each related doc and connection. A caller without its own doc links to the doc that describes it.
   3. Each fact rests on code or a declaration, never on a README, a comment or a name alone.
   4. Body marker, finding class and links agree: no link saved as fact under a `(추정)` sentence, and no marker on a fact the wiring confirms.
   5. Every identifier in a body or evidence exists in the source as written.
   6. Boundaries and counts: `<` against `<=`, the n-th use against after n uses, reserved sizes.
   7. Input rows and error rows follow the [contract](references/contract.md#input-rows).
   8. Every column a write fills has a `param`→`column` link, including values the unit sets itself (IDs, fixed codes, timestamps), and every value it reads and shows has a `column`→`result` link, so **저장 매핑** and **조회 매핑** are complete. A filter or lookup key is not a write.
   9. Domain words match the project's terms.
   10. No meta sentence and no template text is left.
   11. Read each `shared_sentences`, `code_condition` and `repeated_action` warning of `docs_check`. Rewrite a row or sentence only when it does not come from this component's own source; never reword one only to silence a warning.
3. Fix what is wrong as a doc-only fix: `docs_check`, then `docs_save` with `base_hash` and `ledger_patch`.
4. Run a second round only when the first changed something. Then stop and report what is left open.

Never change `type`, `key` or `module` in the loop, and never register modules in it; they come from `docs_resolve_key`. Never split a bullet or reword a sentence only to clear a warning.

## Change work

1. Resolve the target, then call `docs_checklist({project, type, key, module})`. Read `exists` and `current`. `docs_brief` and `docs_get` fail when no doc exists.
2. When `exists` is true, call `docs_brief` and read `history_since_update`. When it is above 0, call `docs_history_list({project, target: key, type, limit})` and read what others changed.
3. Do the requested work.
4. Call `docs_history_add({project, kind, what, why, targets: [{type, key, module}], files, before, after})` once per real change, even when no doc exists. `kind` is `추가`, `수정`, `버그` or `삭제`. Each `targets[].type` is an entry of the profile's `history_target_types`: a doc type, or a target without a doc such as `table` or `library`. `lore profile show <id>` prints the list. The response gives `hist_no`, `history_id` and `suggestions`.
5. When `exists` is false, report the history number and stop. When `suggestions` names the target, propose writing its doc.
6. Call `docs_ledger_get({project, key, type, module, cwd, files, inputs})` with the current files and input bodies. Re-read only the findings with `reusable: false`.
7. Call `docs_get` for the latest `content` and `hash`. Edit only the changed sections, in the project's [terms](references/project.md#terms). Add a line containing `이력 #<hist_no>` to **변경 이력**.
8. Call `docs_check({project, key, type, module, content})`, then `docs_save({project, type, key, module, content, base_hash, ledger_patch, history_id})`. `hist_no` goes in the body; `history_id` goes to `docs_save`. `docs_save` checks the patch against the body: fix what it rejects and save again. Then run the [review loop](#review-loop) on the saved doc.

Steps 6–8 also cover these cases:

| Case | What changes |
|---|---|
| Doc-only fix: typo, number, capture, evidence | Send no `history_id` and add no **변경 이력** line. Send `ledger_patch` only when a finding, a column or a link changed. |
| Someone changed the code without a history entry | Update the doc as a doc-only fix. Tell the user which files changed. Do not record their change as your work. |
| Others recorded history after the last doc version | Reflect each entry. Add one **변경 이력** line per `이력 #n`. Send the newest entry's `history_id`. |
| The user answers a `(확인 필요)` | Doc-only fix. Turn the finding into `observed` with `human` evidence per [ledger](references/ledger.md#answers-from-people) and remove the marker. |

## Full-scope run

1. The user chooses the scope: the whole project, modules, a folder or a list. When the request names none, ask once.
2. Work in this order: the project overview per [project](references/project.md), the connection and database steps in the [order](references/links.md#order) of links, then components.
3. List the targets in scope from the registration points per [doc units](references/analysis.md#doc-units) rule 8, and call `docs_resolve_key` for each. Drop targets that resolve to no key and report them at the end.
4. Call `docs_list({project, stale: <root from docs_resolve_project>})`. Skip a component whose doc exists with `stale: false`. `stale` compares files only: check a doc whose evidence is input text with `docs_ledger_get` and `inputs`.
5. Run [New doc](#new-doc) for each component without a doc and [Change work](#change-work) steps 6–8 for each stale doc. Save one doc before starting the next. Read each component's source and write its body yourself: a script may extract facts (a grid or data control's declared columns, a list of messages), but never write sentences, rows or titles that several components share. After the last doc, run the [review loop](#review-loop) once more over the connection docs, whose **사용처** depends on every component. Then run `lore export --project <id> --wiki <folder>` and settle every `schema_pending` row per [schema import](references/links.md#schema-import) step 5.
6. To resume after an interruption, repeat step 4. The stored docs are the progress record.

## Report

```
결론: <됐다 / 일부 / 안 됐다>
대상: <project> · <type> · <module>/<key>
이력: #<hist_no> <what> | 없음(문서만 수정)
문서: v<version> · <완료 / 부분 / 미완 / 근거없음> · 확인 필요 <open_count>건
사본: <완료: 경로> | <대기: 사유>
확인 필요: <남은 결론마다 무엇을 어디서 확인하면 되는지 한 줄>
```

A full-scope run reports one row per component (`키 | 결과 | 상태 | 확인 필요`), then the skipped and failed targets with reasons.

## Before you report

- The saved body passed `docs_check` with `ok: true`, and the review loop ran.
- Every marker in the body has a ledger finding, and every open finding has a marker.
- Real work has one history entry. A doc-only update has none.
- A copy in `대기` is reported as a pending copy, not as a failed save. Run `lore export --project <id>` to rebuild copies.
- When `docs_save` reports that the body was kept under `pending/`, give the user the file name and `lore pending retry <file>`.
