# MCP tool and CLI command design rules

Follow this when you create or change an MCP tool (`src/mcp/server.ts`) or a CLI command (`src/cli/main.ts`). Principles and layers: [AGENTS.md](../AGENTS.md).
The existing contracts are the tools registered in `src/mcp/server.ts` and the help text in `src/cli/main.ts`. [design.md §8 and §17](design.md) describe them for people. How an agent uses them is in the product skill, `.agents/skills/lore/`.

## 1. Decide first whether to add

- **Start from the question.** Write, in one sentence, the question an analyst or worker asks. Examples: "How many findings in the OrderForm doc are still open?", "Which docs cite createOrder as evidence?"
- **Check existing contracts first.** When a tool already answers the question, widen its input or response fields. Add a new tool only when the result's nature or permission (read, write, settings change) differs.
- Do not build anything listed under **만들지 않는 것** in [roadmap.md](roadmap.md). An item under **아직 만들지 않은 것** needs its design written into `design.md` in the same change.
- When MCP and CLI do the same job, both call one core function. The adapter owns only input validation and output format.

## 2. Names

- MCP tools: snake_case `docs_<target>[_<action>]`, or `docs_resolve_<target>` for a tool that resolves an identifier. Examples: `docs_brief`, `docs_history_add`, `docs_ledger_get`, `docs_resolve_key`.
- A read ends in `_get` or `_list`, or is a bare noun (`docs_brief`, `docs_checklist`, `docs_check`). A write ends in the action it performs: `_add`, `_save`, `_put`, `_scan`. Never mix read and write modes in one tool.
- CLI commands: `lore <noun> [verb]`. Examples: `lore history`, `lore profile add`, `lore pending retry`.
- The agent-facing description is one English sentence that says what the tool reads or writes. No stack terms and no other tool names.

## 3. Input

- Define input with zod `strictObject` and reject unknown fields. Reuse the shared pieces (`segment`, `text`, `docKey`, `locatorShape`, `saveSchema`, `historySchema`).
- Take target identifiers (`project`, `type`, `key`, `module`) explicitly. Never guess the project. When it is unclear, return an error with candidates.
- Accept no ignored options. Set a default only when the behavior is clear.
- Write tools take guard values from the input: the conflict guard (`base_hash`) and the history link (`history_id`).
- MCP tools take no folder and read no source path: the agent sends project-relative paths, hashes (SHA-256 of the raw bytes) and contents, wherever the server runs. The one source read is the CLI library scan: it reads profile-matched dependency manifests and local DLL version metadata from a folder the user names.
- CLI adapters read the files the user names for an explicit import, check or put: Markdown, capture JSON, images, schema JSON, code-master JSON.
- Never make the core interpret program source or connect to a project DB.

## 4. Response

- **Minimal response plus needed evidence.** Return the fields that answer the question, the target identity (project, type, key, version), the status and the open count (`open_count`). Give each finding its evidence or where to find it.
- Do not return a full body or a whole ledger by default. Split them: summary `docs_brief` (40-line cap), full body `docs_get`, ledger `docs_ledger_get` with `sections`. Make large optional parts opt-in, as `docs_checklist` does with `include`.
- A save response does not echo the body or ledger that was sent.
- Keep the observed / inferred / unknown split and the section status (`answered`, `partial`, `unresolved`) in the response. Never turn an unchecked scope into "none".
- Return partial success as success and show what remains. Example: store save succeeded and the copy failed → success with copy status `대기`.
- No secrets in a response.
- Set a limit only for a real format, store or resource constraint. When you truncate, say so in the response.

## 5. Errors

- Write errors in Korean. Say what is wrong, where, and what to do next.
- "Where" is the section and row for a doc or ledger rule, the line for a body rule, and the field path for an input or secret rule. Guard errors follow `fail(section, reason, row)` in `src/core/guard.ts`.
- Never print a secret value. Name the field path or line that holds it.
- Add a short next step. Examples: "docs_get으로 최신 본문을 다시 읽으세요", "의도한 축소라면 shrink_ok: true를 지정하세요".
- Throw an expected failure as `LoreError`. MCP returns `isError: true` with the text `LORE 오류: …`. The CLI exits with a non-zero code.
- Report every rejection reason you can find in one response. Group them by section, as the notation mismatches of one section are grouped.

## 6. Where guards and status calculation live

| Rule | File |
|---|---|
| Save rejection, ledger form, secrets, connection addresses | `src/core/guard.ts` |
| Body quality rules and their severity | `src/core/quality.ts` |
| Capture format, numbers and image rules | `src/core/capture.ts` |
| View layout and required sections | `src/core/views.ts` |
| Ledger merge, reuse and status calculation | `src/core/ledger.ts` |
| Locator, key and history-target checks | `src/core/lore.ts` |

- No checking logic in adapters or store implementations.
- Guards check form only. Never build a guard that verifies the evidence is true.
- Add each new guard to the table in design.md §9 in the same change.

## 7. What to change together

- The registration in `src/mcp/server.ts` and the tool-list expectation in `test/mcp.test.ts`.
- The help text in `src/cli/main.ts`.
- The design.md §8 (tools) or §17 (CLI) table.
- The product skill: `.agents/skills/lore/SKILL.md` and its `references/`, when the procedure or a field changes.
- Tests per [testing.md](testing.md): success, invalid input, rejection and partial success.
