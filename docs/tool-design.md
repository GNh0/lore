# MCP and CLI design

For additions and edits use [repo rules](../AGENTS.md). Contracts: `src/mcp/server.ts` registrations and `src/cli/main.ts` help, not conflicting docs.

## Contract

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Existing answer | Extend inputs/results | Add only for different result kind or permission (read/write/settings) | Review |
| MCP | snake_case `docs_<target>[_<action>]`: noun or get/list reads, action (add/save/put/scan) writes | `docs_resolve_<target>` for IDs; no mixed modes | Review |
| CLI | `lore <noun> [verb]` | Keep existing spellings | Help |
| Description | One English sentence: read/write and non-schema constraints | No stack terms or other tool/CLI names | Review |
| Input | Zod `strictObject`; reuse segment, text, docKey, locatorShape, saveSchema, historySchema | No unknown fields | Parser |
| Advertised union | Flat object, merged properties, shared required fields; describe combinations | No references; validate strict branches server-side | MCP |
| Target | Explicit project/type/key/module as applicable; clear defaults only | Never guess project or ignore options; list ambiguity candidates | Core |
| Guard inputs | Current `base_hash` for doc updates and asset puts; `history_id` links real changes on save | History optional; no hash for new docs. Neither for settings/snapshots | Core/store |
| CLI file input | Named check/import/put files (Markdown, capture JSON, image, schema or code-master JSON) | Source scan: see repo rules | Adapter |
| Doc result | Compact JSON on MCP success. Answer + project/type/key/version, status, `open_count`, evidence or locator per finding | Large parts opt-in; never echo saved body/ledger | Tests |
| Partial success | Report success and remaining work | Failed copy: see [failure tests](testing.md#must-cover) | Tests |
| Limits | State truncation | Only format/store/resource constraints | Review |
| Error | Korean reason, location, next step (e.g. reread latest body) | Guard `fail(section, reason, row)`; body line or input field path otherwise | Tests |
| `LoreError` | MCP `isError: true`, `LORE 오류: …` | CLI exits nonzero | Adapter |
| Rejections | Group collectable issues by section (e.g. notation) | Prerequisites may throw immediately | Guard |

## Core owners

| src/core | Rules |
|---|---|
| guard.ts | Save rejection, ledger form, secrets, connection addresses |
| quality.ts | Body quality and severity |
| capture.ts | Capture format, numbering, images |
| views.ts | Layout and required sections |
| ledger.ts | Merge, reuse, status |
| lore.ts | Locator, key, history targets |

## Change together

1. Registration + `test/mcp.test.ts` tool list, or CLI help.
2. [Design](design.md) §8 MCP, §17 CLI, §9 new guards.
3. Changed procedure/field: [product router](../.agents/skills/lore/SKILL.md) and references; `test/prompt.test.ts` checks names, parameters and commands.
4. [Tests](testing.md): success, invalid input, rejection, partial success.
