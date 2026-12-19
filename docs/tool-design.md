# MCP and CLI design

Apply [repo rules](../AGENTS.md) to new or changed tools and commands. Treat `src/mcp/server.ts` registrations and `src/cli/main.ts` help as contracts over conflicting docs.

## Contract

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Existing answer | Widen inputs or responses. | No new tool unless result kind or permission (read, write or settings change) differs. | Review |
| MCP | Use snake_case `docs_<target>[_<action>]` or `docs_resolve_<target>` for IDs. Name other reads with a noun, `_get` or `_list`. End writes with actions like `_add`, `_save`, `_put` or `_scan`. | Never mix reads and writes in one tool. | Review |
| CLI | Use `lore <noun> [verb]`. | — | Help |
| Description | State what the tool reads or writes and constraints absent from the schema in one English sentence. | No stack terms or other tool or command names. | Review |
| Input | Use Zod `strictObject` and reuse `segment`, `text`, `docKey`, `locatorShape`, `saveSchema` and `historySchema` as applicable. | No unknown fields. | Parser |
| MCP root union | Advertise one flat object with each property once. Require only fields required by both branches. Describe valid combinations and validate strict branches server-side. | No `$ref` or `$defs`. | MCP |
| Target | Take project, type, key and module explicitly as applicable. Return candidates in ambiguity errors. Default only when behavior is clear. | Never guess the project or ignore options. | Core |
| Guards | Require current body `base_hash` for doc updates and asset puts. Allow `history_id` on save to link real changes. | No hash for new docs. No `base_hash` or `history_id` for settings or snapshots. | Core |
| CLI file input | For checks, imports and puts read only user-named files (Markdown, capture JSON, images, schema or code-master JSON). | Except [library scans](../AGENTS.md#product-and-principles). | Adapter |
| Doc result | Return the minimal answer, project, type, key, version, status, `open_count` and evidence or locator per finding. Use compact JSON for MCP success. Make large optional parts opt-in per [performance rules](../AGENTS.md#performance). | Never echo saved body or ledger. | Tests |
| Partial success | Report success and remaining work, including [copy failure](testing.md#must-cover) after a successful save. | — | Tests |
| Limits | Limit only for format, storage or resource constraints. Disclose truncation in the response. | — | Review |
| Error | Give Korean reason, location and next step. Use `fail(section, reason, row)` for doc and ledger guards, line for body rules and field path for inputs. Follow [secret handling](../AGENTS.md#safety). | — | Tests |
| Expected failure | Throw `LoreError`. Return MCP `isError: true` with `LORE 오류: …` or exit CLI nonzero. | — | Adapter |
| Rejections | Group all independent reasons by section in one response. | Except failed prerequisites may stop checks immediately. | Guard |

## Core owners

| src/core | Rules |
|---|---|
| guard.ts | Save rejection, ledger form, secrets, connection addresses |
| quality.ts | Body quality, ledger mapping warnings and severity |
| capture.ts | Capture format, numbering, images |
| drafts.ts | Server-local draft lifetime, target matching, ordered edits and save input |
| views.ts | Layout and required sections |
| ledger.ts | Merge, reuse, status |
| lore.ts | Locator, key, history targets and module registration hints |

## Change together

1. Update MCP registration and the `test/mcp.test.ts` tool list or the CLI help as applicable.
2. Update [design](design.md) tables for MCP (§8), CLI (§17) and new guards (§9) in the same change.
3. For changed procedures or fields update the [product router](../.agents/skills/lore/SKILL.md) and references. Use `test/prompt.test.ts` to check names, parameters and commands.
4. [Test](testing.md) success, invalid input, rejection and partial success.
