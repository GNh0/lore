import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.analyses import postprocess
from lensdock.analyses.models import AnalysisJob, AnalysisResult, ModelCatalog
from lensdock.core.db import utcnow
from lensdock.core.errors import NotFoundError
from lensdock.images.models import ImageAsset
from lensdock.integrations.meter import record_usage
from lensdock.integrations.object_store import ObjectStoreError, get_object_store
from lensdock.integrations.queue import get_queue
from lensdock.integrations.vision_client import (
    VisionError,
    VisionRateLimited,
    VisionRejected,
    VisionTimeout,
    get_vision_client,
)
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription

MAX_ATTEMPTS = 3


def _postprocess(model: ModelCatalog, preds: list[dict]) -> list[dict]:
    fn = getattr(postprocess, "post_" + (model.postprocessor or ""), None)
    if fn is None:
        return preds
    return fn(preds)


def _emit_event(
    db: Session,
    job: AnalysisJob,
    event: str,
    results: list[AnalysisResult] | None,
) -> list[int]:
    now = utcnow()
    subs = (
        db.execute(
            select(WebhookSubscription).where(
                WebhookSubscription.client_id == job.client_id,
                WebhookSubscription.status == "A",
            )
        )
        .scalars()
        .all()
    )
    matching = [s for s in subs if event in s.events.split(",")]
    finished_iso = job.finished_at.isoformat() if job.finished_at else now.isoformat()
    if event == "analysis.completed":
        payload = {
            "event": event,
            "job_no": job.job_no,
            "image_id": job.image_id,
            "status": "D",
            "model": job.model_code,
            "results": [
                {
                    "rank": r.rank,
                    "label": r.label,
                    "score": r.score,
                    "bbox": json.loads(r.bbox) if r.bbox else None,
                }
                for r in (results or [])
            ],
            "finished_at": finished_iso,
        }
    else:
        payload = {
            "event": event,
            "job_no": job.job_no,
            "image_id": job.image_id,
            "status": "F",
            "error_code": job.error_code,
            "error_message": job.error_message,
            "finished_at": finished_iso,
        }

    encoded = json.dumps(payload, ensure_ascii=False)
    ids: list[int] = []
    for sub in matching:
        delivery = WebhookDelivery(
            subscription_id=sub.id,
            job_id=job.id,
            event=event,
            payload=encoded,
            status="P",
            attempt=0,
            created_at=now,
        )
        db.add(delivery)
        db.flush()
        ids.append(delivery.id)

    job.callback_state = "P" if ids else "N"
    return ids


def _fail(db: Session, job: AnalysisJob, code: str, message: str) -> str:
    job.status = "F"
    job.error_code = code
    job.error_message = message
    job.finished_at = utcnow()
    delivery_ids = _emit_event(db, job, "analysis.failed", None)
    db.commit()
    queue = get_queue()
    for delivery_id in delivery_ids:
        queue.enqueue("webhook.deliver", {"delivery_id": delivery_id})
    return "F"


def run_analysis(db: Session, job_id: int) -> str:
    job = db.get(AnalysisJob, job_id)
    if job is None:
        raise NotFoundError("분석 작업을 찾을 수 없습니다.")
    if job.status != "Q":
        return job.status

    job.status = "R"
    job.started_at = utcnow()
    job.attempt += 1
    db.commit()

    image = db.get(ImageAsset, job.image_id)
    if image is None or image.status != "A":
        return _fail(db, job, "IMAGE_GONE", "이미지가 삭제되었습니다.")

    model = db.get(ModelCatalog, job.model_code)
    if model is None or not model.enabled:
        return _fail(db, job, "MODEL_DISABLED", "사용할 수 없는 모델입니다.")

    if (
        image.width is not None
        and image.height is not None
        and image.width * image.height > model.max_pixels
    ):
        return _fail(db, job, "TOO_LARGE", "모델이 허용하는 크기를 넘는 이미지입니다.")

    try:
        data = get_object_store().get_object(image.object_key)
    except ObjectStoreError as exc:
        return _fail(db, job, "STORE_ERROR", str(exc)[:300])

    try:
        resp = get_vision_client().infer(model.provider_model, data, image.content_type)
    except VisionRateLimited:
        if job.attempt >= MAX_ATTEMPTS:
            return _fail(db, job, "RATE_LIMITED", "모델 서버가 혼잡합니다.")
        job.status = "Q"
        job.started_at = None
        db.commit()
        get_queue().enqueue("analysis.run", {"job_id": job.id})
        return "Q"
    except VisionTimeout:
        return _fail(db, job, "MODEL_TIMEOUT", "모델 응답 시간이 초과되었습니다.")
    except VisionRejected as exc:
        return _fail(db, job, exc.code or "MODEL_REJECTED", "모델이 요청을 거부했습니다.")
    except VisionError:
        return _fail(db, job, "MODEL_ERROR", "모델 서버 오류입니다.")

    preds = _postprocess(model, resp["predictions"])
    now = utcnow()
    results: list[AnalysisResult] = []
    for i, pred in enumerate(preds):
        res = AnalysisResult(
            job_id=job.id,
            rank=i + 1,
            label=pred["label"][:100],
            score=round(pred["score"], 4),
            bbox=json.dumps(pred["box"]) if pred.get("box") else None,
            created_at=now,
        )
        db.add(res)
        results.append(res)

    job.status = "D"
    job.finished_at = now
    job.external_ref = resp["request_id"]
    job.error_code = None
    job.error_message = None
    delivery_ids = _emit_event(db, job, "analysis.completed", results)
    db.commit()

    queue = get_queue()
    for delivery_id in delivery_ids:
        queue.enqueue("webhook.deliver", {"delivery_id": delivery_id})

    client = db.get(ClientApp, job.client_id)
    if client is not None:
        record_usage(client.code, job.job_no, job.model_code, resp.get("units", 1))

    return "D"
