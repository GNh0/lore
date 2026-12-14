---
name: lore-tool-design
description: Use before creating a LORE MCP tool or CLI command, or changing its input, response or errors. Not for using the product skill (lore) or for writing docs with LORE.
metadata:
  version: 1.3.0
---

# LORE tool design

Reply to the user in Korean. The standard is [docs/tool-design.md](../../../docs/tool-design.md). These steps keep you from skipping any of it.

1. **Write the question.** One sentence: the analyst or worker question this tool or command answers.
2. **Check existing contracts.** Read the tools registered in `src/mcp/server.ts` and the help text in `src/cli/main.ts`. These two are the contract; a doc that disagrees with them is out of date. When widening the closest tool answers the question, do not add a new one.
3. **Check the roadmap.** When the feature is under **만들지 않는 것** in [docs/roadmap.md](../../../docs/roadmap.md), stop and tell the user.
4. **Present the design.** Name (`docs_*` or `lore <noun> [verb]`), zod input, response fields, one example error text, the core function that does the work, the closest existing tool, the tests to add. When the user asked for a design only, stop here.
5. **Implement.** Put rules in `src/core`. Reach the store through the `Store` contract. Adapters validate input and format output. An MCP tool and a CLI command for the same job call the same core function. An MCP tool never takes a folder for the server to read: the agent sends paths, hashes and contents, wherever the server runs.
6. **Check the response.** It is minimal, carries the target identity, the status and `open_count`, keeps the observed / inferred / unknown split, and holds no secret.
7. **Check the errors.** Korean; what is wrong, where (section and row, line, or field path), and the next step. No secret value in the text.
8. **Change together.** The tool-list expectation in `test/mcp.test.ts`, the help text in `src/cli/main.ts`, the design.md §8 or §17 table, and `.agents/skills/lore/` (SKILL.md and references) when a procedure or field changes. `test/prompt.test.ts` fails when agent-facing text names a tool, parameter or command that no longer exists.
9. **Test.** Per [docs/testing.md](../../../docs/testing.md), add the MCP stdio round trip or the CLI child-process test first. Cover success, invalid input, rejection and partial success. Pass `npm test` (`npm.cmd test` on Windows PowerShell).
10. **Report.** The changed contract, the tests you ran with their counts, and the scope you did not check.
