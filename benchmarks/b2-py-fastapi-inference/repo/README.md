# LensDock

Dalmaru Vision의 파트너 앱을 위한 이미지 분석 및 모델 추론 서비스입니다.

## 소개

LensDock은 파트너 앱(고객)이 API 키로 이미지를 업로드하고 지정한 비전 모델로 분석을 요청하면, 이미지를 객체 저장소에 보관하고 백그라운드 워커가 외부 비전 모델 API에 추론을 요청한 뒤 결과를 저장하고 웹훅으로 알리는 서비스입니다.

- 모든 /v1 API는 X-Api-Key 헤더가 필요합니다.
- 구버전 클라이언트는 POST /v0/analyze 를 계속 사용할 수 있습니다.
- 이미지는 최대 20MB까지 올릴 수 있습니다.
- 이미지 중복 판별에는 지각 해시(pHash)를 사용합니다.
- 대기 중이거나 처리 중인 분석은 POST /v1/analyses/{job_no}/cancel 로 취소할 수 있습니다.
- 분석 번호는 요청한 날짜(KST) 기준으로 매일 1번부터 다시 시작합니다.
- 한도 예외는 DBA가 quota_override 테이블에 직접 넣습니다.
- 웹훅 전송은 실패하면 3회까지 다시 시도합니다.
- 정리 작업은 매일 02:00에 실행되며 CLEANUP_HOUR 환경 변수로 시간을 바꿀 수 있습니다.
- 오래된 분석 작업은 매주 analysis_job_archive 테이블로 옮겨 보관합니다.

## 구성

| 프로세스 | 실행 명령 | 진입점 |
|---|---|---|
| API 서버 | `uvicorn lensdock.main:app` | `src/lensdock/main.py` |
| 백그라운드 워커 / 스케줄러 | `lensdock-worker` | `src/lensdock/worker/main.py` |
| 썸네일 사이드카 | `uvicorn lensdock.images.thumb_app:thumb_app --port 8101` | `src/lensdock/images/thumb_app.py` |
| 관리 CLI | `lensdock-admin` | `src/lensdock/admin/cli.py` |
| 해시 보조 프로세스 | `python -m lensdock.tools.hash_worker` | `src/lensdock/tools/hash_worker.py` |

## 설치

```bash
pip install -e .[dev]
```

## 환경 변수

`.env.example`을 참고하여 필요한 값을 설정합니다.

- `APP_ENV`
- `DATABASE_URL`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `METER_DATABASE_URL`, `METER_DB_HOST`, `METER_DB_PORT`, `METER_DB_USER`, `METER_DB_PASSWORD`, `METER_DB_NAME`, `METER_ENABLED`
- `OBJECT_STORE_ENDPOINT_URL`, `OBJECT_STORE_BUCKET`, `OBJECT_STORE_ACCESS_KEY`, `OBJECT_STORE_SECRET_KEY`, `OBJECT_STORE_BACKEND`
- `QUEUE_BROKER_URL`, `JOB_QUEUE_KEY`
- `VISION_MODEL_API_URL`, `VISION_MODEL_API_KEY`, `VISION_TIMEOUT_SECONDS`
- `THUMBNAIL_SERVICE_URL`, `THUMBNAIL_MAX_EDGE`
- `IMGPROBE_BIN`
- `REPORT_SHARE_DIR`, `DEAD_LETTER_DIR`
- `OPS_ALERT_GATEWAY`, `OPS_ALERT_FROM`, `OPS_ALERT_TO`
- `MAX_UPLOAD_BYTES`, `DEFAULT_RETENTION_DAYS`, `MAX_RETENTION_DAYS`, `RESULT_RETENTION_DAYS`
- `WEBHOOK_TIMEOUT_SECONDS`, `WEBHOOK_MAX_ATTEMPTS`
- `STALE_RUNNING_MINUTES`, `ORPHAN_QUEUED_MINUTES`, `CLEANUP_HOUR`

## 실행 명령

```bash
uvicorn lensdock.main:app --host 0.0.0.0 --port 8000
uvicorn lensdock.images.thumb_app:thumb_app --host 0.0.0.0 --port 8101
lensdock-worker
```

## 관리 도구 명령 목록

`lensdock-admin --help`로 전체 사용법을 확인할 수 있습니다.

- `lensdock-admin create-client CODE NAME [--plan F|P] [--quota N]`
- `lensdock-admin rotate-key CODE`
- `lensdock-admin suspend-client CODE [--resume]`
- `lensdock-admin purge-client CODE [--yes/-y]`
- `lensdock-admin requeue-jobs [--status F|Q] [--since YYYY-MM-DD] [--limit N] [--dry-run]`
- `lensdock-admin run-job JOB_NO`
- `lensdock-admin redeliver-dead SUB_ID [--limit N]`
- `lensdock-admin export-usage --month YYYY-MM [--out DIR]`
- `lensdock-admin sync-models [--disable-missing]`
