---
name: lore
description: Use before writing or updating a LORE operating doc, and when changing a component (screen, routine, API, batch) of a LORE-registered project — "문서 만들어줘", "문서화해줘", "이력 남겨줘", "프로젝트 개요 써줘", "전체 화면 문서화". Not for changing LORE's own code or for answers that record nothing.
metadata:
  stub: 1
---

# LORE

Reply to the user in Korean.
The full instructions live on the LORE server, so they always match its tools.

1. Call `docs_guide({})` and follow its `content` as this skill's body. Read it again in each new session.
2. A link in it to `references/...` or `scripts/...` names another guide file. Read it with `docs_guide({path: "references/analysis.md"})`, using the path without its `#section` part.
3. Save a script from `scripts/` to a new temporary folder before running it, and run it from there.
4. When `stub` in the reply is not 1, tell the user to replace this skill file with `stub/lore/SKILL.md` from the LORE package that runs on the server.
5. When `docs_guide` is not available, tell the user that the LORE MCP server is not connected, and stop.
