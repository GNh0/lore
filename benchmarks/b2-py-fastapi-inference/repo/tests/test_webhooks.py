from datetime import timedelta
import json

import httpx
import pytest
from sqlalchemy import select

from lensdock.analyses.models import AnalysisJob
from lensdock.core.config import get_settings
from lensdock.core.db import utcnow
from lensdock.core.errors import NotFoundError
from lensdock.images.models import ImageAsset
from lensdock.webhooks import sender
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription


def test_webhook_crud_validations_and_cascade(client, db, seed_client, monkeypatch):
    app_client, key = seed_client()
    headers = {"X-Api-Key": key}

    # APP_ENV=test -> http:// rejected
    r_http = client.post(
        "/v1/webhooks",
        headers=headers,
        json={"target_url": "http://partner.example/hook"},
    )
    assert r_http.status_code == 400
    assert r_http.json() == {
        "code": "INSECURE_URL",
        "message": "웹훅 주소는 https여야 합니다.",
    }

    # empty events
    r_empty = client.post(
        "/v1/webhooks",
        headers=headers,
        json={"target_url": "https://partner.example/hook", "events": []},
    )
    assert r_empty.status_code == 400
    assert r_empty.json() == {
        "code": "NO_EVENTS",
        "message": "이벤트를 하나 이상 지정해야 합니다.",
    }

    # unknown event
    r_unk = client.post(
        "/v1/webhooks",
        headers=headers,
        json={"target_url": "https://partner.example/hook", "events": ["job.weird"]},
    )
    assert r_unk.status_code == 400
    assert r_unk.json() == {
        "code": "UNKNOWN_EVENT",
        "message": "지원하지 않는 이벤트입니다: job.weird",
    }

    # create valid
    r_create = client.post(
        "/v1/webhooks",
        headers=headers,
        json={
            "target_url": "https://partner.example/hook1",
            "events": ["analysis.completed", "analysis.failed"],
        },
    )
    assert r_create.status_code == 201
    sub1 = r_create.json()
    assert "secret" in sub1 and len(sub1["secret"]) == 32
    sub1_id = sub1["id"]

    # duplicate url
    r_dup = client.post(
        "/v1/webhooks",
        headers=headers,
        json={"target_url": "https://partner.example/hook1"},
    )
    assert r_dup.status_code == 409
    assert r_dup.json()["message"] == "이미 등록된 웹훅 주소입니다."

    # list has no secret
    r_list = client.get("/v1/webhooks", headers=headers)
    assert r_list.status_code == 200
    assert len(r_list.json()) == 1
    assert "secret" not in r_list.json()[0]

    # max 5 subscriptions
    for idx in range(2, 6):
        r = client.post(
            "/v1/webhooks",
            headers=headers,
            json={"target_url": f"https://partner.example/hook{idx}"},
        )
        assert r.status_code == 201

    r_sixth = client.post(
        "/v1/webhooks",
        headers=headers,
        json={"target_url": "https://partner.example/hook6"},
    )
    assert r_sixth.status_code == 409
    assert r_sixth.json()["message"] == "웹훅은 고객당 5개까지 등록할 수 있습니다."

    # update validations
    r_404 = client.patch("/v1/webhooks/9999", headers=headers, json={"status": "P"})
    assert r_404.status_code == 404
    assert r_404.json()["message"] == "웹훅을 찾을 수 없습니다."

    r_none = client.patch(f"/v1/webhooks/{sub1_id}", headers=headers, json={})
    assert r_none.status_code == 400
    assert r_none.json() == {
        "code": "NOTHING_TO_UPDATE",
        "message": "변경할 항목이 없습니다.",
    }

    r_bad_status = client.patch(
        f"/v1/webhooks/{sub1_id}", headers=headers, json={"status": "D"}
    )
    assert r_bad_status.status_code == 400
    assert r_bad_status.json() == {
        "code": "INVALID_STATUS",
        "message": "상태는 A 또는 P만 지정할 수 있습니다.",
    }

    # pause & reactivate resets fail_count
    sub_row = db.get(WebhookSubscription, sub1_id)
    sub_row.fail_count = 7
    db.commit()

    r_pause = client.patch(
        f"/v1/webhooks/{sub1_id}", headers=headers, json={"status": "P"}
    )
    assert r_pause.status_code == 200
    assert r_pause.json()["status"] == "P"

    r_active = client.patch(
        f"/v1/webhooks/{sub1_id}", headers=headers, json={"status": "A"}
    )
    assert r_active.status_code == 200
    assert r_active.json()["fail_count"] == 0

    # add delivery, then delete subscription -> cascade deletes delivery
    delivery = WebhookDelivery(
        subscription_id=sub1_id,
        job_id=None,
        event="analysis.completed",
        payload="{}",
        status="F",
        attempt=1,
        created_at=utcnow(),
    )
    db.add(delivery)
    db.commit()

    r_del = client.delete(f"/v1/webhooks/{sub1_id}", headers=headers)
    assert r_del.status_code == 204
    db.expire_all()
    assert db.get(WebhookSubscription, sub1_id) is None
    assert db.execute(select(WebhookDelivery)).scalars().all() == []

    # local env allows http://
    monkeypatch.setenv("APP_ENV", "local")
    get_settings.cache_clear()
    r_local = client.post(
        "/v1/webhooks",
        headers=headers,
        json={"target_url": "http://partner.example/local"},
    )
    assert r_local.status_code == 201


def test_deliveries_redeliver_and_test_event(client, db, seed_client, monkeypatch):
    app_client, key = seed_client()
    headers = {"X-Api-Key": key}
    now = utcnow()
    sub = WebhookSubscription(
        client_id=app_client.id,
        target_url="https://partner.example/hook",
        secret="s" * 24,
        events="analysis.completed",
        status="A",
        fail_count=0,
        created_at=now,
    )
    db.add(sub)
    db.commit()

    d_ok = WebhookDelivery(
        subscription_id=sub.id,
        job_id=None,
        event="analysis.completed",
        payload='{"event":"analysis.completed"}',
        status="S",
        attempt=1,
        created_at=now,
    )
    d_fail = WebhookDelivery(
        subscription_id=sub.id,
        job_id=None,
        event="analysis.completed",
        payload='{"event":"analysis.completed"}',
        status="F",
        attempt=2,
        last_error="HTTP 500",
        created_at=now,
    )
    db.add_all([d_ok, d_fail])
    db.commit()

    r_list = client.get(f"/v1/webhooks/{sub.id}/deliveries", headers=headers)
    assert r_list.status_code == 200
    assert len(r_list.json()) == 2

    r_404 = client.post("/v1/webhooks/deliveries/9999/redeliver", headers=headers)
    assert r_404.status_code == 404
    assert r_404.json()["message"] == "전송 기록을 찾을 수 없습니다."

    r_ok_conflict = client.post(
        f"/v1/webhooks/deliveries/{d_ok.id}/redeliver", headers=headers
    )
    assert r_ok_conflict.status_code == 409
    assert r_ok_conflict.json()["message"] == "실패한 전송만 다시 보낼 수 있습니다."

    r_re = client.post(
        f"/v1/webhooks/deliveries/{d_fail.id}/redeliver", headers=headers
    )
    assert r_re.status_code == 202
    assert r_re.json()["status"] == "P"
    assert r_re.json()["attempt"] == 0

    sub.status = "P"
    d_fail.status = "D"
    db.commit()
    r_paused = client.post(
        f"/v1/webhooks/deliveries/{d_fail.id}/redeliver", headers=headers
    )
    assert r_paused.status_code == 409
    assert r_paused.json()["message"] == "중지된 웹훅으로는 다시 보낼 수 없습니다."

    # test event works even when paused
    monkeypatch.setattr(sender, "post_signed", lambda *a, **kw: 204)
    r_test = client.post(f"/v1/webhooks/{sub.id}/test", headers=headers)
    assert r_test.status_code == 200
    assert r_test.json() == {"delivered": True, "status_code": 204, "error": None}

    def raise_err(*a, **kw):
        raise httpx.ConnectError("refused")

    monkeypatch.setattr(sender, "post_signed", raise_err)
    r_test_fail = client.post(f"/v1/webhooks/{sub.id}/test", headers=headers)
    assert r_test_fail.status_code == 200
    assert r_test_fail.json()["delivered"] is False
    assert r_test_fail.json()["status_code"] is None
    assert "refused" in r_test_fail.json()["error"]


def test_post_signed_signature_header():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200)

    transport = httpx.MockTransport(handler)
    code1 = sender.post_signed(
        "https://partner.example/h",
        "my-secret-value-1234",
        "ping",
        {"a": 1},
        transport=transport,
    )
    assert code1 == 200
    assert seen[0].headers["X-LensDock-Event"] == "ping"
    assert seen[0].headers["X-LensDock-Signature"].startswith("sha256=")

    code2 = sender.post_signed(
        "https://partner.example/h",
        None,
        "ping",
        {"a": 1},
        transport=transport,
    )
    assert code2 == 200
    assert "X-LensDock-Signature" not in seen[1].headers


def test_deliver_delivery_paths(db, seed_client, monkeypatch):
    app_client, _ = seed_client()
    now = utcnow()
    img = ImageAsset(
        id="img_w1",
        client_id=app_client.id,
        object_key="k",
        content_type="image/jpeg",
        size_bytes=1,
        sha256="a" * 64,
        status="A",
        expires_at=now + timedelta(days=5),
        created_at=now,
    )
    db.add(img)
    job = AnalysisJob(
        job_no="AN-20261203-200001",
        client_id=app_client.id,
        image_id=img.id,
        model_code="m1",
        status="D",
        priority=5,
        attempt=1,
        callback_state="P",
        requested_at=now,
    )
    db.add(job)
    sub = WebhookSubscription(
        client_id=app_client.id,
        target_url="https://partner.example/hook",
        secret="s" * 20,
        events="analysis.completed",
        status="A",
        fail_count=3,
        created_at=now,
    )
    db.add(sub)
    db.commit()

    def make_delivery(status="P", attempt=0):
        d = WebhookDelivery(
            subscription_id=sub.id,
            job_id=job.id,
            event="analysis.completed",
            payload=json.dumps({"event": "analysis.completed"}),
            status=status,
            attempt=attempt,
            created_at=now,
        )
        db.add(d)
        db.commit()
        return d

    with pytest.raises(NotFoundError):
        sender.deliver_delivery(db, 99999)

    # 2xx success
    d1 = make_delivery()
    monkeypatch.setattr(sender, "post_signed", lambda *a, **kw: 200)
    assert sender.deliver_delivery(db, d1.id) == "S"
    db.refresh(d1)
    db.refresh(sub)
    db.refresh(job)
    assert d1.status == "S"
    assert sub.fail_count == 0
    assert job.callback_state == "S"

    # 500 -> F with 30s backoff, then 5th failure -> D
    d2 = make_delivery()
    monkeypatch.setattr(sender, "post_signed", lambda *a, **kw: 500)
    before = utcnow()
    assert sender.deliver_delivery(db, d2.id) == "F"
    db.refresh(d2)
    assert d2.attempt == 1
    assert d2.next_retry_at is not None
    assert 25 <= (d2.next_retry_at - before).total_seconds() <= 35

    for expected in ("F", "F", "F", "D"):
        assert sender.deliver_delivery(db, d2.id) == expected
    db.refresh(d2)
    db.refresh(sub)
    db.refresh(job)
    assert d2.attempt == 5
    assert sub.fail_count == 1
    assert job.callback_state == "F"

    # 410 -> delivery D and subscription D immediately
    d3 = make_delivery()
    monkeypatch.setattr(sender, "post_signed", lambda *a, **kw: 410)
    assert sender.deliver_delivery(db, d3.id) == "D"
    db.refresh(sub)
    assert sub.status == "D"

    # inactive subscription -> D without increasing attempt
    d4 = make_delivery()
    assert sender.deliver_delivery(db, d4.id) == "D"
    db.refresh(d4)
    assert d4.attempt == 0
    assert d4.last_error == "subscription inactive"
