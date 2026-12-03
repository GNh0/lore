from datetime import timedelta

import httpx
import pytest
from sqlalchemy import select, text

from lensdock.analyses import postprocess
from lensdock.analyses.models import AnalysisJob, AnalysisResult
from lensdock.analyses.runner import run_analysis
from lensdock.core.db import meter_engine, utcnow
from lensdock.core.errors import NotFoundError
from lensdock.images.models import ImageAsset
from lensdock.integrations.object_store import ObjectStoreError, get_object_store
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription
from tests.fakes import make_jpeg_bytes


def _seed_image(db, client_id: int, image_id: str = "img001", width: int = 100, height: int = 100, status: str = "A"):
    now = utcnow()
    key = f"ACME01/2026/12/{image_id}.jpg"
    get_object_store().put_object(key, make_jpeg_bytes(), "image/jpeg")
    img = ImageAsset(
        id=image_id,
        client_id=client_id,
        object_key=key,
        original_name="a.jpg",
        content_type="image/jpeg",
        size_bytes=50,
        width=width,
        height=height,
        sha256=image_id.ljust(64, "0"),
        status=status,
        expires_at=now + timedelta(days=30),
        created_at=now,
    )
    db.add(img)
    db.commit()
    return img


def test_list_models_without_auth(client, seed_model):
    seed_model(code="m-enabled", name="Enabled", enabled=True)
    seed_model(code="m-disabled", name="Disabled", enabled=False)

    resp = client.get("/v1/models")
    assert resp.status_code == 200
    codes = [m["code"] for m in resp.json()]
    assert codes == ["m-enabled"]


def test_submit_get_list_cancel_retry(client, db, seed_client, seed_model):
    app_client, key = seed_client(monthly_quota=0)
    headers = {"X-Api-Key": key}
    seed_model(code="cls-general-v1", postprocessor="labels")
    img = _seed_image(db, app_client.id)

    r_missing = client.post(
        "/v1/analyses",
        headers=headers,
        json={"image_id": "nope", "model_code": "cls-general-v1"},
    )
    assert r_missing.status_code == 404
    assert r_missing.json()["message"] == "이미지를 찾을 수 없습니다."

    r_model = client.post(
        "/v1/analyses",
        headers=headers,
        json={"image_id": img.id, "model_code": "unknown"},
    )
    assert r_model.status_code == 400
    assert r_model.json() == {
        "code": "UNKNOWN_MODEL",
        "message": "지원하지 않는 모델입니다.",
    }

    r_sub = client.post(
        "/v1/analyses",
        headers=headers,
        json={"image_id": img.id, "model_code": "cls-general-v1", "priority": 8},
    )
    assert r_sub.status_code == 202
    job_no = r_sub.json()["job_no"]
    assert r_sub.json()["status"] == "Q"
    assert r_sub.json()["status_name"] == "대기"

    r_dup = client.post(
        "/v1/analyses",
        headers=headers,
        json={"image_id": img.id, "model_code": "cls-general-v1"},
    )
    assert r_dup.status_code == 409
    assert r_dup.json()["message"] == "이미 진행 중인 분석이 있습니다."

    r_get = client.get(f"/v1/analyses/{job_no}", headers=headers)
    assert r_get.status_code == 200
    assert r_get.json()["results"] == []

    r_list = client.get("/v1/analyses", headers=headers, params={"status": "Q"})
    assert r_list.status_code == 200
    assert r_list.json()["total"] == 1

    r_cancel = client.post(f"/v1/analyses/{job_no}/cancel", headers=headers)
    assert r_cancel.status_code == 200
    assert r_cancel.json()["status"] == "C"
    assert r_cancel.json()["error_code"] == "CANCELED"
    assert r_cancel.json()["status_name"] == "취소"

    r_cancel_again = client.post(f"/v1/analyses/{job_no}/cancel", headers=headers)
    assert r_cancel_again.status_code == 409
    assert r_cancel_again.json()["message"] == "대기 중인 작업만 취소할 수 있습니다."

    r_retry = client.post(f"/v1/analyses/{job_no}/retry", headers=headers)
    assert r_retry.status_code == 202
    new_no = r_retry.json()["job_no"]
    assert new_no != job_no

    db.expire_all()
    old_job = db.execute(select(AnalysisJob).where(AnalysisJob.job_no == job_no)).scalar_one()
    new_job = db.execute(select(AnalysisJob).where(AnalysisJob.job_no == new_no)).scalar_one()
    assert old_job.status == "C"
    assert new_job.retry_of == old_job.id

    r_retry_q = client.post(f"/v1/analyses/{new_no}/retry", headers=headers)
    assert r_retry_q.status_code == 409
    assert r_retry_q.json()["message"] == "실패하거나 취소된 작업만 다시 요청할 수 있습니다."

    new_job.status = "R"
    db.commit()
    r_cancel_running = client.post(f"/v1/analyses/{new_no}/cancel", headers=headers)
    assert r_cancel_running.status_code == 409
    assert r_cancel_running.json()["message"] == "대기 중인 작업만 취소할 수 있습니다."

    img.status = "D"
    new_job.status = "F"
    db.commit()
    r_retry_gone = client.post(f"/v1/analyses/{new_no}/retry", headers=headers)
    assert r_retry_gone.status_code == 409
    assert r_retry_gone.json()["message"] == "이미지가 삭제되어 다시 요청할 수 없습니다."

    r_not_found = client.get("/v1/analyses/AN-99999999-999999", headers=headers)
    assert r_not_found.status_code == 404
    assert r_not_found.json()["message"] == "분석 작업을 찾을 수 없습니다."


def test_quota_limit_override_and_number_gap(client, db, seed_client, seed_model):
    app_client, key = seed_client(monthly_quota=1)
    headers = {"X-Api-Key": key}
    seed_model(code="cls-general-v1")
    img1 = _seed_image(db, app_client.id, "imga")
    img2 = _seed_image(db, app_client.id, "imgb")

    r1 = client.post(
        "/v1/analyses",
        headers=headers,
        json={"image_id": img1.id, "model_code": "cls-general-v1", "wait": True},
    )
    assert r1.status_code == 200
    no1 = r1.json()["job_no"]
    assert no1.endswith("-000001")
    assert r1.json()["status"] == "D"
    assert len(r1.json()["results"]) == 2

    r2 = client.post(
        "/v1/analyses",
        headers=headers,
        json={"image_id": img2.id, "model_code": "cls-general-v1"},
    )
    assert r2.status_code == 429
    assert r2.json() == {
        "code": "QUOTA_EXCEEDED",
        "message": "이번 달 분석 한도를 초과했습니다.",
    }

    future = (utcnow() + timedelta(days=5)).date()
    db.execute(
        text(
            "INSERT INTO quota_override (client_id, monthly_limit, valid_until, memo) "
            "VALUES (:cid, 5, :until, 'promo')"
        ),
        {"cid": app_client.id, "until": future},
    )
    db.commit()

    r3 = client.post(
        "/v1/analyses",
        headers=headers,
        json={"image_id": img2.id, "model_code": "cls-general-v1"},
    )
    assert r3.status_code == 202
    assert r3.json()["job_no"].endswith("-000003")


def test_run_analysis_all_paths(db, seed_client, seed_model, clean_state, monkeypatch):
    app_client, _ = seed_client()
    vision = clean_state["vision"]
    seed_model(code="m-labels", postprocessor="labels", max_pixels=500_000)
    seed_model(code="m-boxes", postprocessor="boxes", max_pixels=500_000)
    seed_model(code="m-ocr", postprocessor="ocr", max_pixels=500_000)
    seed_model(code="m-none", postprocessor="missing_fn", max_pixels=500_000)
    seed_model(code="m-off", enabled=False)

    sub = WebhookSubscription(
        client_id=app_client.id,
        target_url="https://partner.example/hook",
        secret="s" * 20,
        events="analysis.completed,analysis.failed",
        status="A",
        fail_count=0,
        created_at=utcnow(),
    )
    db.add(sub)
    db.commit()

    def make_job(job_no: str, image_id: str, model_code: str, status: str = "Q") -> AnalysisJob:
        job = AnalysisJob(
            job_no=job_no,
            client_id=app_client.id,
            image_id=image_id,
            model_code=model_code,
            status=status,
            priority=5,
            attempt=0,
            callback_state="N",
            requested_at=utcnow(),
        )
        db.add(job)
        db.commit()
        return job

    with pytest.raises(NotFoundError):
        run_analysis(db, 99999)

    img_ok = _seed_image(db, app_client.id, "img_ok", 100, 100)
    j_done = make_job("AN-20261203-100001", img_ok.id, "m-labels")
    assert run_analysis(db, j_done.id) == "D"
    db.refresh(j_done)
    assert j_done.callback_state == "P"
    assert len(db.execute(select(WebhookDelivery)).scalars().all()) == 1
    with meter_engine.connect() as conn:
        usage_rows = conn.execute(text("SELECT job_no, units FROM usage_ledger")).all()
    assert usage_rows == [("AN-20261203-100001", 2)]

    # Skip when not Q
    assert run_analysis(db, j_done.id) == "D"

    # post_boxes, post_ocr, unknown postprocessor
    j_box = make_job("AN-20261203-100002", img_ok.id, "m-boxes")
    assert run_analysis(db, j_box.id) == "D"
    box_results = db.execute(select(AnalysisResult).where(AnalysisResult.job_id == j_box.id)).scalars().all()
    assert len(box_results) == 1

    j_ocr = make_job("AN-20261203-100003", img_ok.id, "m-ocr")
    vision.infer_responses.append(
        httpx.Response(
            200,
            json={
                "request_id": "req-ocr",
                "predictions": [
                    {"label": "hello", "score": 0.9, "box": None},
                    {"label": "world", "score": 0.7, "box": None},
                    {"label": "low", "score": 0.2, "box": None},
                ],
                "units": 1,
            },
        )
    )
    assert run_analysis(db, j_ocr.id) == "D"
    ocr_res = db.execute(select(AnalysisResult).where(AnalysisResult.job_id == j_ocr.id)).scalar_one()
    assert ocr_res.label == "hello world"
    assert ocr_res.score == 0.7

    j_none = make_job("AN-20261203-100004", img_ok.id, "m-none")
    assert run_analysis(db, j_none.id) == "D"
    none_res = db.execute(select(AnalysisResult).where(AnalysisResult.job_id == j_none.id)).scalars().all()
    assert len(none_res) == 3

    # IMAGE_GONE
    img_del = _seed_image(db, app_client.id, "img_del", status="D")
    j_gone = make_job("AN-20261203-100005", img_del.id, "m-labels")
    assert run_analysis(db, j_gone.id) == "F"
    db.refresh(j_gone)
    assert j_gone.error_code == "IMAGE_GONE"

    # MODEL_DISABLED
    j_dis = make_job("AN-20261203-100006", img_ok.id, "m-off")
    assert run_analysis(db, j_dis.id) == "F"
    db.refresh(j_dis)
    assert j_dis.error_code == "MODEL_DISABLED"

    # TOO_LARGE
    img_big = _seed_image(db, app_client.id, "img_big", width=1000, height=1000)
    j_big = make_job("AN-20261203-100007", img_big.id, "m-labels")
    assert run_analysis(db, j_big.id) == "F"
    db.refresh(j_big)
    assert j_big.error_code == "TOO_LARGE"

    # STORE_ERROR
    img_nostore = _seed_image(db, app_client.id, "img_nostore")
    get_object_store().delete_object(img_nostore.object_key)
    j_store = make_job("AN-20261203-100008", img_nostore.id, "m-labels")
    assert run_analysis(db, j_store.id) == "F"
    db.refresh(j_store)
    assert j_store.error_code == "STORE_ERROR"

    # RATE_LIMITED requeue twice then fail on attempt 3
    j_rl = make_job("AN-20261203-100009", img_ok.id, "m-labels")
    vision.infer_responses.extend([httpx.Response(429), httpx.Response(429), httpx.Response(429)])
    assert run_analysis(db, j_rl.id) == "Q"
    assert run_analysis(db, j_rl.id) == "Q"
    assert run_analysis(db, j_rl.id) == "F"
    db.refresh(j_rl)
    assert j_rl.error_code == "RATE_LIMITED"
    assert j_rl.attempt == 3

    # MODEL_TIMEOUT
    j_to = make_job("AN-20261203-100010", img_ok.id, "m-labels")
    vision.infer_responses.append(httpx.ReadTimeout("timed out"))
    assert run_analysis(db, j_to.id) == "F"
    db.refresh(j_to)
    assert j_to.error_code == "MODEL_TIMEOUT"

    # MODEL_REJECTED (with code and without)
    j_rej1 = make_job("AN-20261203-100011", img_ok.id, "m-labels")
    vision.infer_responses.append(httpx.Response(400, json={"error": "BAD_IMAGE"}))
    assert run_analysis(db, j_rej1.id) == "F"
    db.refresh(j_rej1)
    assert j_rej1.error_code == "BAD_IMAGE"

    j_rej2 = make_job("AN-20261203-100012", img_ok.id, "m-labels")
    vision.infer_responses.append(httpx.Response(400, text="plain error"))
    assert run_analysis(db, j_rej2.id) == "F"
    db.refresh(j_rej2)
    assert j_rej2.error_code == "MODEL_REJECTED"

    # MODEL_ERROR
    j_err = make_job("AN-20261203-100013", img_ok.id, "m-labels")
    vision.infer_responses.append(httpx.Response(503))
    assert run_analysis(db, j_err.id) == "F"
    db.refresh(j_err)
    assert j_err.error_code == "MODEL_ERROR"

    # Uncaught postprocessor exception leaves status R
    j_boom = make_job("AN-20261203-100014", img_ok.id, "m-labels")

    def boom(_preds):
        raise RuntimeError("post boom")

    monkeypatch.setattr(postprocess, "post_labels", boom)
    with pytest.raises(RuntimeError, match="post boom"):
        run_analysis(db, j_boom.id)
    db.refresh(j_boom)
    assert j_boom.status == "R"
