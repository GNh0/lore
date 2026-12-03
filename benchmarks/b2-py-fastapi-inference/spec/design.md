# B2 design: LensDock (Python FastAPI image analysis and model inference service)

Benchmark id `b2-py-fastapi-inference`. LORE project id `lensdock`. LORE profile `generic`.
Everything here is invented: company Dalmaru Vision, product LensDock, every table, host and person name.
The implementer writes exactly what this file states. Where this file is silent, choose the plainest code and add no behavior, no error message and no outside call that is not listed here.
The app's messages to callers and operators are Korean and must be copied character for character.

## 1. Scenario

Dalmaru Vision sells LensDock to partner apps ("clients"). A client uploads a photo over HTTP with an API key, then asks for an analysis with a named model. LensDock stores the photo in an S3-compatible object store, records an analysis job in PostgreSQL and puts a message on a Redis queue. A worker process takes the message, sends the photo to an external vision model API, stores the predictions and notifies the client's registered webhooks. Scheduled jobs in the worker clean up expired images, close stuck jobs, retry failed webhook deliveries, mail a daily digest and write a monthly usage report to a shared folder. Operators use the `lensdock-admin` CLI.

## 2. Runtime processes

| Process | Started by | Entry |
|---|---|---|
| API | `uvicorn lensdock.main:app` | `src/lensdock/main.py` `create_app()` |
| Worker (queue consumer + scheduler thread) | console script `lensdock-worker` | `src/lensdock/worker/main.py` `main` |
| Thumbnail sidecar (separate HTTP service, same repository) | `uvicorn lensdock.images.thumb_app:thumb_app --port 8101` | `src/lensdock/images/thumb_app.py` |
| Admin CLI | console script `lensdock-admin` | `src/lensdock/admin/cli.py` `app` (Typer) |
| Hash child process (stdio, same repository) | started per call by `compute_phash` with `python -m lensdock.tools.hash_worker` | `src/lensdock/tools/hash_worker.py` |

`pyproject.toml` `[project.scripts]` declares exactly two scripts: `lensdock-worker = "lensdock.worker.main:main"` and `lensdock-admin = "lensdock.admin.cli:app"`.

## 3. Folder tree (every file)

```
b2-py-fastapi-inference/
├─ pyproject.toml              setuptools, src layout, pinned deps, [project.scripts], pytest config
├─ README.md                   Korean/English mix; contains the deliberate wrong statements of §10
├─ .env.example                setting names with invented addresses (§5.2)
├─ .gitignore                  .venv/, __pycache__/, *.pyc, .pytest_cache/, var/, *.egg-info/, .env
├─ alembic.ini                 script_location = migrations; sqlalchemy.url left empty (env.py reads Settings)
├─ Dockerfile                  python:3.14-slim, pip install ., CMD uvicorn lensdock.main:app
├─ docker-compose.yml          services api, worker, thumbsvc, postgres, redis, objectstore (invented hosts, §5.2)
├─ deploy/
│  ├─ nginx.conf               reverse proxy in front of the API (the program never calls it)
│  ├─ crontab.txt              stale: one commented line "0 2 * * * lensdock-admin purge-images" (no such command exists)
│  └─ push_image.sh            docker build + docker push to $REGISTRY_URL (deployment only)
├─ migrations/
│  ├─ env.py                   target_metadata = Base.metadata; URL from get_settings().database_url
│  ├─ script.py.mako
│  └─ versions/
│     ├─ 0001_initial.py       client_app, image_asset (no phash), analysis_job (no retry_of), analysis_result
│     ├─ 0002_webhooks.py      webhook_subscription, webhook_delivery, client_app.contact_email
│     ├─ 0003_sequence_audit.py job_sequence, audit_log
│     └─ 0004_model_catalog.py model_catalog, image_asset.phash
├─ scripts/
│  └─ seed_demo.py             inserts demo clients and models through SessionLocal; run by hand only
├─ examples/
│  └─ send_sample.py           uploads a sample picture with httpx to $LENSDOCK_BASE_URL; fetches the picture from https://samples.dalmaru.example/cat.jpg
├─ src/lensdock/
│  ├─ __init__.py              __version__ = "1.6.2"
│  ├─ main.py                  create_app, router registration, exception handlers, health
│  ├─ core/
│  │  ├─ __init__.py
│  │  ├─ config.py             Settings (pydantic-settings), get_settings
│  │  ├─ db.py                 Base, engine, SessionLocal, meter_engine, get_db
│  │  ├─ models.py             JobSequence, AuditLog
│  │  ├─ errors.py             AppError hierarchy, register_exception_handlers
│  │  ├─ security.py           hash_api_key, new_api_key, require_client
│  │  ├─ audit.py              write_audit
│  │  ├─ numbering.py          next_job_no
│  │  ├─ base_repository.py    BaseRepository
│  │  ├─ retry.py              retry_on decorator
│  │  └─ logging.py            configure_logging
│  ├─ integrations/
│  │  ├─ __init__.py
│  │  ├─ object_store.py       ObjectStore protocol, ObjectStoreError, S3ObjectStore, get_object_store
│  │  ├─ memory_store.py       InMemoryObjectStore (tests only)
│  │  ├─ vision_client.py      VisionModelClient, VisionError family, get_vision_client
│  │  ├─ thumbnail_client.py   ThumbnailClient, ThumbnailError
│  │  ├─ imgprobe.py           probe_image, ProbeError, ImageInfo
│  │  ├─ hasher.py             compute_phash
│  │  ├─ queue.py              JobQueue, get_queue
│  │  ├─ mailer.py             send_ops_alert
│  │  └─ meter.py              record_usage, fetch_monthly_usage
│  ├─ images/
│  │  ├─ __init__.py
│  │  ├─ models.py             ImageAsset
│  │  ├─ schemas.py            ImageOut, ImageList, DownloadOut
│  │  ├─ repository.py         ImageRepository(BaseRepository)
│  │  ├─ service.py            ImageService
│  │  ├─ router.py             router = APIRouter(prefix="/v1/images")
│  │  └─ thumb_app.py          thumb_app = FastAPI() (sidecar)
│  ├─ analyses/
│  │  ├─ __init__.py
│  │  ├─ models.py             AnalysisJob, AnalysisResult, ModelCatalog
│  │  ├─ schemas.py            AnalysisCreate, AnalysisOut, AnalysisDetail, AnalysisList, ModelOut, STATUS_NAMES
│  │  ├─ repository.py         JobRepository(BaseRepository), ModelRepository(BaseRepository)
│  │  ├─ service.py            AnalysisService
│  │  ├─ router.py             router, models_router, legacy_router (never included)
│  │  ├─ runner.py             run_analysis and its private helpers
│  │  └─ postprocess.py        post_labels, post_boxes, post_ocr
│  ├─ webhooks/
│  │  ├─ __init__.py
│  │  ├─ models.py             WebhookSubscription, WebhookDelivery
│  │  ├─ schemas.py            SubscriptionCreate, SubscriptionUpdate, SubscriptionOut, DeliveryOut, TestResult
│  │  ├─ repository.py         SubscriptionRepository(BaseRepository), DeliveryRepository(BaseRepository)
│  │  ├─ service.py            WebhookService
│  │  ├─ router.py             router = APIRouter(prefix="/v1/webhooks")
│  │  └─ sender.py             post_signed, deliver_delivery
│  ├─ worker/
│  │  ├─ __init__.py
│  │  ├─ main.py               main, process_next, HANDLERS, _dead_letter
│  │  ├─ handlers.py           handle_analysis_job, handle_webhook_delivery, handle_thumbnail
│  │  ├─ scheduler.py          build_scheduler
│  │  └─ jobs.py               the six scheduled jobs and the unregistered sync_quota_overrides
│  ├─ admin/
│  │  ├─ __init__.py
│  │  ├─ models.py             ClientApp
│  │  ├─ cli.py                Typer app and the nine commands
│  │  └─ reports.py            write_usage_report
│  └─ tools/
│     ├─ __init__.py
│     └─ hash_worker.py        stdio child: digest of stdin
└─ tests/
   ├─ conftest.py              settings, SQLite files, DDL of quota_override and usage_ledger, fakes wiring
   ├─ fakes.py                 fake vision transport, fake SMTP, fake imgprobe result
   ├─ test_images.py  test_analyses.py  test_webhooks.py  test_worker.py  test_jobs.py  test_cli.py  test_core.py  test_thumb_app.py
```

LORE modules are the feature packages `images`, `analyses`, `webhooks`, `worker`, `admin`; shared code is `core` and `integrations`; `main.py` belongs to no module (`_`).

## 4. Conventions (and the deliberate inconsistencies)

- Python 3.14, synchronous SQLAlchemy 2 ORM (`Session`), synchronous route functions (`def`), `httpx` sync calls.
- Layering per feature package: `router.py` (HTTP only) → `service.py` (rules, commits) → `repository.py` (queries). Routes get the service through a `Depends` factory in the router file (`get_image_service`, `get_analysis_service`, `get_webhook_service`), each built from `Depends(get_db)` and the integration factories.
- Services call `db.commit()` themselves. `get_db` only rolls back on an exception and closes.
- All main-app errors are `AppError` subclasses raised from services; `main.py` turns them into `{"code": ..., "message": ...}`.
- Timestamps are naive UTC (`datetime.now(timezone.utc).replace(tzinfo=None)` through a helper `utcnow()` in `core/db.py`).
- Status columns are one-letter codes compared as string literals in code. There is no code master table.
- Inconsistencies that must be kept:
  1. `images/router.py` and `webhooks/router.py` put the prefix in `APIRouter(prefix=...)`; `analyses/router.py` declares `router = APIRouter()` and `models_router = APIRouter()` and `main.py` adds the prefixes `/v1/analyses` and `/v1/models` in `include_router`.
  2. Every `/v1` route takes `client: ClientApp = Depends(require_client)` except `list_models`, which has no authentication at all.
  3. `upload_image` swallows a queue failure; `submit_analysis`, `retry_analysis`, `redeliver` do not catch it.
  4. The sidecar `thumb_app` raises `fastapi.HTTPException` (body `{"detail": ...}`) and has none of the main app's exception handlers.
  5. The retry route creates a new job row; the CLI `requeue-jobs` reuses the old row.
  6. `ClientApp` lives in `admin/models.py`, although every module uses it.

## 5. Settings

### 5.1 `core/config.py`

`class Settings(BaseSettings)` with `model_config = SettingsConfigDict(env_file=".env", extra="ignore")`, no env prefix. `get_settings()` is `@lru_cache`. Field names are the lower-case env names.

| Env name | Default | Read by |
|---|---|---|
| `APP_ENV` | `"local"` | `create_subscription` (https rule) |
| `DATABASE_URL` | `None` | `Settings.database_url` property: when set it is used as is (tests) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` | `"localhost"`, `5432`, `"lensdock"`, `""` | `database_url` |
| `DB_NAME` | `"lensdock_core"` | `database_url` → `postgresql+psycopg://{user}:{password}@{host}:{port}/{name}` |
| `METER_DATABASE_URL` | `None` | `Settings.meter_database_url` property (tests) |
| `METER_DB_HOST`, `METER_DB_PORT`, `METER_DB_USER`, `METER_DB_PASSWORD` | `"localhost"`, `5432`, `"meter_rw"`, `""` | `meter_database_url` |
| `METER_DB_NAME` | `"meterhub_db"` | `meter_database_url` |
| `METER_ENABLED` | `True` | `record_usage` |
| `OBJECT_STORE_ENDPOINT_URL` | `"http://localhost:9000"` | `get_object_store` |
| `OBJECT_STORE_BUCKET` | `"lensdock-images"` | `S3ObjectStore` |
| `OBJECT_STORE_ACCESS_KEY`, `OBJECT_STORE_SECRET_KEY` | `""` | `S3ObjectStore` |
| `OBJECT_STORE_BACKEND` | `"s3"` | `get_object_store`: `"memory"` selects `InMemoryObjectStore` (tests only) |
| `QUEUE_BROKER_URL` | `"redis://localhost:6379/0"` | `get_queue` |
| `JOB_QUEUE_KEY` | `"lensdock:jobs"` | `JobQueue` |
| `VISION_MODEL_API_URL` | `"http://localhost:8200"` | `get_vision_client` |
| `VISION_MODEL_API_KEY` | `""` | `get_vision_client` |
| `VISION_TIMEOUT_SECONDS` | `20` | `get_vision_client` |
| `THUMBNAIL_SERVICE_URL` | `"http://127.0.0.1:8101"` | `ThumbnailClient` |
| `THUMBNAIL_MAX_EDGE` | `256` | `handle_thumbnail` |
| `IMGPROBE_BIN` | `"imgprobe"` | `probe_image` |
| `REPORT_SHARE_DIR` | `""` | `write_usage_report` |
| `DEAD_LETTER_DIR` | `"./var/dead-letter"` | worker `_dead_letter` |
| `OPS_ALERT_GATEWAY` | `""` (`host:port` of the SMTP relay) | `send_ops_alert` |
| `OPS_ALERT_FROM`, `OPS_ALERT_TO` | `"lensdock@dalmaru.example"`, `""` (comma list) | `send_ops_alert` |
| `MAX_UPLOAD_BYTES` | `10485760` | `upload_image` |
| `DEFAULT_RETENTION_DAYS`, `MAX_RETENTION_DAYS` | `30`, `365` | `upload_image` |
| `RESULT_RETENTION_DAYS` | `180` | `archive_old_jobs` |
| `WEBHOOK_TIMEOUT_SECONDS` | `5` | `post_signed` |
| `WEBHOOK_MAX_ATTEMPTS` | `5` | `deliver_delivery` |
| `STALE_RUNNING_MINUTES`, `ORPHAN_QUEUED_MINUTES` | `30`, `10` | `reap_stale_jobs` |
| `CLEANUP_HOUR` | `2` | **nothing** (declared, never read; README claims it sets the cleanup time) |

### 5.2 Invented addresses that must appear only in `.env.example`, `docker-compose.yml` and the `config.py` defaults

`.env.example` (exact lines, among the other names with empty or harmless values):

```
DB_HOST=pg-core.lensdock.internal
DB_NAME=lensdock_core
DB_PASSWORD=change-me-Core!23
METER_DB_HOST=pg-meter.dalmaru.internal
METER_DB_NAME=meterhub_db
METER_DB_PASSWORD=change-me-Meter!45
OBJECT_STORE_ENDPOINT_URL=https://objects.lensdock.internal:9443
OBJECT_STORE_ACCESS_KEY=LDKEXAMPLEACCESS01
OBJECT_STORE_SECRET_KEY=ldk-example-secret-0000000000
# memory: tests only
OBJECT_STORE_BACKEND=s3
QUEUE_BROKER_URL=redis://queue.lensdock.internal:6379/0
VISION_MODEL_API_URL=https://api.orvix-vision.example
VISION_MODEL_API_KEY=ovx-example-key-000000
THUMBNAIL_SERVICE_URL=http://thumbsvc.lensdock.internal:8101
IMGPROBE_BIN=/opt/imgprobe/bin/imgprobe
REPORT_SHARE_DIR=//fs01.dalmaru.internal/finance/lensdock-usage
OPS_ALERT_GATEWAY=smtp-relay.dalmaru.internal:2525
OPS_ALERT_TO=ops-oncall@dalmaru.example,lead.mirae@dalmaru.example
CLEANUP_HOUR=2
```

`docker-compose.yml` uses the service names `postgres`, `redis`, `objectstore`, `thumbsvc` as hosts and passes `THUMBNAIL_SERVICE_URL=http://thumbsvc:8101`.

## 6. Database

Two databases. The main one is named by `DB_NAME` (`lensdock_core`) and is declared by the ORM models and the Alembic migrations. The second is named by `METER_DB_NAME` (`meterhub_db`), belongs to another team, and has no model and no migration in this repository.

### 6.1 Main database `lensdock_core`: ORM models (`Base` from `core/db.py`)

All `__tablename__` values are as written. Types are SQLAlchemy `String(n)`, `Integer`, `Float`, `Boolean`, `DateTime`, `Text`.

| Table (model, file) | Columns (PK first) |
|---|---|
| `client_app` (`ClientApp`, `admin/models.py`) | `id` Integer PK autoincrement · `code` String(12) unique · `name` String(100) · `api_key_hash` String(64) unique · `status` String(1) · `plan` String(1) · `monthly_quota` Integer · `created_at` DateTime · `updated_at` DateTime null |
| `image_asset` (`ImageAsset`, `images/models.py`) | `id` String(32) PK · `client_id` Integer FK client_app.id · `object_key` String(300) · `thumb_key` String(300) null · `original_name` String(255) null · `label` String(100) null · `content_type` String(50) · `size_bytes` Integer · `width` Integer null · `height` Integer null · `sha256` String(64) · `phash` String(16) null · `status` String(1) · `expires_at` DateTime · `created_at` DateTime · `deleted_at` DateTime null |
| `model_catalog` (`ModelCatalog`, `analyses/models.py`) | `code` String(50) PK · `name` String(100) · `provider_model` String(100) · `postprocessor` String(30) null · `max_pixels` Integer · `enabled` Boolean · `created_at` DateTime |
| `analysis_job` (`AnalysisJob`, `analyses/models.py`) | `id` Integer PK autoincrement · `job_no` String(24) unique · `client_id` Integer FK · `image_id` String(32) FK image_asset.id · `model_code` String(50) · `status` String(1) · `priority` Integer · `attempt` Integer · `error_code` String(30) null · `error_message` String(300) null · `external_ref` String(64) null · `callback_state` String(1) · `retry_of` Integer null · `requested_at` DateTime · `started_at` DateTime null · `finished_at` DateTime null |
| `analysis_result` (`AnalysisResult`, `analyses/models.py`) | `id` Integer PK autoincrement · `job_id` Integer FK analysis_job.id · `rank` Integer · `label` String(100) · `score` Float · `bbox` String(100) null · `created_at` DateTime |
| `webhook_subscription` (`WebhookSubscription`, `webhooks/models.py`) | `id` Integer PK autoincrement · `client_id` Integer FK · `target_url` String(500) · `secret` String(64) · `events` String(200) · `status` String(1) · `fail_count` Integer · `created_at` DateTime · `updated_at` DateTime null |
| `webhook_delivery` (`WebhookDelivery`, `webhooks/models.py`) | `id` Integer PK autoincrement · `subscription_id` Integer FK webhook_subscription.id · `job_id` Integer null FK analysis_job.id · `event` String(40) · `payload` Text · `status` String(1) · `attempt` Integer · `response_code` Integer null · `last_error` String(200) null · `next_retry_at` DateTime null · `created_at` DateTime · `delivered_at` DateTime null |
| `job_sequence` (`JobSequence`, `core/models.py`) | `seq_date` String(8) PK · `last_no` Integer |
| `audit_log` (`AuditLog`, `core/models.py`) | `id` Integer PK autoincrement · `actor` String(50) · `action` String(50) · `target_type` String(30) · `target_id` String(64) · `detail` String(500) null · `created_at` DateTime |

`WebhookSubscription.deliveries = relationship("WebhookDelivery", cascade="all, delete-orphan", back_populates="subscription")`. Deleting a subscription object through the ORM therefore deletes its delivery rows; no code spells that delete.

Above `AnalysisJob.status` in `analyses/models.py` there is this (wrong) comment, to be copied as is:
`# status: Q=queued, R=running, D=done, F=failed, C=completed`

### 6.2 Drift between models and migrations (deliberate)

| Item | Models | Migrations |
|---|---|---|
| `analysis_job.retry_of` | present | **absent** (no migration adds it) |
| `client_app.contact_email` String(200) null | **absent** | added by `0002_webhooks.py` |
| `quota_override` | no model | no migration |

### 6.3 `quota_override` (main database, declared nowhere in `src/` or `migrations/`)

Read only by raw SQL in `AnalysisService._quota_limit`. Columns the query names: `client_id`, `monthly_limit`, `valid_until`. `README.md` says "한도 예외는 DBA가 `quota_override` 테이블에 직접 넣습니다." The only DDL is in `tests/conftest.py`:
`CREATE TABLE quota_override (client_id INTEGER PRIMARY KEY, monthly_limit INTEGER NOT NULL, valid_until DATE NOT NULL, memo TEXT)`.

### 6.4 Second database `meterhub_db`

`core/db.py` builds `meter_engine = create_engine(settings.meter_database_url)`. Table `usage_ledger` is used only through raw SQL in `integrations/meter.py`. Columns the statements name: `client_code`, `job_no`, `model_code`, `units`, `occurred_at`. The only DDL is in `tests/conftest.py`:
`CREATE TABLE usage_ledger (id INTEGER PRIMARY KEY, client_code TEXT, job_no TEXT, model_code TEXT, units INTEGER, occurred_at TIMESTAMP)`.

### 6.5 Code values (set and compared as literals)

| Column | Value | Meaning | Set by |
|---|---|---|---|
| `client_app.status` | `A` | active | `create_client`, `suspend_client --resume` |
| | `S` | suspended | `suspend_client` |
| | `D` | deleted by purge | `purge_client` |
| `client_app.plan` | `F` / `P` | free / paid (stored only) | `create_client` |
| `client_app.monthly_quota` | `0` | unlimited | compared in `submit_analysis` |
| `image_asset.status` | `A` | active | `upload_image` |
| | `D` | delete requested by the client; the stored object still exists | `delete_image` |
| | `X` | expired or deleted and the stored objects were removed | `purge_expired_images` |
| | `X` | hidden because the client was purged; the stored objects are **not** removed | `purge_client` |
| `analysis_job.status` | `Q` | queued | `submit_analysis`, `retry_analysis`, `requeue_jobs`, `run_analysis` (rate-limit requeue) |
| | `R` | running | `run_analysis` |
| | `D` | done | `run_analysis` |
| | `F` | failed | `run_analysis` |
| | `C` | canceled by the client (`error_code` `CANCELED`) | `cancel_analysis` |
| | `C` | closed because it ran longer than the limit (`error_code` `TIMEOUT`) | `reap_stale_jobs` |
| | `C` | closed because the client was purged (`error_code` `CLIENT_PURGED`) | `purge_client` |
| `analysis_job.callback_state` | `N` / `P` / `S` / `F` | no subscription / delivery pending / a delivery succeeded / a delivery was given up | `submit_analysis` (`N`), `run_analysis` (`N`,`P`), `deliver_delivery` (`S`,`F`) |
| `webhook_subscription.status` | `A` | active | `create_subscription`, `update_subscription` |
| | `P` | paused by the client | `update_subscription` |
| | `D` | disabled automatically | `retry_failed_deliveries` (fail_count ≥ 10), `deliver_delivery` (HTTP 410) |
| `webhook_delivery.status` | `P` | waiting to be sent | `run_analysis`, `redeliver`, `retry_failed_deliveries`, `redeliver_dead` |
| | `S` | delivered | `deliver_delivery` |
| | `F` | failed, retry scheduled | `deliver_delivery` |
| | `D` | dead (given up) | `deliver_delivery` |

`analyses/schemas.py` holds `STATUS_NAMES = {"Q": "대기", "R": "처리 중", "D": "완료", "F": "실패", "C": "취소"}`; `AnalysisOut.status_name` is filled from it, so a job closed by the reaper or by a purge is also shown as "취소".

## 7. Shared code

### 7.1 `core/db.py`

- `engine = create_engine(settings.database_url, pool_pre_ping=True)`; `SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)`; `meter_engine = create_engine(settings.meter_database_url, pool_pre_ping=True)`.
- `get_db()`:
  ```python
  def get_db():
      db = SessionLocal()
      try:
          yield db
      except Exception:
          db.rollback()
          raise
      finally:
          db.close()
  ```
- `utcnow()` returns naive UTC now.

### 7.2 `core/errors.py` and the handlers in `main.py`

```python
class AppError(Exception):
    status_code = 400
    code = "BAD_REQUEST"
    def __init__(self, message: str, *, code: str | None = None):
        super().__init__(message); self.message = message
        if code: self.code = code
class UnauthorizedError(AppError):      status_code = 401; code = "UNAUTHORIZED"
class ForbiddenError(AppError):         status_code = 403; code = "FORBIDDEN"
class QuotaExceededError(ForbiddenError): status_code = 429; code = "QUOTA_EXCEEDED"
class NotFoundError(AppError):          status_code = 404; code = "NOT_FOUND"
class ConflictError(AppError):          status_code = 409; code = "CONFLICT"
class GoneError(AppError):              status_code = 410; code = "GONE"
class PayloadTooLargeError(AppError):   status_code = 413; code = "PAYLOAD_TOO_LARGE"
class UnsupportedMediaError(AppError):  status_code = 415; code = "UNSUPPORTED_MEDIA"
class UpstreamError(AppError):          status_code = 502; code = "UPSTREAM_ERROR"
```

`register_exception_handlers(app)` (called from `create_app`) registers three handlers on the main app only:

| Exception | Response |
|---|---|
| `AppError` | status `exc.status_code`, body `{"code": exc.code, "message": exc.message}` |
| `RequestValidationError` | 422, body `{"code": "INVALID_REQUEST", "message": "요청 값이 올바르지 않습니다.", "fields": [...]}` where each item is the dotted `loc` of one error (`"body.image_id"`, `"query.limit"`) |
| `Exception` (catch-all) | logs the traceback; 500, body `{"code": "INTERNAL", "message": "서버 오류가 발생했습니다."}` |

### 7.3 `core/security.py`

- `hash_api_key(key) -> str`: `hashlib.sha256(key.encode()).hexdigest()`.
- `new_api_key() -> str`: `"ld_" + secrets.token_urlsafe(24)`.
- `require_client(x_api_key: str | None = Header(default=None, alias="X-Api-Key"), db: Session = Depends(get_db)) -> ClientApp`:
  1. header missing or empty → `UnauthorizedError("API 키가 필요합니다.")`
  2. `select(ClientApp).where(ClientApp.api_key_hash == hash_api_key(x_api_key))` → no row → `UnauthorizedError("유효하지 않은 API 키입니다.")`
  3. `client.status != "A"` → `ForbiddenError("사용이 중지된 고객입니다.")`
  4. returns the row.
  This is a FastAPI dependency, not a route. Every authenticated route reads `client_app` (`api_key_hash`, `status`) through it and can return these three errors.

### 7.4 `core/audit.py` — unit `core.write_audit` (routine)

`def write_audit(actor: str, action: str, target_type: str, target_id: str, detail: str | None = None) -> None`

- Opens its **own** session `SessionLocal()`, adds one `AuditLog(actor, action, target_type, target_id, detail=(detail or None), created_at=utcnow())`, commits, closes. `detail` longer than 500 characters is cut to 500.
- `except SQLAlchemyError`: logs `"audit write failed"` with the exception, rolls back; never raises.
- Transaction: its own, committed inside the function. A rollback or failure in the caller does not remove the row, and a failure here does not affect the caller.
- Callers (each passes literals as listed in the caller's section): `submit_analysis`, `cancel_analysis`, `delete_image`, `create_subscription`, `delete_subscription`, `create_client`, `rotate_key`, `suspend_client`, `purge_client`, `sync_models`.
- Returns nothing. Errors: none passed on.

### 7.5 `core/numbering.py` — unit `core.next_job_no` (routine)

```python
def next_job_no(now: datetime = utcnow()) -> str:
```

- The default `utcnow()` is evaluated **once, when the module is imported**. No caller passes `now`, so the date part of every number is the UTC date on which the process started, not the date of the request. Keep this exactly; do not "fix" it.
- Steps: `seq_date = now.strftime("%Y%m%d")`; opens its **own** session; `row = session.execute(select(JobSequence).where(JobSequence.seq_date == seq_date).with_for_update()).scalar_one_or_none()`; no row → add `JobSequence(seq_date=seq_date, last_no=1)`; else `row.last_no += 1`; commit; close; return `f"AN-{seq_date}-{last_no:06d}"`.
- Reads/writes `job_sequence` (`seq_date`, `last_no`).
- Transaction: its own, committed before it returns. When the caller fails afterwards the number is not given back (gap).
- Errors: none of its own; a database failure propagates as `SQLAlchemyError`.
- Callers: `AnalysisService.submit` (`submit_analysis`), `AnalysisService.retry` (`retry_analysis`).

### 7.6 `core/base_repository.py`

```python
class BaseRepository(Generic[T]):
    model: type[T]
    def __init__(self, db: Session): self.db = db
    def get(self, id_): return self.db.get(self.model, id_)
    def add(self, obj): self.db.add(obj); self.db.flush(); return obj
    def delete(self, obj): self.db.delete(obj); self.db.flush()      # hard delete
```

- `ImageRepository(BaseRepository[ImageAsset])` **overrides** both:
  - `get(self, image_id, client_id=None)`: `select(ImageAsset).where(ImageAsset.id == image_id, ImageAsset.status == "A")`, plus `ImageAsset.client_id == client_id` when given. Rows with status `D` or `X` are not found.
  - `delete(self, obj)`: soft delete — `obj.status = "D"; obj.deleted_at = utcnow(); self.db.flush()`. No SQL DELETE.
  - also `find_by_sha(client_id, sha256)` (status `A` only), `list_for_client(client_id, status, limit, offset)`, `count_for_client(client_id, status)`.
- `SubscriptionRepository`, `DeliveryRepository`, `JobRepository`, `ModelRepository` inherit `get`, `add`, `delete` unchanged and add query helpers named in the unit sections.

### 7.7 `core/retry.py`

`retry_on(exc_type, attempts=3, delay=0.2)`: decorator; calls the function up to `attempts` times, sleeping `delay` seconds between tries, re-raising the last `exc_type`. Applied to `S3ObjectStore.put_object` and `S3ObjectStore.get_object` as `@retry_on(ObjectStoreError, attempts=3, delay=0.2)`. Not applied to `delete_object` or `presign_get`.

### 7.8 Integrations

**`integrations/object_store.py`** — connection `api/object-store` (setting `OBJECT_STORE_ENDPOINT_URL`; S3-compatible HTTP, reached with `boto3`).

- `class ObjectStoreError(Exception)`.
- `class S3ObjectStore`: `__init__(endpoint_url, bucket, access_key, secret_key)` builds `boto3.client("s3", endpoint_url=..., aws_access_key_id=..., aws_secret_access_key=..., region_name="us-east-1")`.
  - `put_object(key: str, data: bytes, content_type: str) -> None`
  - `get_object(key: str) -> bytes`
  - `delete_object(key: str) -> None`
  - `presign_get(key: str, expires_in: int) -> str` (`generate_presigned_url("get_object", ...)`)
  - each wraps `botocore.exceptions.BotoCoreError` and `ClientError` into `ObjectStoreError(str(exc))`.
- `@lru_cache def get_object_store()`: `settings.object_store_backend == "memory"` → `InMemoryObjectStore()` from `memory_store.py`; otherwise `S3ObjectStore(...)`. This is the only place the adapter is chosen.
- `memory_store.py` `InMemoryObjectStore`: a dict; `get_object`/`delete_object` of a missing key raise `ObjectStoreError("no such key")`; `presign_get` returns `f"memory://{key}?expires_in={expires_in}"`. Its module docstring: `"""In-memory object store. Tests only."""`

**`integrations/queue.py`** — connection `api/queue-broker` (setting `QUEUE_BROKER_URL`; Redis).

- `class JobQueue`: `__init__(client, key)`.
  - `enqueue(job_type: str, payload: dict, *, priority: int = 5) -> None`: message `{"type": job_type, **payload, "enqueued_at": utcnow().isoformat()}` as JSON; `priority >= 8` → `client.rpush(key, msg)` (taken first); otherwise `client.lpush(key, msg)`.
  - `pop(timeout: int = 5) -> dict | None`: `client.brpop(key, timeout=timeout)`; `None` → `None`; else `json.loads` of the value.
  - `ping() -> bool`: `client.ping()`.
- `@lru_cache def get_queue()`: `JobQueue(redis.Redis.from_url(settings.queue_broker_url), settings.job_queue_key)`.
- No method catches `redis.RedisError`.

**`integrations/vision_client.py`** — connection `api/vision-model` (setting `VISION_MODEL_API_URL`; the external Orvix vision API).

- Exceptions: `VisionError(Exception)`; `VisionTimeout(VisionError)`; `VisionRateLimited(VisionError)`; `VisionRejected(VisionError)` with attribute `code: str | None`.
- `class VisionModelClient`: `__init__(base_url, api_key, timeout)`.
  - `infer(model: str, image_bytes: bytes, content_type: str) -> dict`: `POST {base_url}/v1/infer`, multipart file field `image`, form field `model`, header `Authorization: Bearer {api_key}`, timeout `timeout`. `httpx.TimeoutException` → `VisionTimeout("timeout")`; any other `httpx.HTTPError` → `VisionError(str(exc))`; status 429 → `VisionRateLimited("rate limited")`; status ≥ 500 → `VisionError(f"upstream {status}")`; other status ≥ 400 → `VisionRejected` with `code = body.get("error")` when the body is a JSON object, else `None`; 200 → the JSON body `{"request_id": str, "predictions": [{"label": str, "score": float, "box": [x, y, w, h] | null}], "units": int}`.
  - `list_models() -> list[dict]`: `GET {base_url}/v1/models`, same header; non-200 or `httpx.HTTPError` → `VisionError`; returns `body["models"]`, items `{"id": str, "display_name": str, "kind": str, "max_pixels": int}`.
- `def get_vision_client() -> VisionModelClient` builds it from the three settings.

**`integrations/thumbnail_client.py`** — connection `api/thumbnail` (setting `THUMBNAIL_SERVICE_URL`; the sidecar of this repository, reached over HTTP).

- `class ThumbnailError(Exception)`.
- `class ThumbnailClient`: `__init__(base_url=None)` (default from settings); `render(image_bytes: bytes, content_type: str, max_edge: int) -> bytes`: `POST {base_url}/render?max_edge={max_edge}` with the raw bytes as body and `Content-Type: {content_type}`, timeout 10 s; `httpx.HTTPError` or status ≠ 200 → `ThumbnailError(...)`; returns the response bytes.

**`integrations/imgprobe.py`** — connection `process/imgprobe` (setting `IMGPROBE_BIN`; a separately installed program).

- `@dataclass ImageInfo(width: int, height: int, format: str)`; `class ProbeError(Exception)`.
- `probe_image(data: bytes) -> ImageInfo`: `subprocess.run([settings.imgprobe_bin, "--json", "-"], input=data, capture_output=True, timeout=5)`.
  - `subprocess.TimeoutExpired` → `ProbeError("timeout")`.
  - return code ≠ 0 → `ProbeError(first line of stderr decoded, or "probe failed")`.
  - stdout is not JSON with integer `width` and `height` → `ProbeError("bad output")`.
  - `FileNotFoundError` (program not installed) is **not caught**.

**`integrations/hasher.py`** — the stdio child of this repository (no connection).

- `compute_phash(data: bytes) -> str | None`: `subprocess.run([sys.executable, "-m", "lensdock.tools.hash_worker"], input=data, capture_output=True, timeout=10)`; return code 0 and stdout JSON with `phash` → that string; anything else (`TimeoutExpired`, `OSError`, non-zero code, bad JSON) → logs a warning and returns `None`.
- `tools/hash_worker.py` `main()`: reads all of `sys.stdin.buffer`, prints `{"phash": hashlib.blake2b(data, digest_size=8).hexdigest()}` and exits 0; empty input → prints nothing, exits 2. The value is a plain content digest, not a perceptual hash; the column and function keep the name `phash`.

**`integrations/mailer.py`** — connection `mail/ops-alert` (setting `OPS_ALERT_GATEWAY`; SMTP relay that mails the operators).

- `send_ops_alert(subject: str, body: str) -> bool`: `OPS_ALERT_GATEWAY` or `OPS_ALERT_TO` empty → logs `"ops alert skipped"` and returns `False`. Otherwise builds an `EmailMessage` (`Subject: "[LensDock] " + subject`, `From: OPS_ALERT_FROM`, `To:` the comma list), `smtplib.SMTP(host, port, timeout=10)` as a context manager, `send_message`. `except (smtplib.SMTPException, OSError)`: logs, returns `False`. Success returns `True`. No authentication, no TLS.

**`integrations/meter.py`** — connection `db/meterhub` (setting `METER_DB_NAME`, value `meterhub_db`).

- `record_usage(client_code: str, job_no: str, model_code: str, units: int) -> None`: `METER_ENABLED` false → return. Else
  `with meter_engine.begin() as conn: conn.execute(text("INSERT INTO usage_ledger (client_code, job_no, model_code, units, occurred_at) VALUES (:client_code, :job_no, :model_code, :units, :occurred_at)"), {...})` with `occurred_at = utcnow()`. `except SQLAlchemyError`: logs `"usage record failed"`, does not raise.
- `fetch_monthly_usage(start: datetime, end: datetime) -> list[Row]`:
  `SELECT client_code, model_code, COUNT(*) AS jobs, SUM(units) AS units FROM usage_ledger WHERE occurred_at >= :start AND occurred_at < :end GROUP BY client_code, model_code ORDER BY client_code, model_code`. Errors propagate.

## 8. Units

Format of each unit: **Start**, **Inputs**, **Steps** (branches in order), **Reads**, **Writes**, **Transaction**, **Outputs**, **Errors** (condition → what the caller gets; messages exact), **Outside calls**.

"AUTH" in Inputs/Errors means: header `X-Api-Key` (required) checked by `require_client` (§7.3) with its three errors — 401 `API 키가 필요합니다.`, 401 `유효하지 않은 API 키입니다.`, 403 `사용이 중지된 고객입니다.` — and a read of `client_app` (`api_key_hash`, `status`).
"422" means the validation handler of §7.2 answers 422 `요청 값이 올바르지 않습니다.` when a declared field fails its declared type or constraint.
"500" means the catch-all handler answers 500 `서버 오류가 발생했습니다.` for any exception not listed.
All main-app routes can return "500"; it is not repeated below.

### 8.1 Root

#### `main.health` — `GET /healthz` (`src/lensdock/main.py`, function `health`, registered with `@app.get("/healthz")` inside `create_app`)

- Start: HTTP GET `/healthz`; no authentication.
- Inputs: none.
- Steps: `db_ok`: `db.execute(text("SELECT 1"))` inside `try/except Exception` → `False` on failure. `queue_ok`: `get_queue().ping()` inside `try/except Exception` → `False` on failure. Both true → 200 `{"status": "ok", "db": true, "queue": true}`; otherwise 503 `{"status": "degraded", "db": <bool>, "queue": <bool>}`.
- Reads/Writes: none (no table). Transaction: none.
- Errors: a dependency is down → 503 with the body above (no message text).
- Outside calls: `db/lensdock_core` (ping query), `api/queue-broker` ping.

`create_app()` also: `app.include_router(images_router)`, `app.include_router(analyses_router, prefix="/v1/analyses")`, `app.include_router(models_router, prefix="/v1/models")`, `app.include_router(webhooks_router)`, and this commented line, to be copied as is:
`# app.include_router(legacy_router)  # /v0 removed in 1.4`

### 8.2 Module `images`

`router = APIRouter(prefix="/v1/images", tags=["images"])`.
`ImageOut` fields: `id`, `original_name`, `label`, `content_type`, `size_bytes`, `width`, `height`, `sha256`, `status`, `has_thumbnail` (`thumb_key is not None`), `expires_at`, `created_at`, and on `upload_image` only `duplicate: bool`; on `get_image` only `analysis_count: int`.

#### `images.upload_image` — `POST /v1/images` (`images/router.py` `upload_image`, service `ImageService.upload`)

- Start: HTTP POST, `multipart/form-data`.
- Inputs: AUTH; `file` (UploadFile, required); `retention_days` (Form int, optional); `label` (Form str, optional, max_length 100).
- Steps:
  1. `data = file.file.read()`; empty → `AppError("빈 파일입니다.", code="EMPTY_FILE")` (400).
  2. `len(data) > settings.max_upload_bytes` → `PayloadTooLargeError("파일 크기는 10MB를 넘을 수 없습니다.")` (413). Exactly `MAX_UPLOAD_BYTES` bytes is accepted. The text says 10MB whatever the setting is.
  3. `file.content_type` not in `{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}` → `UnsupportedMediaError("지원하지 않는 이미지 형식입니다.")` (415).
  4. `retention_days is None` → `settings.default_retention_days`; value `< 1` or `> settings.max_retention_days` → `AppError("보관 기간은 1일에서 365일 사이여야 합니다.", code="INVALID_RETENTION")` (400).
  5. `info = probe_image(data)`; `ProbeError` → `UnsupportedMediaError("이미지를 읽을 수 없습니다.")` (415). `FileNotFoundError` is not caught → "500".
  6. `sha = hashlib.sha256(data).hexdigest()`; `repo.find_by_sha(client.id, sha)` finds an active image → return it with status **200** and `duplicate: true`; nothing is stored or written.
  7. `phash = compute_phash(data)` (may be `None`).
  8. `image_id = uuid4().hex`; `object_key = f"{client.code}/{now:%Y}/{now:%m}/{image_id}{ext}"`.
  9. `store.put_object(object_key, data, content_type)`; `ObjectStoreError` → `UpstreamError("이미지 저장소에 저장하지 못했습니다.")` (502). (The adapter already tried 3 times.)
  10. `repo.add(ImageAsset(...))`, `db.commit()`.
  11. `try: queue.enqueue("image.thumbnail", {"image_id": image_id}) except redis.RedisError:` log a warning, continue.
  12. 201 `ImageOut` with `duplicate: false`.
- Reads: `image_asset` (`client_id`, `sha256`, `status`) for the duplicate check.
- Writes: INSERT `image_asset`: `id` = new uuid hex · `client_id` = authenticated client · `object_key` = built key · `original_name` = `file.filename` · `label` = `label` · `content_type` = `file.content_type` · `size_bytes` = `len(data)` · `width`, `height` = probe result · `sha256` = digest of the bytes · `phash` = hash child result · `status` = `"A"` · `expires_at` = now + `retention_days` days · `created_at` = now. `thumb_key`, `deleted_at` stay NULL.
- Transaction: one commit after the insert (step 10). The object is stored before the commit and is not removed when the commit fails. The enqueue is after the commit.
- Outputs: 201 new image; 200 existing image (`duplicate: true`).
- Errors: AUTH; 400 `빈 파일입니다.`; 413 `파일 크기는 10MB를 넘을 수 없습니다.`; 415 `지원하지 않는 이미지 형식입니다.`; 400 `보관 기간은 1일에서 365일 사이여야 합니다.`; 415 `이미지를 읽을 수 없습니다.`; 502 `이미지 저장소에 저장하지 못했습니다.`; 422 (missing `file`, non-integer `retention_days`, `label` over 100).
- Outside calls: `process/imgprobe` (probe), hash child (stdio, not a connection), `api/object-store` put, `api/queue-broker` enqueue (`image.thumbnail`).

#### `images.list_images` — `GET /v1/images` (`list_images`, `ImageService.list`)

- Inputs: AUTH; query `status` (str, default `"A"`, pattern `^[ADX]$`); `limit` (int, default 20, 1–100); `offset` (int, default 0, ≥ 0).
- Steps: `repo.list_for_client(client.id, status, limit, offset)` ordered by `created_at DESC, id DESC`; `repo.count_for_client(client.id, status)`.
- Reads: `image_asset` filtered by `client_id`, `status`. Writes: none. Transaction: none.
- Outputs: 200 `{"items": [ImageOut...], "total": int}`; an empty list is a normal result.
- Errors: AUTH; 422.

#### `images.get_image` — `GET /v1/images/{image_id}` (`get_image`, `ImageService.get`)

- Inputs: AUTH; path `image_id` (str).
- Steps: `repo.get(image_id, client.id)` (the override: status `A` only) → none → `NotFoundError("이미지를 찾을 수 없습니다.")`. `analysis_count = select(func.count()).where(AnalysisJob.image_id == image_id)`.
- Reads: `image_asset` (`id`, `client_id`, `status`), `analysis_job` (`image_id`) count. Writes: none.
- Outputs: 200 `ImageOut` with `analysis_count`.
- Errors: AUTH; 404 `이미지를 찾을 수 없습니다.` (also for a deleted or expired image and for another client's image).

#### `images.get_image_download` — `GET /v1/images/{image_id}/download` (`get_image_download`, `ImageService.download_link`)

The name says download; it returns a signed address, never the bytes.

- Inputs: AUTH; path `image_id`; query `variant` (str, default `"original"`, pattern `^(original|thumb)$`); `expires_in` (int, default 300, 60–3600).
- Steps: `repo.get(image_id, client.id)` → none → 404 `이미지를 찾을 수 없습니다.`; `image.expires_at <= utcnow()` → `GoneError("보관 기간이 지난 이미지입니다.")` (410); `variant == "thumb"` and `image.thumb_key is None` → `NotFoundError("썸네일이 아직 준비되지 않았습니다.", code="THUMB_NOT_READY")` (404); `url = store.presign_get(key, expires_in)`.
- Reads: `image_asset`. Writes: none.
- Outputs: 200 `{"url": str, "expires_in": int}`.
- Errors: AUTH; 404 `이미지를 찾을 수 없습니다.`; 410 `보관 기간이 지난 이미지입니다.`; 404 `썸네일이 아직 준비되지 않았습니다.`; 422. An `ObjectStoreError` from presign is not caught → "500".
- Outside calls: `api/object-store` presign.

#### `images.delete_image` — `DELETE /v1/images/{image_id}` (`delete_image`, `ImageService.delete`)

- Inputs: AUTH; path `image_id`.
- Steps:
  1. `repo.get(image_id, client.id)` → none → 404 `이미지를 찾을 수 없습니다.`
  2. `write_audit(client.code, "image.delete", "image_asset", image.id)` — committed here, before the check of step 3.
  3. a job of this image with status `Q` or `R` exists → `ConflictError("분석이 진행 중인 이미지는 삭제할 수 없습니다.")` (409). The audit row of step 2 stays.
  4. `repo.delete(image)` (the override: `status = "D"`, `deleted_at = now`), `db.commit()`.
  5. 204, empty body.
- Reads: `image_asset`, `analysis_job` (`image_id`, `status`).
- Writes: UPDATE `image_asset`: `status` = `"D"`, `deleted_at` = now. INSERT `audit_log` through `write_audit`. No row is deleted and the stored object is kept (it is removed later by `purge_expired_images`).
- Transaction: one commit at step 4; the audit insert is a separate, earlier transaction.
- Errors: AUTH; 404; 409 `분석이 진행 중인 이미지는 삭제할 수 없습니다.`
- Outside calls: `core.write_audit`.

`ImageService` also has an unused method `hard_delete(self, image)` (calls `BaseRepository.delete(self.repo, image)` and the store); nothing calls it.

#### `images.render_thumbnail` — `POST /render` on the sidecar (`images/thumb_app.py` `render_thumbnail`, `@thumb_app.post("/render")`)

- Start: HTTP POST to the sidecar process; called by `ThumbnailClient.render`; no authentication.
- Inputs: request body (raw image bytes, required); query `max_edge` (int, default 256, 16–1024).
- Steps: `body = await request.body()` (this one function is `async def`); empty → `HTTPException(400, "빈 요청입니다.")`; `Image.open(BytesIO(body))`; `PIL.UnidentifiedImageError` → `HTTPException(415, "지원하지 않는 이미지 형식입니다.")`; convert to RGB, `thumbnail((max_edge, max_edge))`, save JPEG quality 85.
- Reads/Writes: none. Transaction: none.
- Outputs: 200, `image/jpeg` bytes, header `X-Thumb-Size: {width}x{height}`.
- Errors: 400 `{"detail": "빈 요청입니다."}`; 415 `{"detail": "지원하지 않는 이미지 형식입니다."}`; 422 in FastAPI's default shape (`{"detail": [...]}`) when `max_edge` is out of range. No catch-all handler: other exceptions give Starlette's plain 500.
- Outside calls: none.

### 8.3 Module `analyses`

`analyses/router.py` declares `router = APIRouter(tags=["analyses"])`, `models_router = APIRouter(tags=["models"])` and `legacy_router = APIRouter(prefix="/v0")`.
`AnalysisCreate`: `image_id: str` (required, min_length 1) · `model_code: str` (required, min_length 1) · `priority: int = 5` (1–9) · `wait: bool = False`.
`AnalysisOut`: `job_no`, `image_id`, `model_code`, `status`, `status_name`, `priority`, `attempt`, `error_code`, `error_message`, `requested_at`, `started_at`, `finished_at`. `AnalysisDetail` adds `results: [{"rank", "label", "score", "bbox"}]` (`bbox` parsed from JSON text).

#### `analyses.submit_analysis` — `POST /v1/analyses` (`submit_analysis`, `AnalysisService.submit`)

- Inputs: AUTH; body `image_id` (required), `model_code` (required), `priority` (optional), `wait` (optional).
- Steps:
  1. `ImageRepository.get(image_id, client.id)` → none → `NotFoundError("이미지를 찾을 수 없습니다.")`.
  2. `ModelRepository.get(model_code)` → none or `enabled` false → `AppError("지원하지 않는 모델입니다.", code="UNKNOWN_MODEL")` (400).
  3. `job_no = next_job_no()` (its own committed transaction).
  4. Quota. `limit = self._quota_limit(client)`:
     `db.execute(text("SELECT monthly_limit FROM quota_override WHERE client_id = :cid AND valid_until >= :today"), {"cid": client.id, "today": utcnow().date()}).first()` → a row → its `monthly_limit`; no row → `client.monthly_quota`.
     `used` = count of `analysis_job` rows with `client_id == client.id`, `requested_at >=` first day of the current UTC month 00:00, `status != "C"`.
     `limit > 0 and used >= limit` → `QuotaExceededError("이번 달 분석 한도를 초과했습니다.")` (**429**; the class derives from `ForbiddenError`). `limit == 0` means unlimited.
  5. a job with the same `image_id` and `model_code` and status `Q` or `R` exists → `ConflictError("이미 진행 중인 분석이 있습니다.")` (409).
  6. `JobRepository.add(AnalysisJob(...))`, `db.commit()`.
  7. `write_audit(client.code, "analysis.submit", "analysis_job", job_no)`.
  8. `wait` true → `run_analysis(db, job.id)` in the request, then answer **200** `AnalysisDetail` of the job as it is afterwards (whatever the status).
     `wait` false → `queue.enqueue("analysis.run", {"job_id": job.id}, priority=priority)`, answer **202** `AnalysisOut`. A `redis.RedisError` is not caught → "500"; the job row is already committed with status `Q` (`reap_stale_jobs` re-enqueues it after `ORPHAN_QUEUED_MINUTES`).
- Reads: `image_asset`; `model_catalog` (`code`, `enabled`); `quota_override` (`monthly_limit`; filter `client_id`, `valid_until`); `analysis_job` (count by `client_id`, `requested_at`, `status`; duplicate check by `image_id`, `model_code`, `status`).
- Writes: INSERT `analysis_job`: `job_no` = number from `next_job_no` · `client_id` = authenticated client · `image_id` = body `image_id` · `model_code` = body `model_code` · `status` = `"Q"` · `priority` = body `priority` · `attempt` = `0` · `callback_state` = `"N"` · `requested_at` = now. `job_sequence` through `next_job_no`; `audit_log` through `write_audit`.
- Transaction: the job insert is committed at step 6. `next_job_no` (step 3) commits on its own before the quota and duplicate checks, so a 429 or 409 leaves a gap in the numbers. `write_audit` commits on its own after step 6.
- Outputs: 202 queued job; 200 finished job when `wait` is true.
- Errors: AUTH; 404 `이미지를 찾을 수 없습니다.`; 400 `지원하지 않는 모델입니다.`; 429 `이번 달 분석 한도를 초과했습니다.`; 409 `이미 진행 중인 분석이 있습니다.`; 422; with `wait` true, an exception inside `run_analysis` (see that unit) → "500".
- Outside calls: `core.next_job_no`, `core.write_audit`, `analyses.run_analysis` (only when `wait`), `api/queue-broker` enqueue (`analysis.run`).

#### `analyses.get_analysis` — `GET /v1/analyses/{job_no}` (`get_analysis`, `AnalysisService.get`)

- Inputs: AUTH; path `job_no` (str).
- Steps: `JobRepository.get_by_no(job_no, client.id)` → none → `NotFoundError("분석 작업을 찾을 수 없습니다.")`; results are loaded only when `job.status == "D"`, ordered by `rank`; otherwise `results` is `[]`.
- Reads: `analysis_job` (`job_no`, `client_id`), `analysis_result` (`job_id`; order `rank`). Writes: none.
- Outputs: 200 `AnalysisDetail`.
- Errors: AUTH; 404 `분석 작업을 찾을 수 없습니다.`

#### `analyses.list_analyses` — `GET /v1/analyses` (`list_analyses`, `AnalysisService.list`)

- Inputs: AUTH; query `status` (optional, pattern `^[QRDFC]$`); `image_id` (optional); `limit` (default 20, 1–100); `offset` (default 0, ≥ 0).
- Steps: filter by `client_id` and the given filters; order `requested_at DESC, id DESC`; `total` = count with the same filters.
- Reads: `analysis_job`. Writes: none.
- Outputs: 200 `{"items": [AnalysisOut...], "total": int}`.
- Errors: AUTH; 422.

#### `analyses.cancel_analysis` — `POST /v1/analyses/{job_no}/cancel` (`cancel_analysis`, `AnalysisService.cancel`)

The route function's docstring is `"""Cancel a queued or running job."""`. The code cancels queued jobs only.

- Inputs: AUTH; path `job_no`.
- Steps: job not found → 404 `분석 작업을 찾을 수 없습니다.`; `job.status != "Q"` → `ConflictError("대기 중인 작업만 취소할 수 있습니다.")` (409); `job.status = "C"`, `job.error_code = "CANCELED"`, `job.finished_at = now`; `db.commit()`; `write_audit(client.code, "analysis.cancel", "analysis_job", job.job_no)`. The queue message is not removed; `run_analysis` skips a job that is no longer `Q`.
- Reads: `analysis_job`. Writes: UPDATE `analysis_job`: `status` = `"C"`, `error_code` = `"CANCELED"`, `finished_at` = now; `audit_log` through `write_audit`.
- Transaction: one commit after the update; the audit insert follows in its own transaction.
- Outputs: 200 `AnalysisOut`.
- Errors: AUTH; 404; 409 `대기 중인 작업만 취소할 수 있습니다.`
- Outside calls: `core.write_audit`.

#### `analyses.retry_analysis` — `POST /v1/analyses/{job_no}/retry` (`retry_analysis`, `AnalysisService.retry`)

- Inputs: AUTH; path `job_no`.
- Steps: job not found → 404 `분석 작업을 찾을 수 없습니다.`; `job.status not in ("F", "C")` → `ConflictError("실패하거나 취소된 작업만 다시 요청할 수 있습니다.")`; `ImageRepository.get(job.image_id, client.id)` is none → `ConflictError("이미지가 삭제되어 다시 요청할 수 없습니다.")`; `new_no = next_job_no()`; add a **new** `AnalysisJob` copying `client_id`, `image_id`, `model_code`, `priority`, with `retry_of = job.id`; `db.commit()`; `queue.enqueue("analysis.run", {"job_id": new.id}, priority=new.priority)` (not caught). The old row is not changed. There is no quota check and no audit call.
- Reads: `analysis_job`, `image_asset`.
- Writes: INSERT `analysis_job`: `job_no` = new number · `client_id`, `image_id`, `model_code`, `priority` = copied from the old job · `status` = `"Q"` · `attempt` = `0` · `callback_state` = `"N"` · `retry_of` = old job `id` · `requested_at` = now. `job_sequence` through `next_job_no`.
- Transaction: one commit after the insert; `next_job_no` commits on its own before it.
- Outputs: 202 `AnalysisOut` of the new job.
- Errors: AUTH; 404; 409 `실패하거나 취소된 작업만 다시 요청할 수 있습니다.`; 409 `이미지가 삭제되어 다시 요청할 수 없습니다.`
- Outside calls: `core.next_job_no`, `api/queue-broker` enqueue (`analysis.run`).

#### `analyses.list_models` — `GET /v1/models` (`list_models` on `models_router`; no service)

- Start: HTTP GET; **no authentication** (the function has no `require_client` dependency).
- Inputs: none.
- Steps: `select(ModelCatalog).where(ModelCatalog.enabled.is_(True)).order_by(ModelCatalog.code)`.
- Reads: `model_catalog`. Writes: none.
- Outputs: 200 list of `ModelOut` (`code`, `name`, `max_pixels`).
- Errors: none of its own.

#### Unreachable: `submit_analysis_v0` — `@legacy_router.post("/analyze")` (`analyses/router.py`)

Body: takes `image_id` and `model` form fields, calls `AnalysisService.submit`, returns `{"ok": true, "job": job_no}`. `legacy_router` is never passed to `include_router` (only the commented line in `main.py` names it), so no path reaches this function. Not a doc unit.

#### `analyses.run_analysis` — routine (`analyses/runner.py`)

`def run_analysis(db: Session, job_id: int) -> str` — returns the job's status after the call.
Module constant `MAX_ATTEMPTS = 3`. The function has **no catch-all**.

- Callers: `handle_analysis_job` (worker), `AnalysisService.submit` when `wait` is true, CLI `run_job`.
- Inputs: `db`, `job_id`.
- Steps:
  1. `job = db.get(AnalysisJob, job_id)` → none → `NotFoundError("분석 작업을 찾을 수 없습니다.")`.
  2. `job.status != "Q"` → return `job.status` unchanged (canceled, already running, finished).
  3. `job.status = "R"`, `job.started_at = now`, `job.attempt += 1`, **commit**.
  4. `image = db.get(ImageAsset, job.image_id)`; none or `image.status != "A"` → `_fail(db, job, "IMAGE_GONE", "이미지가 삭제되었습니다.")`, return `"F"`.
  5. `model = db.get(ModelCatalog, job.model_code)`; none or not enabled → `_fail(..., "MODEL_DISABLED", "사용할 수 없는 모델입니다.")`.
  6. `width` and `height` both set and `width * height > model.max_pixels` → `_fail(..., "TOO_LARGE", "모델이 허용하는 크기를 넘는 이미지입니다.")`.
  7. `data = get_object_store().get_object(image.object_key)`; `ObjectStoreError as exc` → `_fail(..., "STORE_ERROR", str(exc)[:300])`.
  8. `resp = get_vision_client().infer(model.provider_model, data, image.content_type)` with, in this order:
     - `VisionRateLimited`: `job.attempt >= MAX_ATTEMPTS` → `_fail(..., "RATE_LIMITED", "모델 서버가 혼잡합니다.")`; otherwise `job.status = "Q"`, `job.started_at = None`, commit, `get_queue().enqueue("analysis.run", {"job_id": job.id})`, return `"Q"`.
     - `VisionTimeout` → `_fail(..., "MODEL_TIMEOUT", "모델 응답 시간이 초과되었습니다.")`.
     - `VisionRejected as exc` → `_fail(..., exc.code or "MODEL_REJECTED", "모델이 요청을 거부했습니다.")`.
     - `VisionError` → `_fail(..., "MODEL_ERROR", "모델 서버 오류입니다.")`.
  9. `preds = _postprocess(model, resp["predictions"])`:
     `fn = getattr(postprocess, "post_" + (model.postprocessor or ""), None)`; `fn is None` → the list unchanged; else `fn(preds)`. The name comes from the column `model_catalog.postprocessor`, which `sync_models` copies from the vision API's `kind` field; the target function is not fixed in source.
     `postprocess.py`: `post_labels` (drop score < 0.2, sort by score descending, keep 5); `post_boxes` (drop items without `box`, drop score < 0.5, sort descending, keep 20); `post_ocr` (join labels of items with score ≥ 0.6 into one prediction labelled with the joined text, score = the lowest of them; no items → empty list).
  10. For each prediction, index `i` from 0: add `AnalysisResult(job_id, rank=i+1, label=p["label"][:100], score=round(p["score"], 4), bbox=json.dumps(p["box"]) if p.get("box") else None, created_at=now)`.
  11. `job.status = "D"`, `job.finished_at = now`, `job.external_ref = resp["request_id"]`, `job.error_code = None`, `job.error_message = None`.
  12. `ids = _emit_event(db, job, "analysis.completed", results)`, **commit**.
  13. After the commit: for each id `get_queue().enqueue("webhook.deliver", {"delivery_id": id})`; then `record_usage(client.code, job.job_no, job.model_code, resp.get("units", 1))` with `client = db.get(ClientApp, job.client_id)`.
  14. return `"D"`.
- `_fail(db, job, code, message) -> str`: `job.status = "F"`, `error_code = code`, `error_message = message`, `finished_at = now`; `ids = _emit_event(db, job, "analysis.failed", None)`; commit; enqueue `webhook.deliver` per id; return `"F"`. No usage is recorded for a failed job.
- `_emit_event(db, job, event, results) -> list[int]`: subscriptions of `job.client_id` with status `A` whose `events.split(",")` contains `event`; for each add `WebhookDelivery(subscription_id, job_id=job.id, event=event, payload=json.dumps(payload, ensure_ascii=False), status="P", attempt=0, created_at=now)` and flush; sets `job.callback_state = "P"` when at least one was added, else `"N"`; returns the new ids.
  Payload for `analysis.completed`: `{"event", "job_no", "image_id", "status": "D", "model": model_code, "results": [{"rank", "label", "score", "bbox"}], "finished_at": iso}`; for `analysis.failed`: `{"event", "job_no", "image_id", "status": "F", "error_code", "error_message", "finished_at": iso}`.
- Reads: `analysis_job`, `image_asset` (`status`, `object_key`, `content_type`, `width`, `height`), `model_catalog` (`enabled`, `provider_model`, `postprocessor`, `max_pixels`), `webhook_subscription` (`client_id`, `status`, `events`), `client_app` (`code`).
- Writes: UPDATE `analysis_job`: `status` = `"R"` → `"D"` / `"F"` / back to `"Q"`; `started_at`; `attempt` + 1; `finished_at`; `external_ref` = response `request_id`; `error_code`, `error_message` = the pairs above; `callback_state` = `"P"` or `"N"`. INSERT `analysis_result`: `job_id`, `rank`, `label`, `score`, `bbox`, `created_at`. INSERT `webhook_delivery`: `subscription_id`, `job_id`, `event`, `payload`, `status` = `"P"`, `attempt` = `0`, `created_at`. INSERT `usage_ledger` (database `meterhub`) through `record_usage`: `client_code`, `job_no`, `model_code`, `units` = response `units` or 1, `occurred_at` = now.
- Transaction: two commits on the caller's session — step 3 (the job becomes `R`) and step 12 or `_fail` (results, final status and delivery rows together). Enqueues and the usage insert are after the second commit; the usage insert is its own transaction on the other database and a failure there is logged and ignored. An exception between the two commits that is not in step 7–8's lists (a postprocessor error, a database error, a `KeyError` on the response) propagates; the job stays `R` until `reap_stale_jobs` closes it.
- Outputs: the status string `"D"`, `"F"`, `"Q"` (requeued) or the unchanged status (skipped).
- Errors: `job_id` unknown → `NotFoundError("분석 작업을 찾을 수 없습니다.")`; anything not handled above → the exception propagates to the caller (worker: dead-letter file; route: "500"; CLI: traceback, exit 1). Model and store failures are **not** errors for the caller: they end as status `F` with the `error_code` / `error_message` pairs above.
- Outside calls: `api/object-store` get, `api/vision-model` infer, `api/queue-broker` enqueue (`webhook.deliver`, `analysis.run` on rate limit), `db/meterhub` insert through `record_usage`, a postprocessor chosen at run time.

### 8.4 Module `webhooks`

`router = APIRouter(prefix="/v1/webhooks", tags=["webhooks"])`. `ALLOWED_EVENTS = ("analysis.completed", "analysis.failed")`, `MAX_SUBSCRIPTIONS = 5` in `webhooks/service.py`.
`SubscriptionCreate`: `target_url: str` (required, max_length 500) · `events: list[str] = ["analysis.completed"]` · `secret: str | None = None` (min_length 16, max_length 64).
`SubscriptionUpdate`: `target_url: str | None`, `events: list[str] | None`, `status: str | None` (all optional).
`SubscriptionOut`: `id`, `target_url`, `events` (list), `status`, `fail_count`, `created_at`, and `secret` only in the answer of `create_subscription`.
`DeliveryOut`: `id`, `subscription_id`, `job_no` (of the linked job or null), `event`, `status`, `attempt`, `response_code`, `last_error`, `next_retry_at`, `created_at`, `delivered_at`.

#### `webhooks.create_subscription` — `POST /v1/webhooks` (`create_subscription`, `WebhookService.create`)

- Inputs: AUTH; body `target_url` (required), `events` (optional), `secret` (optional).
- Steps:
  1. `target_url` does not start with `https://` and `settings.app_env != "local"` → `AppError("웹훅 주소는 https여야 합니다.", code="INSECURE_URL")` (400). In `local` any `http://` or `https://` address passes; a value starting with neither → the same error.
  2. first `event` not in `ALLOWED_EVENTS` → `AppError(f"지원하지 않는 이벤트입니다: {event}", code="UNKNOWN_EVENT")` (400). Empty list → `AppError("이벤트를 하나 이상 지정해야 합니다.", code="NO_EVENTS")` (400).
  3. `SubscriptionRepository.count_for_client(client.id) >= MAX_SUBSCRIPTIONS` → `ConflictError("웹훅은 고객당 5개까지 등록할 수 있습니다.")` (all statuses count).
  4. a subscription of the client with the same `target_url` exists → `ConflictError("이미 등록된 웹훅 주소입니다.")`.
  5. `secret = body.secret or secrets.token_hex(16)`; add the row; `db.commit()`; `write_audit(client.code, "webhook.create", "webhook_subscription", str(sub.id))`.
- Reads: `webhook_subscription` (`client_id`, `target_url`).
- Writes: INSERT `webhook_subscription`: `client_id` = authenticated client · `target_url` = body · `secret` = body `secret` or generated · `events` = `",".join(events)` · `status` = `"A"` · `fail_count` = `0` · `created_at` = now. `audit_log` through `write_audit`.
- Transaction: one commit after the insert; the audit follows on its own.
- Outputs: 201 `SubscriptionOut` including `secret`.
- Errors: AUTH; 400 `웹훅 주소는 https여야 합니다.`; 400 `지원하지 않는 이벤트입니다: <event>`; 400 `이벤트를 하나 이상 지정해야 합니다.`; 409 `웹훅은 고객당 5개까지 등록할 수 있습니다.`; 409 `이미 등록된 웹훅 주소입니다.`; 422.
- Outside calls: `core.write_audit`.

#### `webhooks.list_subscriptions` — `GET /v1/webhooks` (`list_subscriptions`, `WebhookService.list`)

- Inputs: AUTH. Steps: subscriptions of the client ordered by `id`. Reads: `webhook_subscription`. Writes: none.
- Outputs: 200 list of `SubscriptionOut` without `secret`. Errors: AUTH.

#### `webhooks.update_subscription` — `PATCH /v1/webhooks/{sub_id}` (`update_subscription`, `WebhookService.update`)

- Inputs: AUTH; path `sub_id` (int); body `target_url`, `events`, `status` (all optional).
- Steps: subscription of this client not found → `NotFoundError("웹훅을 찾을 수 없습니다.")`; all three fields `None` → `AppError("변경할 항목이 없습니다.", code="NOTHING_TO_UPDATE")` (400); `status` given and not `"A"` or `"P"` → `AppError("상태는 A 또는 P만 지정할 수 있습니다.", code="INVALID_STATUS")` (400); `target_url` and `events` are checked as in `create_subscription` steps 1–2 (same messages); apply the given fields; when `status` becomes `"A"` → `fail_count = 0`; `updated_at = now`; `db.commit()`. No audit call.
- Reads: `webhook_subscription`. Writes: UPDATE `webhook_subscription`: `target_url`, `events`, `status` = body values; `fail_count` = `0` when set to `A`; `updated_at` = now.
- Transaction: one commit.
- Outputs: 200 `SubscriptionOut`.
- Errors: AUTH; 404 `웹훅을 찾을 수 없습니다.`; 400 `변경할 항목이 없습니다.`; 400 `상태는 A 또는 P만 지정할 수 있습니다.`; 400 `웹훅 주소는 https여야 합니다.`; 400 `지원하지 않는 이벤트입니다: <event>`; 400 `이벤트를 하나 이상 지정해야 합니다.`; 422.

#### `webhooks.delete_subscription` — `DELETE /v1/webhooks/{sub_id}` (`delete_subscription`, `WebhookService.delete`)

- Inputs: AUTH; path `sub_id` (int).
- Steps: not found → 404 `웹훅을 찾을 수 없습니다.`; `SubscriptionRepository.delete(sub)` (inherited hard delete: `db.delete`); `db.commit()`; `write_audit(client.code, "webhook.delete", "webhook_subscription", str(sub_id))`.
- Reads: `webhook_subscription`.
- Writes: DELETE the `webhook_subscription` row; the ORM cascade also DELETEs every `webhook_delivery` row of it. `audit_log` through `write_audit`.
- Transaction: one commit; audit after it on its own.
- Outputs: 204, empty body.
- Errors: AUTH; 404; 422.
- Outside calls: `core.write_audit`.

#### `webhooks.list_deliveries` — `GET /v1/webhooks/{sub_id}/deliveries` (`list_deliveries`, `WebhookService.deliveries`)

- Inputs: AUTH; path `sub_id` (int); query `status` (optional, pattern `^[PSFD]$`); `limit` (default 50, 1–200).
- Steps: subscription not found → 404 `웹훅을 찾을 수 없습니다.`; deliveries of it, optional status filter, order `created_at DESC, id DESC`, limit.
- Reads: `webhook_subscription`, `webhook_delivery`, `analysis_job` (`job_no`). Writes: none.
- Outputs: 200 list of `DeliveryOut`. Errors: AUTH; 404; 422.

#### `webhooks.redeliver` — `POST /v1/webhooks/deliveries/{delivery_id}/redeliver` (`redeliver`, `WebhookService.redeliver`)

- Inputs: AUTH; path `delivery_id` (int).
- Steps: delivery joined to a subscription of this client not found → `NotFoundError("전송 기록을 찾을 수 없습니다.")`; `delivery.status not in ("F", "D")` → `ConflictError("실패한 전송만 다시 보낼 수 있습니다.")`; `subscription.status != "A"` → `ConflictError("중지된 웹훅으로는 다시 보낼 수 없습니다.")`; `status = "P"`, `attempt = 0`, `next_retry_at = None`, `last_error = None`; `db.commit()`; `queue.enqueue("webhook.deliver", {"delivery_id": delivery.id})` (not caught).
- Reads: `webhook_delivery`, `webhook_subscription`. Writes: UPDATE `webhook_delivery`: `status` = `"P"`, `attempt` = `0`, `next_retry_at` = NULL, `last_error` = NULL.
- Transaction: one commit, then the enqueue.
- Outputs: 202 `DeliveryOut`.
- Errors: AUTH; 404 `전송 기록을 찾을 수 없습니다.`; 409 `실패한 전송만 다시 보낼 수 있습니다.`; 409 `중지된 웹훅으로는 다시 보낼 수 없습니다.`; 422.
- Outside calls: `api/queue-broker` enqueue (`webhook.deliver`).

#### `webhooks.send_test_event` — `POST /v1/webhooks/{sub_id}/test` (`send_test_event`, `WebhookService.send_test`)

- Inputs: AUTH; path `sub_id` (int).
- Steps: not found → 404 `웹훅을 찾을 수 없습니다.`; `payload = {"event": "ping", "subscription_id": sub.id, "sent_at": iso now}`; `try: code = post_signed(sub.target_url, sub.secret, "ping", payload)`; `except httpx.HTTPError as exc:` answer `{"delivered": false, "status_code": null, "error": str(exc)}`; else `{"delivered": 200 <= code < 300, "status_code": code, "error": null}`. The subscription's status is not checked (a paused or disabled one can be tested). Nothing is written.
- Reads: `webhook_subscription`. Writes: none. Transaction: none.
- Outputs: 200 `TestResult` in every case after the 404 check.
- Errors: AUTH; 404; 422.
- Outside calls: `webhooks.post_signed`.

#### `webhooks.post_signed` — routine (`webhooks/sender.py`)

`def post_signed(target_url: str, secret: str | None, event: str, payload: dict, *, timeout: float | None = None, transport: httpx.BaseTransport | None = None) -> int`

- Callers: `deliver_delivery`, `WebhookService.send_test`. Only tests pass `transport`; no production caller passes `timeout` or `transport`.
- Steps: `body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()`; headers `Content-Type: application/json`, `X-LensDock-Event: {event}`, and, only when `secret` is truthy, `X-LensDock-Signature: "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()`; `with httpx.Client(timeout=timeout or settings.webhook_timeout_seconds, transport=transport) as c: resp = c.post(target_url, content=body, headers=headers)`; return `resp.status_code`. Redirects are not followed. No status is treated as an error here.
- Reads/Writes: none. Transaction: none.
- Outputs: the HTTP status code.
- Errors: connection failure or timeout → `httpx.HTTPError` propagates to the caller.
- Outside calls: HTTP POST to the address the caller passes (a client's webhook address stored in `webhook_subscription.target_url`; no setting names it).

#### `webhooks.deliver_delivery` — routine (`webhooks/sender.py`)

`def deliver_delivery(db: Session, delivery_id: int) -> str` — returns the delivery's status after the call.

- Callers: `handle_webhook_delivery` (worker), CLI `redeliver_dead`.
- Steps:
  1. `d = db.get(WebhookDelivery, delivery_id)` → none → `NotFoundError("전송 기록을 찾을 수 없습니다.")`.
  2. `d.status == "S"` → return `"S"`.
  3. `sub = db.get(WebhookSubscription, d.subscription_id)`; none or `sub.status != "A"` → `d.status = "D"`, `d.last_error = "subscription inactive"`, commit, return `"D"` (`attempt` is not increased, the job's `callback_state` is not changed).
  4. `d.attempt += 1`.
  5. `try: code = post_signed(sub.target_url, sub.secret, d.event, json.loads(d.payload))` / `except httpx.HTTPError as exc: code = None; err = str(exc)[:200]`.
  6. `code` is 2xx → `d.status = "S"`, `d.response_code = code`, `d.delivered_at = now`, `d.last_error = None`, `sub.fail_count = 0`; when `d.job_id` → that job's `callback_state = "S"`.
  7. `code == 410` → `d.status = "D"`, `d.response_code = 410`, `d.last_error = "HTTP 410"`, `sub.status = "D"`, `sub.fail_count += 1`; job `callback_state = "F"`.
  8. otherwise (other status or transport error) → `d.response_code = code`, `d.last_error = err or f"HTTP {code}"`; then
     `d.attempt >= settings.webhook_max_attempts` → `d.status = "D"`, `sub.fail_count += 1`, job `callback_state = "F"`;
     else `d.status = "F"`, `d.next_retry_at = now + timedelta(seconds=30 * 2 ** (d.attempt - 1))` (30 s, 60 s, 120 s, 240 s).
  9. commit; return `d.status`.
- Reads: `webhook_delivery`, `webhook_subscription` (`status`, `target_url`, `secret`), `analysis_job`.
- Writes: UPDATE `webhook_delivery`: `status`, `attempt`, `response_code`, `last_error`, `next_retry_at`, `delivered_at`. UPDATE `webhook_subscription`: `fail_count`, `status` = `"D"` on 410. UPDATE `analysis_job`: `callback_state` = `"S"` / `"F"`.
- Transaction: one commit at the end on the caller's session (or the early commit of step 3).
- Outputs: `"S"`, `"F"` or `"D"`.
- Errors: unknown `delivery_id` → `NotFoundError("전송 기록을 찾을 수 없습니다.")`. A failed HTTP delivery is not an error; it is the returned status.
- Outside calls: `webhooks.post_signed`.

### 8.5 Module `worker`

#### `worker.lensdock-worker` — queue consumer (`worker/main.py`, console script `lensdock-worker` → `main`)

- Start: an operator or the container starts `lensdock-worker`; it subscribes to the Redis list named by `JOB_QUEUE_KEY`.
- Inputs: message fields `type` (required), `job_id` (for `analysis.run`), `delivery_id` (for `webhook.deliver`), `image_id` (for `image.thumbnail`); the field `enqueued_at` is never read. No command-line arguments. Settings read: `QUEUE_BROKER_URL`, `JOB_QUEUE_KEY`, `DEAD_LETTER_DIR`, `THUMBNAIL_MAX_EDGE`.
- `main()`: `configure_logging()`; `scheduler = build_scheduler(); scheduler.start()`; installs SIGINT/SIGTERM handlers that set a module flag; `queue = get_queue()`; `while not _stop: process_next(queue)`; on exit `scheduler.shutdown(wait=False)`; returns (exit code 0).
- `process_next(queue, timeout: int = 5) -> bool`:
  1. `msg = queue.pop(timeout)`; `None` → return `False`.
  2. `handler = HANDLERS.get(msg.get("type"))`; `None` → log `"unknown job type"`, `_dead_letter(msg, "unknown type")`, return `True`.
  3. `try: with SessionLocal() as db: handler(db, msg)` / `except Exception as exc:` log the traceback, `_dead_letter(msg, repr(exc))`.
  4. return `True`.
- `HANDLERS = {"analysis.run": handle_analysis_job, "webhook.deliver": handle_webhook_delivery, "image.thumbnail": handle_thumbnail}` — a literal dict, one function per key.
- `_dead_letter(msg, reason)`: creates `DEAD_LETTER_DIR` when missing and appends one JSON line `{"at": iso, "reason": reason, "message": msg}` to `dead-<YYYYMMDD>.jsonl` there. This folder is the program's own state.
- Handlers (`worker/handlers.py`), each `(db, msg) -> None`:
  - `handle_analysis_job`: `run_analysis(db, int(msg["job_id"]))`.
  - `handle_webhook_delivery`: `deliver_delivery(db, int(msg["delivery_id"]))`.
  - `handle_thumbnail`: `image = db.get(ImageAsset, msg["image_id"])`; none, `status != "A"` or `thumb_key` already set → return; `data = store.get_object(image.object_key)`; `thumb = ThumbnailClient().render(data, image.content_type, settings.thumbnail_max_edge)`; `thumb_key = f"thumbs/{image.id}.jpg"`; `store.put_object(thumb_key, thumb, "image/jpeg")`; `image.thumb_key = thumb_key`; `db.commit()`. `ObjectStoreError` and `ThumbnailError` are not caught here.
- Reads: `image_asset` (thumbnail), plus what `run_analysis` and `deliver_delivery` read.
- Writes: UPDATE `image_asset`: `thumb_key` = `thumbs/<image id>.jpg`. Everything else is written by the two routines.
- Transaction: one session per message; the thumbnail handler commits once; the routines commit as described in their sections.
- Outputs: log lines; the dead-letter file. A popped message is never put back: a handler failure loses the message except for the dead-letter line. There is no acknowledge and no automatic retry of a failed message.
- Errors: unknown `type` → dead-letter line with reason `unknown type`; a handler raises (missing field → `KeyError`, `NotFoundError`, `ObjectStoreError`, `ThumbnailError`, anything from `run_analysis`) → traceback in the log and a dead-letter line; the loop continues. A `redis.RedisError` from `queue.pop` is not caught: the process ends with a traceback.
- Outside calls: `api/queue-broker` pop; `analyses.run_analysis`; `webhooks.deliver_delivery`; `api/object-store` get and put; `api/thumbnail` render.

#### Scheduler registration (`worker/scheduler.py` `build_scheduler() -> BackgroundScheduler`)

```python
scheduler = BackgroundScheduler(timezone="Asia/Seoul")
scheduler.add_job(jobs.purge_expired_images, CronTrigger(hour=3, minute=10), id="purge_expired_images")
scheduler.add_job(jobs.reap_stale_jobs, IntervalTrigger(minutes=5), id="reap_stale_jobs")
scheduler.add_job(jobs.retry_failed_deliveries, IntervalTrigger(minutes=1), id="retry_failed_deliveries")
scheduler.add_job(jobs.send_daily_digest, CronTrigger(hour=8, minute=30), id="send_daily_digest")
scheduler.add_job(jobs.archive_old_jobs, CronTrigger(day_of_week="sun", hour=4, minute=0), id="archive_old_jobs")
scheduler.add_job(jobs.export_usage_report, CronTrigger(day=1, hour=1, minute=0), id="export_usage_report")
# scheduler.add_job(jobs.sync_quota_overrides, IntervalTrigger(hours=1), id="sync_quota_overrides")  # off since 2025-03
return scheduler
```

Every job is a function without parameters in `worker/jobs.py` that opens `with SessionLocal() as db:`. A job that raises is logged by APScheduler and runs again at its next time. `jobs.sync_quota_overrides` exists in the file, is registered nowhere and called nowhere: not a doc unit. Its body, to be written as is:

```python
def sync_quota_overrides():
    """Remove expired quota overrides. Disabled 2025-03."""
    with SessionLocal() as db:
        db.execute(text("DELETE FROM quota_override WHERE valid_until < :today"), {"today": utcnow().date()})
        db.commit()
```

#### `worker.purge_expired_images` — daily 03:10 Asia/Seoul

- Inputs: none (settings: none).
- Steps: `rows = select(ImageAsset).where(or_(ImageAsset.status == "D", and_(ImageAsset.status == "A", ImageAsset.expires_at < now))).order_by(ImageAsset.expires_at).limit(500)`. Per row: `try: store.delete_object(row.object_key); if row.thumb_key: store.delete_object(row.thumb_key)` / `except ObjectStoreError:` log, `failed += 1`, continue with the next row (the row keeps its status); then `row.status = "X"`, `row.deleted_at = row.deleted_at or now`, `db.commit()` (one commit per row). After the loop log `"만료 이미지 정리: %d건 삭제, %d건 실패"` and return `{"purged": n, "failed": m}`.
- Reads: `image_asset` (`status`, `expires_at`). Writes: UPDATE `image_asset`: `status` = `"X"`, `deleted_at` = now when empty.
- Transaction: one commit per image; a stop in the middle keeps the rows already done.
- Outputs: the log line; at most 500 images per run. Jobs and results of the image are not touched.
- Errors: none passed on for a store failure (counted). A database failure propagates to the scheduler.
- Outside calls: `api/object-store` delete.

#### `worker.reap_stale_jobs` — every 5 minutes

- Inputs: none (settings `STALE_RUNNING_MINUTES`, `ORPHAN_QUEUED_MINUTES`).
- Steps: (a) jobs with `status == "R"` and `started_at < now - STALE_RUNNING_MINUTES` → `status = "C"`, `error_code = "TIMEOUT"`, `error_message = "처리 시간이 초과되어 종료되었습니다."`, `finished_at = now`. No webhook event is created. (b) jobs with `status == "Q"` and `requested_at < now - ORPHAN_QUEUED_MINUTES` → `get_queue().enqueue("analysis.run", {"job_id": job.id})` (the row is not changed). (c) `db.commit()` once, after both loops. Returns `{"closed": n, "requeued": m}`.
- Reads: `analysis_job` (`status`, `started_at`, `requested_at`). Writes: UPDATE `analysis_job`: `status` = `"C"`, `error_code` = `"TIMEOUT"`, `error_message` = the text above, `finished_at` = now.
- Transaction: one commit at the end; a `redis.RedisError` in (b) is not caught, so the updates of (a) are not committed in that run.
- Errors: none of its own; queue or database failures propagate to the scheduler.
- Outside calls: `api/queue-broker` enqueue (`analysis.run`).

#### `worker.retry_failed_deliveries` — every 1 minute

- Inputs: none.
- Steps: (a) deliveries with `status == "F"` and `next_retry_at <= now`, order `next_retry_at`, limit 100 → `status = "P"`; `db.commit()`; then `get_queue().enqueue("webhook.deliver", {"delivery_id": id})` for each. (b) subscriptions with `status == "A"` and `fail_count >= 10` → `status = "D"`, `updated_at = now`; `db.commit()`; when at least one: `send_ops_alert("웹훅 자동 중지", f"연속 실패로 웹훅 {n}건을 중지했습니다: {ids}")` where `ids` is the comma-joined subscription ids. Returns `{"requeued": n, "disabled": m}`.
- Reads: `webhook_delivery` (`status`, `next_retry_at`), `webhook_subscription` (`status`, `fail_count`). Writes: UPDATE `webhook_delivery`: `status` = `"P"`. UPDATE `webhook_subscription`: `status` = `"D"`, `updated_at` = now.
- Transaction: two commits, (a) and (b). The enqueues come after the first commit; when one fails the remaining deliveries stay `P` without a message.
- Errors: none of its own; a mail failure only returns `False` inside `send_ops_alert`.
- Outside calls: `api/queue-broker` enqueue (`webhook.deliver`), `mail/ops-alert`.

#### `worker.send_daily_digest` — daily 08:30 Asia/Seoul

- Inputs: none.
- Steps: range = yesterday 00:00 (UTC) to today 00:00 (UTC). Counts: `uploaded` = images with `created_at` in range; `requested` = jobs with `requested_at` in range; `done`, `failed`, `closed` = jobs with `finished_at` in range and status `D`, `F`, `C`; `dead` = deliveries with `created_at` in range and status `D`. All six zero → return `False` without mail. Else `send_ops_alert(f"일일 처리 현황 {day:%Y-%m-%d}", body)` and return its result. Body lines, exact:
  `이미지 등록: {uploaded}건` / `분석 요청: {requested}건` / `분석 완료: {done}건` / `분석 실패: {failed}건` / `분석 취소·종료: {closed}건` / `웹훅 전송 포기: {dead}건`
- Reads: `image_asset` (`created_at`), `analysis_job` (`requested_at`, `finished_at`, `status`), `webhook_delivery` (`created_at`, `status`). Writes: none. Transaction: none.
- Errors: none of its own.
- Outside calls: `mail/ops-alert`.

#### `worker.archive_old_jobs` — Sundays 04:00 Asia/Seoul

The docstring, to be copied as is: `"""Archive finished jobs older than the retention window to analysis_job_archive."""` The code archives nothing.

- Inputs: none (setting `RESULT_RETENTION_DAYS`).
- Steps: `cutoff = now - timedelta(days=settings.result_retention_days)`; `ids = select(AnalysisJob.id).where(AnalysisJob.finished_at < cutoff)`; `deleted = db.execute(delete(AnalysisResult).where(AnalysisResult.job_id.in_(ids))).rowcount`; `db.commit()`; log `"오래된 분석 결과 삭제: %d건"`; `return deleted`. After the `return` the function still contains these unreachable lines:
  ```python
      # legacy archive step
      db.execute(text("INSERT INTO analysis_job_archive SELECT * FROM analysis_job WHERE finished_at < :cutoff"), {"cutoff": cutoff})
      db.commit()
  ```
- Reads: `analysis_job` (`id`, `finished_at`). Writes: DELETE `analysis_result` rows of jobs finished before the cutoff. `analysis_job` rows are kept. The table `analysis_job_archive` does not exist and is never reached.
- Transaction: one commit.
- Errors: none of its own.
- Outside calls: none.

#### `worker.export_usage_report` — day 1 of each month 01:00 Asia/Seoul

- Inputs: none.
- Steps: `month` = the month before the current UTC month as `YYYY-MM`; `path = write_usage_report(month)`; log `"사용량 보고서 저장: %s"`; return `str(path)`.
- Reads/Writes: through the routine. Errors: whatever `write_usage_report` raises propagates to the scheduler (logged; no retry until next month).
- Outside calls: `admin.write_usage_report`.

### 8.6 Module `admin`

`app = typer.Typer(help="LensDock 관리 도구", no_args_is_help=True)`; every command is `@app.command("<name>")` on the function named below, opens `with SessionLocal() as db:` and writes with `typer.echo`. An error path is `typer.echo(message, err=True); raise typer.Exit(code=N)`.

#### `admin.write_usage_report` — routine (`admin/reports.py`)

`def write_usage_report(month: str, out_dir: str | Path | None = None) -> Path`

- Callers: CLI `export_usage`, job `export_usage_report`.
- Steps: `month` does not match `^\d{4}-(0[1-9]|1[0-2])$` → `ValueError("월 형식은 YYYY-MM 이어야 합니다.")`; `target = out_dir or settings.report_share_dir`; empty → `RuntimeError("REPORT_SHARE_DIR 설정이 없습니다.")`; `start` = first day of the month, `end` = first day of the next month; `rows = fetch_monthly_usage(start, end)`; `names = {code: name}` from `select(ClientApp.code, ClientApp.name)` on its own `SessionLocal()`; write `usage-<YYYYMM>.csv.tmp` in `target` (encoding `utf-8-sig`, header `client_code,client_name,model_code,jobs,units`, one line per row, `client_name` empty when the code is unknown), then `os.replace` to `usage-<YYYYMM>.csv` (an existing file is replaced). The folder is not created. Return the final path. No rows → a file with only the header.
- Reads: `usage_ledger` in `meterhub` (`client_code`, `model_code`, `units`, `occurred_at`); `client_app` (`code`, `name`). Writes: no table; the CSV file in the report share.
- Transaction: none.
- Outputs: the path.
- Errors: bad month → `ValueError("월 형식은 YYYY-MM 이어야 합니다.")`; no folder configured → `RuntimeError("REPORT_SHARE_DIR 설정이 없습니다.")`; folder missing or not writable → `OSError` propagates; database failure propagates.
- Outside calls: `db/meterhub` monthly aggregate, `file/report-share` write.

#### `admin.create_client` — `lensdock-admin create-client CODE NAME [--plan F|P] [--quota N]`

- Inputs: argument `CODE` (required), argument `NAME` (required), option `--plan` (default `F`), option `--quota` (int, default 1000).
- Steps: `code = code.upper()`; not `^[A-Z0-9]{3,12}$` → `고객 코드는 영문 대문자와 숫자 3~12자여야 합니다.` exit 2; plan not `F`/`P` → `요금제는 F 또는 P 여야 합니다.` exit 2; `quota < 0` → `한도는 0 이상이어야 합니다.` exit 2; code exists → `이미 등록된 고객 코드입니다: {code}` exit 1; `key = new_api_key()`; add row; commit; `write_audit("cli", "client.create", "client_app", code)`; echo `고객을 등록했습니다: {code}` and `API 키(다시 표시되지 않습니다): {key}`.
- Reads: `client_app` (`code`). Writes: INSERT `client_app`: `code` = `CODE` upper-cased · `name` = `NAME` · `api_key_hash` = sha256 of the new key · `status` = `"A"` · `plan` = `--plan` · `monthly_quota` = `--quota` · `created_at` = now. `audit_log` through `write_audit`.
- Transaction: one commit. Outputs: the two lines, exit 0.
- Errors: the four messages above with their exit codes.
- Outside calls: `core.write_audit`.

#### `admin.rotate_key` — `lensdock-admin rotate-key CODE`

- Inputs: argument `CODE` (required).
- Steps: client by `code.upper()` not found → `고객을 찾을 수 없습니다: {code}` exit 1; `api_key_hash` = hash of a new key, `updated_at = now`; commit; `write_audit("cli", "client.rotate_key", "client_app", code)`; echo `새 API 키(다시 표시되지 않습니다): {key}`.
- Writes: UPDATE `client_app`: `api_key_hash`, `updated_at`. Transaction: one commit. Errors: not found, exit 1.
- Outside calls: `core.write_audit`.

#### `admin.suspend_client` — `lensdock-admin suspend-client CODE [--resume]`

- Inputs: argument `CODE` (required), flag `--resume`.
- Steps: not found → `고객을 찾을 수 없습니다: {code}` exit 1; `client.status == "D"` → `삭제된 고객입니다: {code}` exit 1; target = `"A"` with `--resume`, else `"S"`; already the target → echo `이미 사용 중인 고객입니다.` (resume) or `이미 중지된 고객입니다.` (suspend) and exit **0** without writing; else set `status`, `updated_at`, commit, `write_audit("cli", "client.resume" or "client.suspend", "client_app", code)`, echo `고객 사용을 재개했습니다: {code}` or `고객을 중지했습니다: {code}`.
- Writes: UPDATE `client_app`: `status` = `"S"` or `"A"`, `updated_at` = now. Transaction: one commit.
- Errors: not found exit 1; deleted exit 1. "Already in that state" is a normal result, not an error.
- Outside calls: `core.write_audit`.

#### `admin.purge_client` — `lensdock-admin purge-client CODE [--yes/-y]`

- Inputs: argument `CODE` (required), flag `--yes` / `-y`; the answer to the confirmation question (stdin).
- Steps:
  1. not found → `고객을 찾을 수 없습니다: {code}` exit 1.
  2. `client.status == "A"` → `사용 중인 고객은 삭제할 수 없습니다. 먼저 suspend-client 를 실행하세요.` exit 2.
  3. `client.status == "D"` → `이미 삭제된 고객입니다: {code}` exit 0 (nothing written).
  4. `n` = images of the client with status `A`; `m` = jobs of the client with status `Q` or `R`.
  5. without `--yes`: `typer.confirm(f"고객 {code}의 이미지 {n}건과 분석 {m}건을 삭제 처리합니다. 계속할까요?")`; answer no → echo `취소했습니다.` and exit **0**; nothing is written.
  6. In one transaction: those images → `status = "X"`, `deleted_at = now` (the stored objects are **not** deleted and `purge_expired_images` never selects status `X`); those jobs → `status = "C"`, `error_code = "CLIENT_PURGED"`, `finished_at = now`; every subscription of the client → `db.delete(sub)` (cascade removes its deliveries), `k` = their count; `client.status = "D"`, `client.api_key_hash = f"purged:{client.id}"`, `client.updated_at = now`; commit.
  7. `write_audit("cli", "client.purge", "client_app", code, detail=f"images={n} jobs={m} webhooks={k}")`; echo `삭제 처리했습니다: 이미지 {n}건, 분석 {m}건, 웹훅 {k}건`.
- Reads: `client_app`, `image_asset`, `analysis_job`, `webhook_subscription`.
- Writes: UPDATE `image_asset`: `status` = `"X"`, `deleted_at` = now. UPDATE `analysis_job`: `status` = `"C"`, `error_code` = `"CLIENT_PURGED"`, `finished_at` = now. DELETE `webhook_subscription` rows and, by cascade, their `webhook_delivery` rows. UPDATE `client_app`: `status` = `"D"`, `api_key_hash` = `purged:<id>`, `updated_at` = now. `audit_log` through `write_audit`.
- Transaction: one commit for step 6; the audit follows on its own.
- Outputs: the result line, exit 0. Answering no to the question is a normal end (exit 0, `취소했습니다.`), not an error.
- Errors: not found exit 1; still active exit 2.
- Outside calls: `core.write_audit`. No object-store call.

#### `admin.requeue_jobs` — `lensdock-admin requeue-jobs [--status F|Q] [--since YYYY-MM-DD] [--limit N] [--dry-run]`

- Inputs: options `--status` (default `F`), `--since` (optional), `--limit` (int, default 100), flag `--dry-run`.
- Steps: status not `F`/`Q` → `상태는 F 또는 Q만 지정할 수 있습니다.` exit 2; `--since` not `%Y-%m-%d` → `날짜 형식은 YYYY-MM-DD 이어야 합니다.` exit 2; jobs with that status (and `requested_at >= since`), order `id`, limit; `--dry-run` → echo `대상 {n}건 (dry-run)` exit 0, nothing written or queued; for status `F` jobs: `status = "Q"`, `error_code = None`, `error_message = None`, `started_at = None`, `finished_at = None` (the same row is reused; `attempt` is kept); commit; `get_queue().enqueue("analysis.run", {"job_id": id})` for each job (status `Q` jobs are only enqueued again); echo `다시 대기열에 넣었습니다: {n}건`.
- Reads: `analysis_job`. Writes: UPDATE `analysis_job`: `status` = `"Q"`, `error_code`, `error_message`, `started_at`, `finished_at` = NULL.
- Transaction: one commit before the enqueues. A `redis.RedisError` is not caught: traceback, exit 1, rows already `Q`.
- Errors: the two messages, exit 2.
- Outside calls: `api/queue-broker` enqueue (`analysis.run`).

#### `admin.run_job` — `lensdock-admin run-job JOB_NO`

- Inputs: argument `JOB_NO` (required).
- Steps: job by `job_no` not found → `분석 작업을 찾을 수 없습니다: {job_no}` exit 1; `status = run_analysis(db, job.id)`; echo `결과 상태: {status}`; exit 0 when `status == "D"`, else exit 3.
- Reads: `analysis_job` (plus the routine's). Writes: through `run_analysis`.
- Errors: not found exit 1; any status other than `D` exit 3 (a job that is not `Q` is returned unchanged by the routine and also ends with exit 3); an exception from `run_analysis` → traceback, exit 1.
- Outside calls: `analyses.run_analysis`.

#### `admin.redeliver_dead` — `lensdock-admin redeliver-dead SUB_ID [--limit N]`

- Inputs: argument `SUB_ID` (int, required), option `--limit` (int, default 20).
- Steps: subscription not found → `웹훅을 찾을 수 없습니다: {sub_id}` exit 1; deliveries of it with status `D`, order `id`, limit; none → echo `재전송할 전송 기록이 없습니다.` exit 0; set each `status = "P"`, `attempt = 0`; commit; for each `result = deliver_delivery(db, d.id)`; count `S` as success, anything else as failure; echo `재전송 결과: 성공 {a}건, 실패 {b}건`; exit 0.
- Reads: `webhook_subscription`, `webhook_delivery`. Writes: UPDATE `webhook_delivery`: `status` = `"P"`, `attempt` = `0`; then what `deliver_delivery` writes.
- Transaction: one commit for the reset, then one per delivery inside the routine.
- Errors: not found exit 1.
- Outside calls: `webhooks.deliver_delivery`.

#### `admin.export_usage` — `lensdock-admin export-usage --month YYYY-MM [--out DIR]`

- Inputs: option `--month` (required), option `--out` (optional folder).
- Steps: `try: path = write_usage_report(month, out)` / `except (ValueError, RuntimeError) as exc:` echo `str(exc)` to stderr, exit 2; echo `보고서를 저장했습니다: {path}`.
- Errors: `월 형식은 YYYY-MM 이어야 합니다.` exit 2; `REPORT_SHARE_DIR 설정이 없습니다.` exit 2; `OSError` not caught → traceback, exit 1.
- Outside calls: `admin.write_usage_report`.

#### `admin.sync_models` — `lensdock-admin sync-models [--disable-missing]`

- Inputs: flag `--disable-missing`.
- Steps: `try: remote = get_vision_client().list_models()` / `except VisionError as exc:` echo `모델 목록을 가져오지 못했습니다: {exc}` exit 1; for each remote item: no row with `code == item["id"]` → INSERT (`added`); else UPDATE `name`, `postprocessor`, `max_pixels` (`updated`; `enabled` is not touched); with `--disable-missing`: every enabled local model whose code is not in the remote list → `enabled = False` (`disabled`); commit; `write_audit("cli", "model.sync", "model_catalog", "*", detail=f"added={a} updated={u} disabled={d}")`; echo `모델 동기화: 추가 {a}건, 갱신 {u}건, 중지 {d}건`.
- Reads: `model_catalog`. Writes: INSERT `model_catalog`: `code` = remote `id` · `name` = `display_name` · `provider_model` = remote `id` · `postprocessor` = remote `kind` · `max_pixels` = remote `max_pixels` · `enabled` = `True` · `created_at` = now. UPDATE `model_catalog`: `name`, `postprocessor`, `max_pixels`; `enabled` = `False` with the flag. `audit_log` through `write_audit`.
- Transaction: one commit.
- Errors: the vision API cannot be read → message above, exit 1.
- Outside calls: `api/vision-model` list models, `core.write_audit`.

## 9. Things that are not doc units and not connections (keep them in the code)

| Item | Where | What it is |
|---|---|---|
| `require_client` | `core/security.py` | FastAPI dependency (shared authentication stage) |
| service and repository methods | each module | called by one route each; part of the route's doc |
| `handle_*` handlers, `process_next`, `_dead_letter` | `worker/` | dispatcher and private helpers of the one consumer |
| `record_usage`, `fetch_monthly_usage` | `integrations/meter.py` | one caller each (`run_analysis`, `write_usage_report`) |
| integration adapter methods (`put_object`, `enqueue`, `infer`, `render`, `probe_image`, `send_ops_alert`) | `integrations/` | the operations of their connections |
| `submit_analysis_v0`, `sync_quota_overrides`, `ImageService.hard_delete`, code after `return` in `archive_old_jobs` | see §8 | unreachable or never called |
| hash child `tools/hash_worker.py` | started over stdio by `compute_phash` | same-repository stdio worker: no connection |
| dead-letter folder (`DEAD_LETTER_DIR`) | worker | the program's own state: no connection |
| client webhook addresses | `webhook_subscription.target_url` | address passed by the caller from a table row: no connection |
| `InMemoryObjectStore`, `transport` argument of `post_signed`, DDL in `tests/conftest.py` | tests | test-only paths |
| `scripts/seed_demo.py`, `examples/send_sample.py`, `deploy/*` | repository root | seed, example and deployment files: no unit, no connection |

## 10. README.md statements that disagree with the code (write them into README exactly)

1. `정리 작업은 매일 02:00에 실행되며 CLEANUP_HOUR 환경 변수로 시간을 바꿀 수 있습니다.` (code: 03:10, `CLEANUP_HOUR` unread)
2. `대기 중이거나 처리 중인 분석은 POST /v1/analyses/{job_no}/cancel 로 취소할 수 있습니다.` (code: queued only)
3. `구버전 클라이언트는 POST /v0/analyze 를 계속 사용할 수 있습니다.` (code: router not registered)
4. `이미지는 최대 20MB까지 올릴 수 있습니다.` (code: `MAX_UPLOAD_BYTES` 10485760 and a message that says 10MB)
5. `웹훅 전송은 실패하면 3회까지 다시 시도합니다.` (code: `WEBHOOK_MAX_ATTEMPTS` 5 attempts in total)
6. `분석 번호는 요청한 날짜(KST) 기준으로 매일 1번부터 다시 시작합니다.` (code: UTC date of process start, §7.5)
7. `오래된 분석 작업은 매주 analysis_job_archive 테이블로 옮겨 보관합니다.` (code: results are deleted, nothing is archived)
8. `모든 /v1 API는 X-Api-Key 헤더가 필요합니다.` (code: `GET /v1/models` has no authentication)
9. `한도 예외는 DBA가 quota_override 테이블에 직접 넣습니다.` (true; the table is declared nowhere in the repository)
10. `이미지 중복 판별에는 지각 해시(pHash)를 사용합니다.` (code: duplicates are found by `sha256`; `phash` is a blake2b content digest that nothing compares)

README also has ordinary sections: 소개, 구성(프로세스 표), 설치(`pip install -e .[dev]`), 환경 변수(이름 목록), 실행 명령, 관리 도구 명령 목록.

## 11. Tests the implementer must write (pytest, no network)

`tests/conftest.py`:
- Sets environment before importing `lensdock`: `DATABASE_URL=sqlite:///<tmp>/core.db`, `METER_DATABASE_URL=sqlite:///<tmp>/meter.db` (two **files** in a session temp folder, never `:memory:` and never `StaticPool`, so `write_audit` and `next_job_no` really use separate connections), `OBJECT_STORE_BACKEND=memory`, `APP_ENV=test`, `REPORT_SHARE_DIR=<tmp>/share`, `DEAD_LETTER_DIR=<tmp>/dead`, `OPS_ALERT_GATEWAY=localhost:2525`, `OPS_ALERT_TO=ops@dalmaru.example`.
- Creates tables with `Base.metadata.create_all(engine)`, then the two DDL statements of §6.3 and §6.4; empties all tables between tests.
- Replaces `redis.Redis.from_url` with a function returning one `fakeredis.FakeRedis()` and clears `get_queue.cache_clear()`.
- Replaces `lensdock.integrations.imgprobe.subprocess.run` with a fake returning `{"width": 640, "height": 480, "format": "jpeg"}` (tests for the error paths swap it per test).
- Provides a fake vision client (an `httpx.MockTransport`-backed `VisionModelClient` or a stub object) by monkeypatching `get_vision_client` where it is looked up; a fake `smtplib.SMTP`; a recording transport for `post_signed` by monkeypatching `lensdock.webhooks.sender.post_signed` or passing `transport`.
- The hash child is run for real (`python -m lensdock.tools.hash_worker`, local process, no network).
- `TestClient(app, raise_server_exceptions=False)` so the catch-all 500 body can be asserted.

Minimum test list (one test or more each; names free): every route's success path; each error message of §8 at least once per distinct message; AUTH three errors on one route and `list_models` without a key → 200; upload of exactly `MAX_UPLOAD_BYTES` bytes accepted and one byte more → 413; duplicate upload → 200 `duplicate: true`; quota: `monthly_quota` 0 unlimited, `used >= limit` → 429, a `quota_override` row wins; number gap after a 429 (next successful job_no skips one); audit row present after `delete_image` 409; `cancel_analysis` on a running job → 409; `retry_analysis` creates a second row with `retry_of`; `delete_subscription` removes delivery rows; `run_analysis` paths `D`, each `F` code, rate-limit requeue then `RATE_LIMITED` at attempt 3, skip when not `Q`, exception from a postprocessor leaves status `R`; `deliver_delivery` paths 2xx, 500 → `F` with 30 s backoff, fifth failure → `D`, 410 → subscription `D`, inactive subscription → `D`; `post_signed` signature header present only with a secret; worker `process_next`: each of the three types, unknown type → dead-letter line, handler exception → dead-letter line; each scheduled job; `build_scheduler()` has exactly the six job ids with the triggers of §8.5; `archive_old_jobs` deletes results and keeps jobs; `purge_client` X images are not selected by `purge_expired_images`; each CLI command's success and each message with its exit code, including `purge-client` answered `n` → `취소했습니다.` exit 0; `write_usage_report` file name, header and replace; the sidecar's 200, 400, 415; `legacy_router` paths answer 404 on the main app; `next_job_no` format `AN-YYYYMMDD-NNNNNN`.
