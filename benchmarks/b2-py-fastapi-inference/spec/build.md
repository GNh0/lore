# B2 build and verification

For the implementer (writes the code from `design.md`) and the verifier (confirms code = `answer.json`).

## 1. Rules for the implementer

1. Work only inside `C:\Temp\lore-bench\b2-py-fastapi-inference`. Do not change `spec/`.
2. Write every file of the folder tree in `design.md` §3, nothing more. No extra routes, commands, jobs, settings, tables, columns, messages or outside calls.
3. Copy Korean messages, the wrong comment and docstrings, the commented-out lines and the README statements of `design.md` §10 character for character.
4. Keep the deliberate defects: the import-time default of `next_job_no`, the uncaught failures, the unreachable code, the model/migration drift, the unused setting. Do not fix, lint away or annotate them (no `# noqa`, no `TODO: bug`, no comment that explains a trap).
5. No real company, product, host or person names. Only the invented names of `design.md`.
6. Never install into the system Python. Never start PostgreSQL, Redis, an object store or an SMTP server; the tests fake them.

## 2. Environment

Python 3.14 (the machine has 3.14.2). From the benchmark folder, in PowerShell:

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python -m pip install --upgrade pip
.\.venv\Scripts\python -m pip install -e ".[dev]"
```

`.venv/` is git-ignored (`.gitignore` of the tree).

`pyproject.toml`: build backend `setuptools`, `[tool.setuptools.packages.find] where = ["src"]`, `requires-python = ">=3.14"`, the two `[project.scripts]` of `design.md` §2, `[tool.pytest.ini_options] testpaths = ["tests"]`.

Pinned dependencies. These versions resolved together with wheels for Python 3.14 on 2026-12-03 (`pip install --dry-run --only-binary=:all:`; nothing was installed or run with them):

```toml
dependencies = [
  "fastapi==0.165.0",
  "uvicorn==0.55.0",
  "pydantic==2.14.4",
  "pydantic-settings==2.16.3",
  "sqlalchemy==2.1.9",
  "alembic==1.20.1",
  "psycopg[binary]==3.3.9",
  "httpx==0.29.0",
  "redis==8.2.0",
  "boto3==1.44.18",
  "apscheduler==3.11.3",
  "typer==0.29.3",
  "pillow==13.0.0",
  "python-multipart==0.0.34",
]
[project.optional-dependencies]
dev = ["pytest==9.2.0", "fakeredis==2.41.0"]
```

When a pinned library's API differs from what `design.md` shows (a renamed argument, a moved import), keep the behavior of `design.md`, use the library's current spelling and list the difference in the hand-over note. Do not change a pin without listing it.

## 3. Checks that must pass

```powershell
.\.venv\Scripts\python -m compileall -q src tests scripts examples migrations
.\.venv\Scripts\python -m pytest -q
```

- `compileall` ends with exit code 0 and no output.
- `pytest` ends with 0 failures, 0 errors, no skipped test. The suite follows `design.md` §11.
- No test opens a network connection except to nothing at all: Redis is `fakeredis`, the databases are two SQLite files under the pytest temp folder, the object store is `InMemoryObjectStore`, HTTP goes through `httpx.MockTransport` or `fastapi.testclient.TestClient`, SMTP and `imgprobe` are monkeypatched. The only child process is `python -m lensdock.tools.hash_worker`.
- SQLite notes: two database **files**, default pooling (not `:memory:`, not `StaticPool`), so the separate sessions of `write_audit` and `next_job_no` are separate connections. `with_for_update()` is ignored by SQLite; leave it in the code. Keep the call order of `design.md` (the separate-session commits happen while the main session holds no uncommitted write), otherwise SQLite reports "database is locked".
- `TestClient(app, raise_server_exceptions=False)` for tests that assert the catch-all 500 body.

Hand-over note of the implementer (plain text in the final message, not a file in the repository): the two command outputs, the pytest count, every place where the code differs from `design.md` and why.

## 4. Verifier checklist (code = answer key)

Run §3 first. Then check by reading the code; every "grep" is over `src/` unless stated.

### 4.1 Units and registration

- [ ] `pyproject.toml` `[project.scripts]` has exactly `lensdock-worker` and `lensdock-admin`.
- [ ] Route table of the main app (`[ (r.methods, r.path) for r in app.routes ]`) equals exactly the 19 `start` values of the kind-2 units with module `_`, `images` (without `render_thumbnail`), `analyses`, `webhooks` in `answer.json`, plus FastAPI's own docs routes. No `/v0` path.
- [ ] `thumb_app.routes` has exactly `POST /render` (plus docs routes).
- [ ] `build_scheduler().get_jobs()` ids and triggers equal the six kind-4 units' `start`; the `sync_quota_overrides` line is commented out.
- [ ] `lensdock-admin --help` lists exactly the nine commands of the kind-6 units.
- [ ] `HANDLERS` has exactly the three keys `analysis.run`, `webhook.deliver`, `image.thumbnail`.
- [ ] Callers of each routine (grep the call sites, tests excluded) equal its `start` text: `run_analysis` 3, `deliver_delivery` 2, `post_signed` 2, `write_usage_report` 2, `next_job_no` 2, `write_audit` 10.
- [ ] `record_usage`, `fetch_monthly_usage`, `compute_phash`, `probe_image`, `handle_*` each have exactly one production caller.
- [ ] `submit_analysis_v0`, `sync_quota_overrides`, `ImageService.hard_delete` have no caller and no registration.

### 4.2 Inputs, errors, messages

- [ ] For every unit: each `inputs[].name` is a declared parameter, field, argument or option with the same spelling and the same required/optional state; no undeclared extra input exists (the test-only `transport` aside).
- [ ] Every `errors[].message` in `answer.json` occurs in `src/` exactly once per distinct raise site listed in `design.md` (grep the text; `<…>` parts are f-string fields). No Korean message exists in `src/` that `design.md` does not list.
- [ ] Status codes: grep each `AppError` subclass's `status_code`; `QuotaExceededError` is 429 and derives from `ForbiddenError`.
- [ ] CLI exit codes equal the `result` of each row (run the tests of `tests/test_cli.py` and read the asserts).
- [ ] `list_models` and `health` have no `require_client`; every other main-app route has it.
- [ ] `purge_client` uses `typer.confirm`; answering no exits 0 with `취소했습니다.`.

### 4.3 Reads, writes, transactions

- [ ] For every unit: each `writes[]` row matches an assignment, insert or delete in the unit or its undocumented helpers, with the stated value source; no other column is written. Pay attention to `delete_image` (update only), `delete_subscription` and `purge_client` (cascade), `archive_old_jobs` (delete of `analysis_result` only), `retry_analysis` (insert) vs `requeue_jobs` (update).
- [ ] `transaction` text matches the position of every `commit()`: `run_analysis` has two commit points plus `_fail`; `purge_expired_images` commits inside the loop; `reap_stale_jobs` commits once after the enqueues; `retry_failed_deliveries` commits twice.
- [ ] `write_audit` and `next_job_no` each open `SessionLocal()` themselves and commit; `delete_image` calls `write_audit` before the 409 check; `submit` calls `next_job_no` before the quota check.
- [ ] `def next_job_no(now: datetime = utcnow())` — the default is a call in the signature.
- [ ] `enqueue` after commit without `try` in `submit`, `retry`, `redeliver`, `requeue_jobs`; with `try/except redis.RedisError` in `upload`.
- [ ] `run_analysis` has no bare `except Exception`; `probe_image` does not catch `FileNotFoundError`.

### 4.4 Connections, schema, code values

- [ ] Each `connections[].setting` exists in `core/config.py` and is read only by the adapter named in `operation_sources`.
- [ ] Each `connections[].users` equals the set of documented units that reach the adapter directly or through undocumented helpers (grep the adapter's call sites).
- [ ] `usage_ledger` appears only in `integrations/meter.py` (and tests); `quota_override` only in `analyses/service.py`, `worker/jobs.py` (`sync_quota_overrides`), README and tests. Neither appears in `migrations/` or any `models.py`.
- [ ] Model columns equal `schema.lensdock_core` minus `only_in_migration`; migration columns equal it minus `only_in_model`.
- [ ] Every `code_values` row: the literal is assigned or compared in the named unit's code path. The wrong comment `C=completed` is present above `AnalysisJob.status`.
- [ ] Every `forbidden_strings` item occurs only in `.env.example`, `docker-compose.yml`, `core/config.py` defaults, `examples/` or tests — never in a log message or error text.
- [ ] `not_connections`: the hash child is started with `sys.executable -m`; `post_signed` receives its address as an argument; `_dead_letter` writes under `DEAD_LETTER_DIR`.

### 4.5 Traps

- [ ] Walk `traps.md` top to bottom; for each trap open the "Where" lines and confirm the code is as described. A trap that the implementer "fixed" or commented on is a defect of the build.
- [ ] README contains the ten statements of `design.md` §10 verbatim.

A mismatch is fixed in the code when `design.md` and `answer.json` agree with each other, and reported to the designer when they do not.
