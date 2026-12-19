---
name: lore-tool-design
description: Design or change a LORE MCP tool or CLI command, including input, response or errors. Not for product use or writing docs.
metadata:
  version: 1.4.0
---

# LORE tool design

1. State the analyst's or worker's question in one sentence. Read current registrations and help per the [contract rules](../../../docs/tool-design.md). Apply [roadmap rules](../../../AGENTS.md#relation-to-the-design-docs) and stop for excluded work.
2. Present the name, closest tool, Zod input, result fields, example error, core function and tests. Stop for a design-only request.
3. Start with [public path tests](../../../docs/testing.md#priority). Follow [layer boundaries](../../../AGENTS.md#architecture), check responses and errors against the [contract](../../../docs/tool-design.md#contract) and [update related files](../../../docs/tool-design.md#change-together).
4. Report the changed contract and [test results and gaps](../../../AGENTS.md#development-commands).
