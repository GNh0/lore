---
name: lore
description: Use before writing or updating a LORE operating doc, and when changing a component (screen, routine, API, batch) of a LORE-registered project — "문서 만들어줘", "문서화해줘", "이력 남겨줘", "프로젝트 개요 써줘", "전체 화면 문서화". Not for changing LORE's own code or for answers that record nothing.
metadata:
  version: 3.2.0
---

# LORE

Reply to the user in Korean. Write doc bodies in Korean, in the tone of the profile's template and example.
LORE keeps three records per component: a doc for maintainers, a ledger with the evidence for each claim, and a history entry for each real change.
Call the `docs_*` tools as listed here. The LORE server never opens project files, wherever it runs: you read the source and send what [source](#source) lists.

## Always

1. Resolve the target first: find the project per [source](#source), then call `docs_resolve_key` with the same `marker` or `project`. Pass the returned `project`, `type`, `key` and `module` to every later call. When either call fails, show the user the candidates and stop.
   - Decide the target's kind before `docs_resolve_key`: read its registration point and use the [kind table](references/analysis.md#kinds). The kind sets the doc type, the unit that becomes one doc and the trace order. Pass that doc type as `type` to `docs_resolve_key`; it also settles a file that rules of two types match.
   - The overview, a connection doc and a common-columns doc have no source file to resolve. Call `docs_project_get` only, and take `type`, `key` and `module` from [project](references/project.md) or [links](references/links.md). A routine whose body is only an input: `type: "routine"`, `key` the routine name, `module: "_"`.
   - When one file holds several documented units (routes, functions, scripts), add `member`, spelled per the [notation table](references/analysis.md#key-and-member-notation). Add `type: "routine"` for a unit that meets the routine rule under [New doc](#new-doc). When the error says two files share a key, call again with `member` or `key` instead of stopping. Before the first doc of a project, decide the tree setting per [project settings](references/project.md#project-settings): it changes keys.
2. The doc body holds only facts a maintainer acts on. Leave out notes about the capture, the analysis, and what was not checked.
3. End each uncertain claim with the literal marker from `docs_checklist` `markers`, and give its finding what the [finding classes](references/analysis.md#finding-classes) table names. An `observed` claim has no marker.
4. Gate every save on `docs_check` `ok`. Fix every `error` rule. A `warning` is a hint: rewrite only a sentence that reads badly, and never move prose into a table, split related facts or rename a number to clear it.
5. Record history only for real component work. A first write, a typo, a number, a capture or an evidence fix is a doc version without `history_id`.
6. Cite a credential-bearing setting by name only. Never put a connection string, password, token or address in a body, ledger, history entry or capture, and never print one: select the keys, columns or rows you need before a command shows a settings, seed or data file. A hidden value keeps its meaning: a stored secret is a secret value, not a setting name.
7. Never write to a project database. Read schema metadata, code-master rows and aggregates only.
8. Record a column's label and each code value's meaning as this component uses them: what it does when it sets or tests the value. Never copy them from another doc or guess them from a name.

## Source

The server gets project files only as you send them, on this machine or another one. Once per session, call `docs_project_get` with the contents of `.lore.json` at the source root as `marker`. Without that file, call `docs_project_get({})` and pass the ID the user picks from `candidates` as `project`. Every later call takes the same `marker` or `project`. Its reply holds the profile's doc types, routes, `history_target_types` and `dependency_files`.

Paths are relative to the source root, with `/`.

| Call | Send |
|---|---|
| `docs_resolve_key` | `file`, and `manifests`: `{path, content}` for each `package.json`, `*.csproj`, `*.vbproj`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `pom.xml`, `build.gradle` and `build.gradle.kts` in the folders between the root and the file. When the reply has `collisions: "not_checked"`, list the project files that match `collision_globs` and call again with them as `paths`. |
| `docs_ledger_get` | `hashes`: one `{path, hash}` per file, the hash the SHA-256 of the file bytes (`sha256sum`, or `Get-FileHash -Algorithm SHA256` in PowerShell). |
| `docs_list` | `hashes: []`, then again with a hash for each path in `unhashed`, and the paths that no longer exist as `missing`. |
| `docs_libs_put` | `manifests`: path and contents of each project file that matches `dependency_files`. |

A body that is not a project file, such as a database routine, goes through `inputs` as `{name, content}`. Never send a whole source tree: send only the files a row above names.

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
2. Call `docs_ledger_get({project, key, type, module, scope_only: true, hashes, inputs})` with the files you will read and each body that is not a project file. Copy the returned `scope` into the ledger. When the analysis opens a file that this call did not list, repeat the call with the complete list before step 5 and use the new `scope`.
3. Analyze per [analysis](references/analysis.md) and extract every item of the [contract](references/contract.md). Answer each `sections[].question` with the evidence types in its `needs`.
   - Read a language note only when the project's manifests or sources show that language: [csharp](references/lang/csharp.md), [powerbuilder](references/lang/powerbuilder.md), [python](references/lang/python.md), [js-ts](references/lang/js-ts.md), [java](references/lang/java.md), [go](references/lang/go.md), [rust](references/lang/rust.md), [sql](references/lang/sql.md), [declarations](references/lang/declarations.md).
4. Use the project's [terms](references/project.md#terms) for domain words, and store new ones first. Write the body from `template`. Imitate the form of `example` and of its ledger in `example_ledger`, never their facts. When `example_warning` says the doc type has no example, follow the template alone. Keep the template's **변경 이력** line and fill in today's date.
5. Build the ledger per [ledger](references/ledger.md): `findings`, then `columns` and `links` for the data the component reads or writes.
6. Call `docs_check({project, key, type, module, content, ledger})`. Repeat until `ok` is true. Read the `ledger_status` rule for sections that still lack evidence.
7. Call `docs_save({project, type, key, module, content, ledger, initial: true})`. Keep the returned `version` and `hash`.
8. When images exist, attach them per [captures](references/captures.md).
9. Run the [review loop](#review-loop) on the saved doc.

A routine is a unit that documented components call by name, with named inputs and outputs: a DB procedure, a server handler, a shared function.

- Write a `routine` doc only as [doc units](references/analysis.md#doc-units) rule 3 says. Describe any other called unit inside the calling component's doc.
- A unit started from outside (a person, a schedule, the network, a public API) is a component, not a routine. A unit that fits both follows [doc units](references/analysis.md#doc-units) rule 6.
- A routine doc uses `type: "routine"` and the routine's source identifier as `key`. Write a route such as `POST /orders` in the first section, never in the key.
- Pass a body that is not a project file through `inputs` with `name` equal to the routine name. For a database procedure, read its definition through the read-only database tool you have and pass it this way; without access, record that with `(확인 필요)`.

## Review loop

Review the stored copy against the source, not your memory of writing it. At most two rounds.

1. Call `docs_get` and `docs_ledger_get` for the doc.
2. Re-open the cited source places and check, in this order:
   1. Every error path of contract item 11: timeouts, size and count limits, panics, catch-all handlers, a dependency's error codes. Trace each row per [error rows](references/contract.md#error-rows): this unit's path reaches it, and it says what stays written.
   2. Links: the ledger holds a link for each related doc and connection. A caller without its own doc links to the doc that describes it. Each `operation` link names the unit whose body makes that call, and each read, write, log and send in the body names the callee that carries it.
   3. Each fact rests on code or a declaration, never on a README, a comment or a name alone.
   4. Body marker, finding class and links agree: no link saved as fact under a `(추정)` sentence. Remove an inference marker only when you have read the binding it stood for. Keep `unknown` and `needs_runtime` markers until their stated check is answered.
   5. Every identifier in a body or evidence exists in the source as written.
   6. Boundaries and counts: `<` against `<=`, the n-th use against after n uses, reserved sizes, rounding to n places against at the n-th, a timer's first run. For each "항상", "만" and "즉시", look for one path that breaks it.
   7. Input rows and error rows follow the [contract](references/contract.md#input-rows).
   8. Every table the unit reads or writes has its `*` entry. Every column a write fills has a `param`→`column` link, including values the unit sets itself (IDs, fixed codes, timestamps), and every value it reads and shows has a `column`→`result` link, so **저장 매핑** and **조회 매핑** are complete. A filter or lookup key is not a write.
   9. Every stored code value (a value of a DB column) the unit sets or tests has a `values` entry, with the meaning this unit gives it.
   10. Domain words match the project's terms. No meta sentence and no template text is left.
   11. Read each `shared_sentences`, `code_condition` and `repeated_action` warning of `docs_check`. Rewrite a row or sentence only when it does not come from this component's own source.
3. Fix what is wrong as a doc-only fix. Edit the content `docs_get` returned. Check it with the object under `ledger` of the `docs_ledger_get` reply, minus `ledger.open` and each finding's `reusable` (keep each finding's own `open`): `docs_check({project, key, type, module, content, ledger})`. Save the checked content with `docs_save`, `base_hash` set to the `hash` of `docs_get`. A body-only edit sends no `ledger_patch`; a deleted column or link needs the full `ledger`; any other ledger change is a `ledger_patch`.
4. Run a second round only when the first changed something. Then stop and report what is left open.

Never change `type`, `key` or `module` in the loop, and never register modules in it; they come from `docs_resolve_key`.

## Change work

1. Resolve the target, then call `docs_checklist({project, type, key, module})`. Read `exists` and `current`. `docs_brief` and `docs_get` fail when no doc exists.
2. When `exists` is true, call `docs_brief` and read `history_since_update`. When it is above 0, call `docs_history_list({project, target: key, type, limit})` and read what others changed.
3. Do the requested work.
4. Call `docs_history_add({project, kind, what, why, targets: [{type, key, module}], files, before, after})` once per real change, even when no doc exists. `kind` is `추가`, `수정`, `버그` or `삭제`. Each `targets[].type` is an entry of `history_target_types` from `docs_project_get`: a doc type, or a target without a doc such as `table` or `library`. The response gives `hist_no`, `history_id` and `suggestions`.
5. When `exists` is false, report the history number and stop. When `suggestions` names the target, propose writing its doc.
6. Call `docs_ledger_get({project, key, type, module, hashes, inputs})` with the current files and input bodies. Re-read only the findings with `reusable: false`.
7. Call `docs_get` for the latest `content` and `hash`. Edit only the changed sections, in the project's [terms](references/project.md#terms). Add a line containing `이력 #<hist_no>` to **변경 이력**.
8. Call `docs_check({project, key, type, module, content})`, then `docs_save({project, type, key, module, content, base_hash, ledger_patch, history_id})`. `hist_no` goes in the body; `history_id` goes to `docs_save`, and so does `title` when you changed the H1. `docs_save` checks the patch against the body: fix what it rejects and save again. Then run the [review loop](#review-loop) on the saved doc.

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
4. Call `docs_list` with `hashes` and `missing` per [source](#source). Skip a component whose doc exists with `stale: false`. `stale` compares files only: check a doc whose evidence is input text with `docs_ledger_get` and `inputs`.
5. Run [New doc](#new-doc) for each component without a doc and [Change work](#change-work) steps 6–8 for each stale doc. Save one doc before starting the next. Read each component's source and write its body yourself: a script may extract facts (a grid or data control's declared columns, a list of messages), but never write sentences, rows or titles that several components share. After the last doc, run the [review loop](#review-loop) once more over the connection docs: each operation row and each user an `operation` link names must match one call site, per [connection docs](references/links.md#connection-docs) step 6. Then call `docs_export({project})` and settle every `schema_pending` row per [schema import](references/links.md#schema-import) step 5. Where you can open the wiki, read each **사용처** list against the same call sites.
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
- A copy in `대기` is reported as a pending copy, not as a failed save. Call `docs_export({project})` to rebuild copies.
- When `docs_save` reports that the body was kept under `pending/`, give the user the file name and `lore pending retry <file>`, run on the server.
