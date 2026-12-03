# Benchmarks

Each benchmark is a made-up project written to look like real code of its stack, with an answer key of what a maintainer doc must say. A LORE run writes docs for a target list; `score.mjs` compares the stored docs with the key.

| Folder | Stack | What it is | Units (documented) | Traps | Connections | Tables |
|---|---|---|---|---|---|---|
| `b1-cs-winforms-monitor` | C# WinForms, SQL Server procedures | Lab equipment monitoring station: device drivers, alarms, report worker over stdio, upload to a central hub | 68 (37) | 31 | 9 | 12 |
| `b2-py-fastapi-inference` | Python FastAPI, SQLAlchemy, Alembic | Image analysis API: routers, job queue worker, scheduled jobs, webhooks, admin CLI | 50 (42) | 31 | 9 | 11 |

## Layout

| Path | Content |
|---|---|
| `<id>/repo/` | The project source. This is the only folder a run may read. |
| `<id>/spec/answer.json` | Answer key, format `lore-benchmark/1`. Its `notes` or `scoring_notes` explain each field. |
| `<id>/spec/design.md`, `traps.md`, `build.md` | The design the source follows, the traps planted in it, and how the source was checked. |
| `<id>/targets.json` | The units a run documents (ids from the answer key). |
| `brief.md` | The instruction given to the agent. Fill in `{LORE}`, `{RUN}`, `{REPO}`, `{PROJECT}`, `{TARGETS}`. |
| `score.mjs` | The scorer. |

Never let the agent see `spec/`: copy `repo/` to a separate folder and point the brief there.

## Running

1. Copy `<id>/repo` outside the repository. Create a run folder with `store`, `claude`, `wiki`, `work`, `report` and `marker`.
2. Give an agent `brief.md` with the targets of `targets.json` written as `` `member` in `file` `` lines (the `file` and `member` of each unit in the answer key).
3. Score:

   ```sh
   npm run build
   node benchmarks/score.mjs --answer benchmarks/<id>/spec/answer.json --store <run>/store \
     --project <project id> --targets benchmarks/<id>/targets.json --out <run>/score.json
   ```

B1's source check: `python benchmarks/b1-cs-winforms-monitor/spec/tools/verify.py benchmarks/b1-cs-winforms-monitor/repo`. B2's: `pytest` inside `repo/` with the dependencies of its `pyproject.toml`.

## Score

Every run is scored twice: `score.mjs` for what text matching can decide, then a model audit with `audit.md` (wrong statements, traps, the scorer's own misses). Publish a result only with both.

The score weighs what a maintainer reads. Graph and link shape are not scored.

| Part | Weight | Measure |
|---|---|---|
| Contract recall | 60% | Inputs, error messages, written table columns, read tables and calls of each target found in the doc body or its wiki page (the page holds the column mappings and connection links). |
| Connections | 15% | F1 of the run's connection docs against the key. |
| Coverage | 15% | Targets that got a doc. |
| Check warnings | 10% | `1 - warnings / (3 × docs)`, floored at 0. A failed error rule counts as 3 warnings. |
| Wrong statements | −3 each, at most −30 | A doc for unreachable code, a connection doc for something that is not a connection, a wrong connection name, a leaked secret or address from the key's list. |

The scorer matches text. It cannot judge a wrong condition, an invented step or a false claim copied from a README; it lists those under `undecided` for a human or model judge.

## Results

Run 1, 2026-12-03, skill 2.9.1, Claude Opus, 12 targets per benchmark. Scorer results only: the model audit (`audit.md`) of these runs is still to be done.

| Benchmark | Score | Recall | Connections F1 | Coverage | Warnings | Wrong |
|---|---|---|---|---|---|---|
| B1 | 89 | 88.5% | 88.9% | 12/12 | 15 | 0 |
| B2 | 81 | 86.3% | 94.7% | 11/12 | 39 | 1 |

B2 lost `deliver_delivery` (the caller rule read "documented callers" as callers with a doc in this run) and wrote a connection doc for client webhook addresses stored in table rows. Both rules were clarified; the B2 rerun with skill 2.9.2 scored 87: recall 91.8%, connections 9/9, coverage 12/12, 0 wrong, 54 warnings (28 `shared_sentences` from the same auth sentence in every endpoint doc).
