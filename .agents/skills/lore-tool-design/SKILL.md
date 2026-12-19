---
name: lore-tool-design
description: Design or change a LORE MCP tool or CLI command, including input, response or errors. Not for product use or writing docs.
metadata:
  version: 1.4.0
---

# LORE tool design

1. State the analyst or worker question in one sentence. Check the [standard](../../../docs/tool-design.md), current contracts and [roadmap rules](../../../AGENTS.md#relation-to-the-design-docs).
2. Present name, closest tool, Zod input, result fields, example error, core function and tests. Stop for design only.
3. Start with [public tests](../../../docs/testing.md#priority). Implement by layer; review response and errors against the standard; complete its change list.
4. Report changed contract with [verification](../../../AGENTS.md#development-commands).
