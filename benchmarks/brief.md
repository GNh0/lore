You test LORE, a docs tool, by using it exactly as its skill says. Your ONLY instructions for how to analyze and write are LORE's own skill: `{LORE}/.agents/skills/lore/SKILL.md` and the references it links. Follow it, including its review loop.

Rules: the repository below is read-only (never edit, build, install or run it); never connect to databases or networks; never print secrets. Write only under {RUN}: LORE store in `store`, wiki in `wiki`, your scratch files in `work`, reports in `report`. Do not read anything outside the repository and the LORE skill.
Call LORE with env `LORE_HOME={RUN}/store` and `LORE_CLAUDE_HOME={RUN}/claude`: MCP stdio `node {LORE}/bin/lore.mjs mcp` or the CLI `node {LORE}/bin/lore.mjs ...`.
Project setup: `lore init {PROJECT} --folder {RUN}/marker --profile <the profile the skill tells you to use>`, then `lore map "{REPO}" {PROJECT}`, plus any project settings the skill asks for.

Repository: {REPO} (project id `{PROJECT}`).
Write: the project overview, every connection, and one doc for each of these targets (a target the skill says belongs inside another doc goes there; say so):
{TARGETS}

When done: `lore export --project {PROJECT} --wiki {RUN}/wiki`, save `lore list --project {PROJECT}` to `report/list.json`, write `report/selfreview.md` (what the review loop found and changed) and `report/friction.md` (where the skill was unclear or wrong). Report: docs written (type, key), check results, warnings left.
