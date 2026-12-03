from datetime import timedelta

import redis
from sqlalchemy import select

from lensdock.analyses.models import AnalysisJob
from lensdock.core.config import get_settings
from lensdock.core.db import utcnow
from lensdock.core.models import AuditLog
from lensdock.images.models import ImageAsset
from lensdock.integrations import imgprobe
from lensdock.integrations.object_store import ObjectStoreError, get_object_store
from lensdock.integrations.queue import get_queue
from tests.fakes import make_jpeg_bytes, make_probe_result


def test_upload_list_get_download_delete_flow(client, db, seed_client):
    app_client, key = seed_client()
    headers = {"X-Api-Key": key}
    img_bytes = make_jpeg_bytes()

    resp = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("cat.jpg", img_bytes, "image/jpeg")},
        data={"retention_days": "15", "label": "cat"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["duplicate"] is False
    assert data["width"] == 640
    assert data["height"] == 480
    assert data["has_thumbnail"] is False
    image_id = data["id"]

    msg = get_queue().pop(timeout=1)
    assert msg is not None
    assert msg["type"] == "image.thumbnail"
    assert msg["image_id"] == image_id

    dup = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("cat2.jpg", img_bytes, "image/jpeg")},
    )
    assert dup.status_code == 200
    assert dup.json()["duplicate"] is True
    assert dup.json()["id"] == image_id

    listed = client.get("/v1/images", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    got = client.get(f"/v1/images/{image_id}", headers=headers)
    assert got.status_code == 200
    assert got.json()["analysis_count"] == 0

    dl = client.get(f"/v1/images/{image_id}/download", headers=headers)
    assert dl.status_code == 200
    assert dl.json()["url"].startswith("memory://")

    thumb_missing = client.get(
        f"/v1/images/{image_id}/download",
        params={"variant": "thumb"},
        headers=headers,
    )
    assert thumb_missing.status_code == 404
    assert thumb_missing.json() == {
        "code": "THUMB_NOT_READY",
        "message": "썸네일이 아직 준비되지 않았습니다.",
    }

    deleted = client.delete(f"/v1/images/{image_id}", headers=headers)
    assert deleted.status_code == 204

    db.expire_all()
    row = db.get(ImageAsset, image_id)
    assert row is not None
    assert row.status == "D"
    assert row.deleted_at is not None
    assert get_object_store().get_object(row.object_key) == img_bytes

    after_del = client.get(f"/v1/images/{image_id}", headers=headers)
    assert after_del.status_code == 404
    assert after_del.json()["message"] == "이미지를 찾을 수 없습니다."


def test_upload_validation_and_size_boundaries(client, seed_client, monkeypatch):
    _, key = seed_client()
    headers = {"X-Api-Key": key}

    r_empty = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("empty.jpg", b"", "image/jpeg")},
    )
    assert r_empty.status_code == 400
    assert r_empty.json() == {"code": "EMPTY_FILE", "message": "빈 파일입니다."}

    monkeypatch.setenv("MAX_UPLOAD_BYTES", "1024")
    get_settings.cache_clear()

    r_exact = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("ok.jpg", b"a" * 1024, "image/jpeg")},
    )
    assert r_exact.status_code == 201

    r_over = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("big.jpg", b"b" * 1025, "image/jpeg")},
    )
    assert r_over.status_code == 413
    assert r_over.json() == {
        "code": "PAYLOAD_TOO_LARGE",
        "message": "파일 크기는 10MB를 넘을 수 없습니다.",
    }

    r_type = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("doc.pdf", b"pdf", "application/pdf")},
    )
    assert r_type.status_code == 415
    assert r_type.json() == {
        "code": "UNSUPPORTED_MEDIA",
        "message": "지원하지 않는 이미지 형식입니다.",
    }

    r_ret = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("ok2.jpg", b"xyz", "image/jpeg")},
        data={"retention_days": "0"},
    )
    assert r_ret.status_code == 400
    assert r_ret.json() == {
        "code": "INVALID_RETENTION",
        "message": "보관 기간은 1일에서 365일 사이여야 합니다.",
    }


def test_upload_probe_errors_and_uncaught_file_not_found(client, seed_client, monkeypatch):
    _, key = seed_client()
    headers = {"X-Api-Key": key}

    monkeypatch.setattr(
        imgprobe.subprocess,
        "run",
        lambda *a, **kw: make_probe_result(returncode=1, stderr=b"bad header"),
    )
    r_bad = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("bad.jpg", b"corrupt", "image/jpeg")},
    )
    assert r_bad.status_code == 415
    assert r_bad.json() == {
        "code": "UNSUPPORTED_MEDIA",
        "message": "이미지를 읽을 수 없습니다.",
    }

    def missing_bin(*a, **kw):
        raise FileNotFoundError("imgprobe not found")

    monkeypatch.setattr(imgprobe.subprocess, "run", missing_bin)
    r_missing = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("x.jpg", b"bytes", "image/jpeg")},
    )
    assert r_missing.status_code == 500
    assert r_missing.json() == {
        "code": "INTERNAL",
        "message": "서버 오류가 발생했습니다.",
    }


def test_upload_store_error_and_swallowed_queue_error(client, seed_client, monkeypatch):
    _, key = seed_client()
    headers = {"X-Api-Key": key}
    store = get_object_store()

    def broken_put(k, d, ct):
        raise ObjectStoreError("s3 down")

    with monkeypatch.context() as mp:
        mp.setattr(store, "put_object", broken_put)
        r_store = client.post(
            "/v1/images",
            headers=headers,
            files={"file": ("a.jpg", b"abc", "image/jpeg")},
        )
        assert r_store.status_code == 502
        assert r_store.json() == {
            "code": "UPSTREAM_ERROR",
            "message": "이미지 저장소에 저장하지 못했습니다.",
        }

    queue = get_queue()

    def broken_enqueue(*a, **kw):
        raise redis.RedisError("queue down")

    monkeypatch.setattr(queue, "enqueue", broken_enqueue)
    r_ok = client.post(
        "/v1/images",
        headers=headers,
        files={"file": ("b.jpg", b"def", "image/jpeg")},
    )
    assert r_ok.status_code == 201


def test_download_expired_and_delete_conflict_keeps_audit(client, db, seed_client):
    app_client, key = seed_client()
    headers = {"X-Api-Key": key}
    now = utcnow()
    img = ImageAsset(
        id="img111",
        client_id=app_client.id,
        object_key="ACME01/2026/01/img111.jpg",
        original_name="a.jpg",
        content_type="image/jpeg",
        size_bytes=10,
        width=100,
        height=100,
        sha256="0" * 64,
        status="A",
        expires_at=now - timedelta(seconds=1),
        created_at=now - timedelta(days=2),
    )
    db.add(img)
    db.add(
        AnalysisJob(
            job_no="AN-20261203-000099",
            client_id=app_client.id,
            image_id=img.id,
            model_code="cls-general-v1",
            status="R",
            priority=5,
            attempt=1,
            callback_state="N",
            requested_at=now,
        )
    )
    db.commit()

    r_exp = client.get(f"/v1/images/{img.id}/download", headers=headers)
    assert r_exp.status_code == 410
    assert r_exp.json() == {
        "code": "GONE",
        "message": "보관 기간이 지난 이미지입니다.",
    }

    r_del = client.delete(f"/v1/images/{img.id}", headers=headers)
    assert r_del.status_code == 409
    assert r_del.json() == {
        "code": "CONFLICT",
        "message": "분석이 진행 중인 이미지는 삭제할 수 없습니다.",
    }

    audits = db.execute(
        select(AuditLog).where(
            AuditLog.action == "image.delete", AuditLog.target_id == img.id
        )
    ).scalars().all()
    assert len(audits) == 1
