from datetime import timedelta
import json

from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from lensdock.analyses.models import AnalysisJob
from lensdock.core.db import utcnow
from lensdock.images.models import ImageAsset
from lensdock.integrations.object_store import get_object_store
from lensdock.integrations.queue import get_queue
from lensdock.integrations.thumbnail_client import ThumbnailClient
from lensdock.webhooks import sender
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription
from lensdock.worker.main import HANDLERS, process_next
from lensdock.worker.scheduler import build_scheduler
from tests.fakes import make_jpeg_bytes


def test_handlers_and_scheduler_registration():
    assert set(HANDLERS.keys()) == {"analysis.run", "webhook.deliver", "image.thumbnail"}

    sched = build_scheduler()
    jobs = {j.id: j for j in sched.get_jobs()}
    assert set(jobs.keys()) == {
        "purge_expired_images",
        "reap_stale_jobs",
        "retry_failed_deliveries",
        "send_daily_digest",
        "archive_old_jobs",
        "export_usage_report",
    }
    assert isinstance(jobs["purge_expired_images"].trigger, CronTrigger)
    assert str(jobs["purge_expired_images"].trigger.fields[5]) == "3"
    assert str(jobs["purge_expired_images"].trigger.fields[6]) == "10"
    assert isinstance(jobs["reap_stale_jobs"].trigger, IntervalTrigger)
    assert jobs["reap_stale_jobs"].trigger.interval == timedelta(minutes=5)
    assert isinstance(jobs["retry_failed_deliveries"].trigger, IntervalTrigger)
    assert jobs["retry_failed_deliveries"].trigger.interval == timedelta(minutes=1)
    assert isinstance(jobs["send_daily_digest"].trigger, CronTrigger)
    assert isinstance(jobs["archive_old_jobs"].trigger, CronTrigger)
    assert isinstance(jobs["export_usage_report"].trigger, CronTrigger)


def test_process_next_all_types_and_dead_letter(db, seed_client, seed_model, clean_state, monkeypatch):
    app_client, _ = seed_client()
    seed_model(code="cls-general-v1")
    now = utcnow()
    store = get_object_store()
    queue = get_queue()

    assert process_next(queue, timeout=1) is False

    # image.thumbnail
    img_bytes = make_jpeg_bytes(200, 100)
    key = "ACME01/2026/12/imgt1.jpg"
    store.put_object(key, img_bytes, "image/jpeg")
    img = ImageAsset(
        id="imgt1",
        client_id=app_client.id,
        object_key=key,
        content_type="image/jpeg",
        size_bytes=len(img_bytes),
        width=200,
        height=100,
        sha256="b" * 64,
        status="A",
        expires_at=now + timedelta(days=10),
        created_at=now,
    )
    db.add(img)
    db.commit()

    monkeypatch.setattr(ThumbnailClient, "render", lambda self, d, ct, edge: b"thumb-bytes")
    queue.enqueue("image.thumbnail", {"image_id": img.id})
    assert process_next(queue, timeout=1) is True
    db.expire_all()
    assert db.get(ImageAsset, img.id).thumb_key == f"thumbs/{img.id}.jpg"
    assert store.get_object(f"thumbs/{img.id}.jpg") == b"thumb-bytes"

    # analysis.run
    job = AnalysisJob(
        job_no="AN-20261203-300001",
        client_id=app_client.id,
        image_id=img.id,
        model_code="cls-general-v1",
        status="Q",
        priority=5,
        attempt=0,
        callback_state="N",
        requested_at=now,
    )
    db.add(job)
    db.commit()
    queue.enqueue("analysis.run", {"job_id": job.id})
    assert process_next(queue, timeout=1) is True
    db.expire_all()
    assert db.get(AnalysisJob, job.id).status == "D"

    # webhook.deliver
    sub = WebhookSubscription(
        client_id=app_client.id,
        target_url="https://partner.example/hook",
        secret="s" * 20,
        events="analysis.completed",
        status="A",
        fail_count=0,
        created_at=now,
    )
    db.add(sub)
    db.commit()
    delivery = WebhookDelivery(
        subscription_id=sub.id,
        job_id=job.id,
        event="analysis.completed",
        payload='{"event":"analysis.completed"}',
        status="P",
        attempt=0,
        created_at=now,
    )
    db.add(delivery)
    db.commit()
    monkeypatch.setattr(sender, "post_signed", lambda *a, **kw: 200)
    queue.enqueue("webhook.deliver", {"delivery_id": delivery.id})
    assert process_next(queue, timeout=1) is True
    db.expire_all()
    assert db.get(WebhookDelivery, delivery.id).status == "S"

    # unknown type -> dead-letter
    queue.enqueue("unknown.event", {"x": 1})
    assert process_next(queue, timeout=1) is True

    # handler exception -> dead-letter
    queue.enqueue("analysis.run", {"job_id": 999999})
    assert process_next(queue, timeout=1) is True

    dl_files = list(clean_state["dead_dir"].glob("dead-*.jsonl"))
    assert len(dl_files) == 1
    lines = [json.loads(line) for line in dl_files[0].read_text(encoding="utf-8").splitlines()]
    assert len(lines) == 2
    assert lines[0]["reason"] == "unknown type"
    assert "NotFoundError" in lines[1]["reason"]
