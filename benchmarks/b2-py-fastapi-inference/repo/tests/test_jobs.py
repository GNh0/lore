from datetime import timedelta
from pathlib import Path

from sqlalchemy import select, text

from lensdock.analyses.models import AnalysisJob, AnalysisResult
from lensdock.core.db import meter_engine, utcnow
from lensdock.images.models import ImageAsset
from lensdock.integrations.object_store import ObjectStoreError, get_object_store
from lensdock.integrations.queue import get_queue
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription
from lensdock.worker import jobs


def test_purge_expired_images_and_ignores_purged_client_x(db, seed_client):
    app_client, _ = seed_client()
    now = utcnow()
    store = get_object_store()

    store.put_object("k_del", b"1", "image/jpeg")
    store.put_object("thumbs/img_del.jpg", b"t", "image/jpeg")
    store.put_object("k_exp", b"2", "image/jpeg")
    store.put_object("k_keep_x", b"3", "image/jpeg")

    img_del = ImageAsset(
        id="img_del",
        client_id=app_client.id,
        object_key="k_del",
        thumb_key="thumbs/img_del.jpg",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="1" * 64,
        status="D",
        expires_at=now + timedelta(days=5),
        created_at=now - timedelta(days=1),
        deleted_at=now - timedelta(hours=1),
    )
    img_exp = ImageAsset(
        id="img_exp",
        client_id=app_client.id,
        object_key="k_exp",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="2" * 64,
        status="A",
        expires_at=now - timedelta(minutes=1),
        created_at=now - timedelta(days=2),
    )
    img_fail = ImageAsset(
        id="img_fail",
        client_id=app_client.id,
        object_key="missing_key",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="3" * 64,
        status="D",
        expires_at=now - timedelta(minutes=1),
        created_at=now - timedelta(days=2),
    )
    img_purged_x = ImageAsset(
        id="img_purged_x",
        client_id=app_client.id,
        object_key="k_keep_x",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="4" * 64,
        status="X",
        expires_at=now - timedelta(days=1),
        created_at=now - timedelta(days=2),
        deleted_at=now - timedelta(hours=2),
    )
    db.add_all([img_del, img_exp, img_fail, img_purged_x])
    db.commit()

    res = jobs.purge_expired_images()
    assert res == {"purged": 2, "failed": 1}

    db.expire_all()
    assert db.get(ImageAsset, "img_del").status == "X"
    assert db.get(ImageAsset, "img_exp").status == "X"
    assert db.get(ImageAsset, "img_fail").status == "D"
    assert store.get_object("k_keep_x") == b"3"


def test_reap_stale_jobs(db, seed_client):
    app_client, _ = seed_client()
    now = utcnow()
    img = ImageAsset(
        id="img_r1",
        client_id=app_client.id,
        object_key="k",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="c" * 64,
        status="A",
        expires_at=now + timedelta(days=5),
        created_at=now,
    )
    db.add(img)
    j_stale = AnalysisJob(
        job_no="AN-20261203-400001",
        client_id=app_client.id,
        image_id=img.id,
        model_code="m1",
        status="R",
        priority=5,
        attempt=1,
        callback_state="N",
        requested_at=now - timedelta(minutes=50),
        started_at=now - timedelta(minutes=40),
    )
    j_orphan = AnalysisJob(
        job_no="AN-20261203-400002",
        client_id=app_client.id,
        image_id=img.id,
        model_code="m1",
        status="Q",
        priority=5,
        attempt=0,
        callback_state="N",
        requested_at=now - timedelta(minutes=20),
    )
    db.add_all([j_stale, j_orphan])
    db.commit()

    res = jobs.reap_stale_jobs()
    assert res == {"closed": 1, "requeued": 1}

    db.expire_all()
    j_stale_db = db.get(AnalysisJob, j_stale.id)
    assert j_stale_db.status == "C"
    assert j_stale_db.error_code == "TIMEOUT"
    assert j_stale_db.error_message == "처리 시간이 초과되어 종료되었습니다."

    msg = get_queue().pop(timeout=1)
    assert msg is not None and msg["job_id"] == j_orphan.id


def test_retry_failed_deliveries_and_disable_sub(db, seed_client, clean_state):
    app_client, _ = seed_client()
    now = utcnow()
    sub = WebhookSubscription(
        client_id=app_client.id,
        target_url="https://partner.example/hook",
        secret="s" * 20,
        events="analysis.completed",
        status="A",
        fail_count=10,
        created_at=now,
    )
    db.add(sub)
    db.commit()

    d_due = WebhookDelivery(
        subscription_id=sub.id,
        job_id=None,
        event="analysis.completed",
        payload="{}",
        status="F",
        attempt=1,
        next_retry_at=now - timedelta(seconds=5),
        created_at=now,
    )
    db.add(d_due)
    db.commit()

    res = jobs.retry_failed_deliveries()
    assert res == {"requeued": 1, "disabled": 1}

    db.expire_all()
    assert db.get(WebhookDelivery, d_due.id).status == "P"
    assert db.get(WebhookSubscription, sub.id).status == "D"
    assert len(clean_state["smtp"].sent) == 1
    assert "웹훅 자동 중지" in clean_state["smtp"].sent[0]["subject"]


def test_send_daily_digest(db, seed_client, clean_state):
    assert jobs.send_daily_digest() is False
    assert clean_state["smtp"].sent == []

    app_client, _ = seed_client()
    now = utcnow()
    yesterday = now.replace(hour=12, minute=0, second=0, microsecond=0) - timedelta(days=1)
    img = ImageAsset(
        id="img_d1",
        client_id=app_client.id,
        object_key="k",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="d" * 64,
        status="A",
        expires_at=now + timedelta(days=5),
        created_at=yesterday,
    )
    db.add(img)
    db.add(
        AnalysisJob(
            job_no="AN-20261202-000001",
            client_id=app_client.id,
            image_id=img.id,
            model_code="m1",
            status="D",
            priority=5,
            attempt=1,
            callback_state="N",
            requested_at=yesterday,
            finished_at=yesterday,
        )
    )
    db.commit()

    assert jobs.send_daily_digest() is True
    assert len(clean_state["smtp"].sent) == 1
    body = clean_state["smtp"].sent[0]["body"]
    assert "이미지 등록: 1건" in body
    assert "분석 완료: 1건" in body


def test_archive_old_jobs_deletes_results_and_keeps_jobs(db, seed_client):
    app_client, _ = seed_client()
    now = utcnow()
    old = now - timedelta(days=200)
    img = ImageAsset(
        id="img_a1",
        client_id=app_client.id,
        object_key="k",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="e" * 64,
        status="A",
        expires_at=now + timedelta(days=5),
        created_at=old,
    )
    db.add(img)
    job = AnalysisJob(
        job_no="AN-20260101-000001",
        client_id=app_client.id,
        image_id=img.id,
        model_code="m1",
        status="D",
        priority=5,
        attempt=1,
        callback_state="N",
        requested_at=old,
        finished_at=old,
    )
    db.add(job)
    db.commit()
    db.add(
        AnalysisResult(
            job_id=job.id,
            rank=1,
            label="cat",
            score=0.9,
            created_at=old,
        )
    )
    db.commit()

    deleted = jobs.archive_old_jobs()
    assert deleted == 1
    db.expire_all()
    assert db.get(AnalysisJob, job.id) is not None
    assert db.execute(select(AnalysisResult)).scalars().all() == []


def test_export_usage_report_job(db, seed_client):
    app_client, _ = seed_client(code="ACME01", name="Acme")
    now = utcnow()
    prev_year, prev_month = (now.year - 1, 12) if now.month == 1 else (now.year, now.month - 1)
    with meter_engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO usage_ledger (client_code, job_no, model_code, units, occurred_at) "
                "VALUES ('ACME01', 'AN-1', 'm1', 3, :dt)"
            ),
            {"dt": now.replace(year=prev_year, month=prev_month, day=5, hour=10)},
        )

    out_path = Path(jobs.export_usage_report())
    assert out_path.exists()
    assert out_path.name == f"usage-{prev_year:04d}{prev_month:02d}.csv"
    content = out_path.read_text(encoding="utf-8-sig")
    assert "client_code,client_name,model_code,jobs,units" in content
    assert "ACME01,Acme,m1,1,3" in content
