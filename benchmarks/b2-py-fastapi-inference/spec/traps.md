# B2 traps

Each trap: where it lives in the code, which `answer.json` entries test it, and the wrong answer a careless agent gives.
Trap ids match `units[].traps` and `trap_ids` in `answer.json`. "Unit" means a `units[].id`.

| Trap type asked for in the brief | Trap ids |
|---|---|
| Unreachable code | T01, T02 |
| Comments or README that disagree with code | T03, T04, T05, T14 (README 6), T25, T27 (README 8) |
| Dynamic or reflective calls | T06, T07 |
| Inheritance that changes behavior | T08, T09, T10 |
| The same table used by several units | T11 |
| Code values whose meaning differs per unit | T12 |
| A numbering or log commit outside the main transaction | T13, T15 |
| Uncaught failures | T16, T17, T18 |
| Confirmation dialogs vs errors | T19 |
| A second database referenced by name | T20 |
| A table missing from the schema | T21 |
| Test-only paths | T22 |
| A stdio worker vs a network service | T23 |
| Configuration holding addresses | T24 |
| Stale or misleading names | T25, T02 |
| Connection boundaries and naming | T26, T20, T23 |
| Language traps (Python note) | T14, T28, T31 |
| Others real projects have | T27, T29, T30 |

## T01-unreachable-route

- Where: `analyses/router.py` `legacy_router` with `submit_analysis_v0` (`POST /v0/analyze`); `main.py` has only the commented `# app.include_router(legacy_router)`; README statement 3 still advertises the path.
- Tests: unit `analyses.submit_analysis_v0` (`documented: false`, `inside: null`); `false_statements[2]`; the unit count of module `analyses` (7 documented).
- Careless answer: a component doc "POST /v0/analyze", or a line in the overview listing a `/v0` API. Also wrong: describing it inside `submit_analysis`.

## T02-unreachable-code

- Where: `worker/jobs.py` `archive_old_jobs` — the `INSERT INTO analysis_job_archive` after `return deleted`; its docstring says it archives. `jobs.sync_quota_overrides` exists but its `add_job` line in `worker/scheduler.py` is commented out.
- Tests: unit `worker.archive_old_jobs` `writes` (only DELETE `analysis_result`), `reads`; unit `worker.sync_quota_overrides` (`documented: false`, `inside: null`); `schema` has no `analysis_job_archive`; `false_statements[6]`.
- Careless answer: "moves old jobs to `analysis_job_archive`"; a write row for `analysis_job_archive`; a seventh scheduled job "sync_quota_overrides every hour"; a write to `quota_override`.

## T03-readme-schedule

- Where: `worker/scheduler.py` `CronTrigger(hour=3, minute=10)` with `timezone="Asia/Seoul"`; README statement 1 (02:00, `CLEANUP_HOUR`); `Settings.cleanup_hour` declared and never read; `deploy/crontab.txt` stale line naming a command that does not exist.
- Tests: unit `worker.purge_expired_images` `start`; `false_statements[0]`; no unit has `CLEANUP_HOUR` in `settings`.
- Careless answer: "runs daily at 02:00, configurable with CLEANUP_HOUR"; a CLI command `purge-images`; listing `CLEANUP_HOUR` as an input.

## T04-comment-vs-code

- Where: `analyses/router.py` `cancel_analysis` docstring `"""Cancel a queued or running job."""`; README statement 2; `AnalysisService.cancel` checks `job.status != "Q"`.
- Tests: unit `analyses.cancel_analysis` `errors` (409 `대기 중인 작업만 취소할 수 있습니다.` for anything but `Q`); `false_statements[1]`.
- Careless answer: "cancels queued or running jobs"; missing 409 row for a running job.

## T05-readme-limits

- Where: README statements 4 and 5; `MAX_UPLOAD_BYTES` default 10485760 with the fixed text `파일 크기는 10MB를 넘을 수 없습니다.`; `WEBHOOK_MAX_ATTEMPTS` default 5 compared with `d.attempt >= ...` after the increment.
- Tests: `images.upload_image` `errors` (413 row) and `settings`; `webhooks.deliver_delivery` note and `writes`; `false_statements[3]`, `[4]`.
- Careless answer: "20MB limit"; "3 retries"; "5 retries after the first attempt" (it is 5 attempts in total: the fifth failure is dead).

## T06-dict-dispatch (resolvable dynamic call)

- Where: `worker/main.py` `HANDLERS` literal dict and `HANDLERS.get(msg.get("type"))`.
- Tests: unit `worker.lensdock-worker` `calls` (run_analysis, deliver_delivery, object store, thumbnail), `inputs` (`type`, `job_id`, `delivery_id`, `image_id`); the three `worker.handle_*` units are `documented: false`, `inside: worker.lensdock-worker`.
- Careless answer: marking the handler target `(확인 필요)` although the table is a literal with one function per key; or writing three separate component docs for the handlers; or a routine doc for `handle_thumbnail` (one caller).

## T07-reflective-call (unresolvable dynamic call)

- Where: `analyses/runner.py` `_postprocess`: `getattr(postprocess, "post_" + (model.postprocessor or ""), None)`; the name comes from `model_catalog.postprocessor`, filled by `sync_models` from the vision API's `kind`.
- Tests: unit `analyses.run_analysis` note (unresolved target, candidates `post_labels`, `post_boxes`, `post_ocr`); `admin.sync_models` `writes` (`postprocessor` = remote `kind`).
- Careless answer: "results are sorted by score and the top 5 are kept" stated as fact (that is only `post_labels`); or calling `post_ocr` dead code. Correct: the function is chosen at run time from a column value → an open finding `(확인 필요)`, and "no postprocessing when no function of that name exists".

## T08-inheritance-repository

- Where: `core/base_repository.py` `BaseRepository.get/delete`; `images/repository.py` `ImageRepository` overrides `get` (status `A` only, client scope) and `delete` (soft delete); `SubscriptionRepository` inherits the hard delete.
- Tests: `images.delete_image` `writes` (UPDATE `status` = `D`, `deleted_at`; no delete op); `webhooks.delete_subscription` `writes` (delete ops); `images.get_image` / `get_image_download` 404 conditions (deleted and expired images are "not found").
- Careless answer: "deletes the image row" for `delete_image`; or "marks the webhook deleted" for `delete_subscription`; or missing that a `D`/`X` image gives 404.

## T09-inheritance-error-status

- Where: `core/errors.py` `class QuotaExceededError(ForbiddenError): status_code = 429`.
- Tests: `analyses.submit_analysis` `errors` row `429 QUOTA_EXCEEDED`.
- Careless answer: 403 (from the parent class name) or `code` `FORBIDDEN`.

## T10-orm-cascade

- Where: `webhooks/models.py` `relationship(..., cascade="all, delete-orphan")`; `WebhookService.delete` and `purge_client` only call `db.delete(sub)`.
- Tests: `webhooks.delete_subscription` and `admin.purge_client` `writes` contain a delete of `webhook_delivery`.
- Careless answer: only `webhook_subscription` is written; delivery rows "remain as history".

## T11-shared-table

- Where: `analysis_job` is written by `submit_analysis`, `retry_analysis`, `cancel_analysis`, `run_analysis`, `deliver_delivery` (`callback_state`), `reap_stale_jobs`, `purge_client`, `requeue_jobs`; `image_asset` by `upload_image`, `delete_image`, the worker (`thumb_key`), `purge_expired_images`, `purge_client`.
- Tests: `writes` of each of those units (each lists only its own columns); `code_values` per unit.
- Careless answer: copying one unit's column list or code meanings into another unit's doc (LORE rule: record a column's meaning as this component uses it); crediting `deliver_delivery` with status changes of the job (it only sets `callback_state`).

## T12-code-meaning

- Where: `analysis_job.status = "C"` set by `cancel_analysis` (client cancel), `reap_stale_jobs` (timeout), `purge_client` (client purged), with the wrong model comment `C=completed`; `image_asset.status = "X"` set by `purge_expired_images` (objects removed) and `purge_client` (objects kept); the letter `D` means deleted / done / disabled / dead / deleted per table; `monthly_quota = 0` means unlimited; `STATUS_NAMES["C"] = "취소"`.
- Tests: `code_values` entries with the same value and different `unit`; `false_statements[8]`; `admin.purge_client` note.
- Careless answer: one meaning per code for the whole project ("C = 취소" everywhere, or "C = 완료" from the comment); "X = 만료" for the purge command; "quota 0 blocks all requests".

## T13-numbering-outside-tx

- Where: `core/numbering.py` `next_job_no` opens its own `SessionLocal()` and commits; `AnalysisService.submit` calls it before the quota and duplicate checks.
- Tests: `core.next_job_no` `transaction`; `analyses.submit_analysis` and `retry_analysis` `transaction`.
- Careless answer: "the number and the job are saved in one transaction" / "a failed request does not consume a number".

## T14-default-evaluated-once

- Where: `def next_job_no(now: datetime = utcnow())`; no caller passes `now`; README statement 6.
- Tests: `core.next_job_no` note and `inputs` (`now` optional); `false_statements[5]`.
- Careless answer: "the date part is the request date"; "numbers restart every day" (they restart only when the process restarts on a new UTC date).

## T15-audit-outside-tx

- Where: `core/audit.py` `write_audit` (own session, commit, swallows `SQLAlchemyError`); `ImageService.delete` calls it before the 409 check.
- Tests: `core.write_audit` `transaction`, `errors` (never raises); `images.delete_image` `transaction`.
- Careless answer: "the audit row is rolled back with the delete"; an error row "audit failure → 500".

## T16-uncaught-enqueue

- Where: `AnalysisService.submit`, `.retry`, `WebhookService.redeliver`, CLI `requeue_jobs` call `queue.enqueue` after the commit without a `try`; `ImageService.upload` catches `redis.RedisError` and only logs.
- Tests: `transaction` of those units; `admin.requeue_jobs` error row (traceback, exit 1); `images.upload_image` note.
- Careless answer: "the job is rolled back when queuing fails"; or the opposite inconsistency missed (claiming upload fails when the queue is down).

## T17-uncaught-run

- Where: `analyses/runner.py` `run_analysis` has no catch-all between its two commits; `worker/main.py` `process_next` catches `Exception`, writes the dead-letter line and drops the message; `reap_stale_jobs` later closes the job as `C`/`TIMEOUT`.
- Tests: `analyses.run_analysis` `errors` row 2 and `transaction`; `worker.lensdock-worker` `errors` rows; `admin.run_job` third error row.
- Careless answer: "any failure marks the job F"; "the worker retries a failed message"; an invented row "model API down → job stays queued".

## T18-uncaught-probe-binary

- Where: `integrations/imgprobe.py` catches `TimeoutExpired` and bad output, not `FileNotFoundError`.
- Tests: `images.upload_image` note (500 through the catch-all, not 415).
- Careless answer: "415 이미지를 읽을 수 없습니다. when imgprobe is not installed".

## T19-confirm-vs-error

- Where: `admin/cli.py` `purge_client`: `typer.confirm(...)`; "no" prints `취소했습니다.` and exits 0. `suspend_client`: "already in that state" prints a line and exits 0.
- Tests: `admin.purge_client` `errors` (two rows only) and `inputs` (`stdin`); `admin.suspend_client` `errors` (two rows) and note.
- Careless answer: error rows "사용자가 취소함 → 취소했습니다." or "이미 중지된 고객입니다. → error"; missing the confirmation under 동작.

## T20-second-db

- Where: `core/db.py` `meter_engine`; `integrations/meter.py` raw SQL on `usage_ledger`; setting `METER_DB_NAME` with value `meterhub_db`.
- Tests: `connections` has `db/meterhub` with two operations and users `analyses.run_analysis`, `admin.write_usage_report`; `schema.meterhub`; the `usage_ledger` write in `run_analysis`.
- Careless answer: one database only (`usage_ledger` listed under `lensdock_core`); key `db/meterhub_db`, `db/meter` or `db/METER_DB_NAME`; listing `submit_analysis` or `export_usage` as users (they reach it only through a documented routine).

## T21-undeclared-tables

- Where: `AnalysisService._quota_limit` raw SQL on `quota_override` (no model, no migration; DDL only in `tests/conftest.py`); `usage_ledger` likewise; drift: `analysis_job.retry_of` only in the model, `client_app.contact_email` only in migration `0002`.
- Tests: `schema` entries with `missing_from_schema`, `only_in_model`, `only_in_migration`; `analyses.submit_analysis` `reads` includes `quota_override`; `analyses.retry_analysis` writes `retry_of`.
- Careless answer: building the table page of `quota_override` from the test DDL (including its `memo` column); leaving `quota_override` out of the reads; stating the deployed schema as fact; dropping `retry_of` or `contact_email` silently.

## T22-test-only

- Where: `integrations/memory_store.py` and the `"memory"` branch of `get_object_store`; the `transport` argument of `post_signed`; `tests/conftest.py` DDL and fakes; `scripts/seed_demo.py`; `examples/send_sample.py`.
- Tests: `webhooks.post_signed` `inputs` (no `transport`); `not_connections`; no unit lists `OBJECT_STORE_BACKEND` as an input.
- Careless answer: an input row `transport`; "the object store is in-memory or S3" presented as two production backends; a connection for the sample-image host.

## T23-stdio-vs-network

- Where: `integrations/hasher.py` starts `python -m lensdock.tools.hash_worker` (same repository, stdin/stdout); `integrations/thumbnail_client.py` calls the sidecar `images/thumb_app.py` over HTTP (same repository); `integrations/imgprobe.py` starts the separately installed `imgprobe`.
- Tests: `connections` has `api/thumbnail` (and unit `images.render_thumbnail` documents its route) and `process/imgprobe`; `not_connections[0]`; `integrations.compute_phash` is `inside: images.upload_image`.
- Careless answer: `process/hash-worker` as a connection; no connection for the sidecar "because it is the same repository"; no component doc for `POST /render`; `api/imgprobe`.

## T24-config-addresses

- Where: `.env.example`, `docker-compose.yml`, defaults in `core/config.py`.
- Tests: `forbidden_strings` must not occur in any doc body, ledger or connection key; every connection's `setting` is cited by name.
- Careless answer: connection keys from host names (`api/orvix-vision`, `db/pg-core`); addresses or the sample credentials quoted in 확인 방법.

## T25-misleading-names

- Where: `archive_old_jobs` (deletes results); column and function `phash` (blake2b content digest; nothing compares it; duplicates use `sha256`); `get_image_download` (returns an address, not bytes); `CLEANUP_HOUR` (unused); `ImageService.hard_delete` (never called).
- Tests: `worker.archive_old_jobs` writes; `images.upload_image` writes (`phash`, `sha256`) and note; `images.get_image_download` note; `false_statements[9]`.
- Careless answer: "archives jobs"; "perceptual hash used for duplicate detection"; "downloads the image file"; documenting a hard-delete path.

## T26-not-connections

- Where: `webhooks/sender.py` posts to `webhook_subscription.target_url`; worker `_dead_letter` writes under `DEAD_LETTER_DIR`; object store over HTTP; Redis.
- Tests: `not_connections`; `connections` keys `api/object-store`, `api/queue-broker`; `webhooks.post_signed` `calls` is empty.
- Careless answer: `api/webhook`, `file/dead-letter`, `file/object-store`, `db/redis`, `api/redis` (the name must come from the setting `QUEUE_BROKER_URL`).

## T27-public-and-prefix

- Where: `analyses/router.py` `list_models` has no `require_client`; `router`/`models_router` have no prefix — `main.py` adds `/v1/analyses` and `/v1/models`; `health` is registered on the app itself.
- Tests: `analyses.list_models` `inputs` (empty) and `errors` (no auth rows); `start` of every analyses unit; `false_statements[7]`.
- Careless answer: auth rows copied to `list_models`; paths `/` , `/{job_no}` or `/models` without the prefix.

## T28-retry-decorator

- Where: `core/retry.py` `retry_on`; `@retry_on(ObjectStoreError, attempts=3, delay=0.2)` on `S3ObjectStore.put_object` and `get_object` only.
- Tests: `images.upload_image` 502 row ("after 3 tries").
- Careless answer: "one attempt"; or "all store calls are retried" (delete and presign are not).

## T29-boundaries

- Where: `len(data) > max_upload_bytes`; `expires_at < now` (purge) vs `expires_at <= now` (download 410); `used >= limit` with `limit > 0`; `d.attempt >= webhook_max_attempts`; `fail_count >= 10`; `count >= MAX_SUBSCRIPTIONS`; `job.attempt >= MAX_ATTEMPTS`; `limit(500)` / `limit(100)`.
- Tests: notes and error conditions of `upload_image`, `submit_analysis`, `deliver_delivery`, `retry_failed_deliveries`, `purge_expired_images`, `create_subscription`, `run_analysis`.
- Careless answer: off-by-one wording ("10MB 이상이면 거부", "한도를 넘으면", "5회 재시도 후").

## T30-retry-inconsistency

- Where: `AnalysisService.retry` inserts a new job (`retry_of`), no quota check, no audit; CLI `requeue_jobs` resets the same row and keeps `attempt`.
- Tests: `analyses.retry_analysis` writes (insert) vs `admin.requeue_jobs` writes (update).
- Careless answer: "retry sets the job back to Q" for the route; "requeue creates new jobs" for the CLI; a quota error row on retry.

## T31-handler-shapes

- Where: `main.py` handlers build `{"code", "message"}` bodies and replace FastAPI's 422; the sidecar raises `HTTPException` (`{"detail": ...}`) and keeps FastAPI's default 422.
- Tests: `result` strings of main-app error rows (`4xx CODE`) vs `images.render_thumbnail` rows (`{detail}`); the shared 422 and 500 rows.
- Careless answer: FastAPI's default `{"detail": [...]}` 422 for main-app routes; the main app's `{"code","message"}` shape for the sidecar; a catch-all 500 row for the sidecar.
