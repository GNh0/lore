# Contributing

Working rules: [AGENTS.md](AGENTS.md). Design reference: [docs/design.md](docs/design.md).

Issues and pull requests are open to everyone, and forks are welcome under the MIT license. This is a personal project with no support commitment: a report or pull request may not get an answer, a fix or a merge.

## Environment

- Node.js 22.13 or newer (uses `node:sqlite`). CI covers the latest 22.x and 24.x releases on Linux and Windows.
- `npm ci` → `npm test`. Use `npm.cmd` if Windows PowerShell blocks `npm`.
- When running the CLI directly, point `LORE_HOME` and `LORE_CLAUDE_HOME` at a temp folder. Never run `lore setup --yes` against the real home during development.

## Branches and commits

- Do not commit straight to `main`; create a working branch.
- Commit titles are Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`. Add `!` if the stored format or a tool contract breaks.
- The body states the changed behavior and the checks you ran.

## Never commit

`dist/`, `node_modules/`, `.dispatch/`, `.lore/`, `*.db`, `*.db-wal`, `*.db-shm`, `.env`, logs, real project source, docs or connection info.

## Public checks

Keep a private word list outside the repository, one literal substring per line.
Set `LORE_PRIVATE_WORDS` to its path or use `~/.lore/private-words.txt`.
Run `npm run check:public` for tracked UTF-8 files in the working tree or
`npm run check:public -- --staged` for the Git index. Matches are case-insensitive.
The check skips when no list is present, so a CI pass does not replace a local scan.
Do not paste matching words or the list into issues, logs, or pull requests.

`npm ci` runs `prepare` to install the repository's pre-commit hook, which scans the
index and runs `npm run typecheck`. If a hooks path or custom hooks already exist,
the installer leaves them alone. Add the two checks to your existing pre-commit
workflow in that case.

## Changes that alter the design

1. State what changes and why first (issue or PR description).
2. Fix the matching section of `docs/design.md` in the same change.
3. Tools and CLI follow [docs/tool-design.md](docs/tool-design.md); tests follow [docs/testing.md](docs/testing.md).
4. If the product skill (`.agents/skills/lore/`) procedure changes, update it too.

## Release checklist

1. Update `CHANGELOG.md` and align the version in `package.json`, the lockfile,
   the MCP server version, both plugin manifests, the marketplace entry, and `server.json`.
2. Run `npm ci`, `npm test`, and `npm run third-party`. Review the generated notices
   and check that the Windows and Linux CI matrix passes.
3. Scan with the local word list, including newly staged files. Before making the
   repository public, separately review its existing history, tags, and release artifacts.
4. Run `npm pack --dry-run`. Verify the archive contains the CLI build, runtime
   dependencies, profiles, skill, manifests, license, and notices, but no test
   fixtures or private files. Install the tarball in a clean environment and
   check MCP startup, both plugin install paths, and the CLI walkthrough.
5. Verify ownership of the npm scope and enable private vulnerability reporting.
   Publish the reviewed npm package, then publish the registry metadata and
   GitHub release for the matching version.
