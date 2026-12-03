import re

from sqlalchemy import select

from lensdock.core.audit import write_audit
from lensdock.core.models import AuditLog
from lensdock.core.numbering import next_job_no
from lensdock.core.retry import retry_on
from lensdock.integrations.hasher import compute_phash
from lensdock.integrations.queue import get_queue


def test_health_ok(client):
    resp = client.get("/healthz")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "db": True, "queue": True}


def test_health_degraded_when_queue_down(client, monkeypatch):
    def broken_ping(self):
        raise RuntimeError("redis down")

    monkeypatch.setattr(type(get_queue()), "ping", broken_ping)
    resp = client.get("/healthz")
    assert resp.status_code == 503
    assert resp.json() == {"status": "degraded", "db": True, "queue": False}


def test_auth_errors(client, seed_client):
    resp = client.get("/v1/images")
    assert resp.status_code == 401
    assert resp.json() == {"code": "UNAUTHORIZED", "message": "API 키가 필요합니다."}

    resp = client.get("/v1/images", headers={"X-Api-Key": "wrong-key"})
    assert resp.status_code == 401
    assert resp.json() == {
        "code": "UNAUTHORIZED",
        "message": "유효하지 않은 API 키입니다.",
    }

    _, key = seed_client(code="SUSP01", api_key="ld_suspended_key", status="S")
    resp = client.get("/v1/images", headers={"X-Api-Key": key})
    assert resp.status_code == 403
    assert resp.json() == {
        "code": "FORBIDDEN",
        "message": "사용이 중지된 고객입니다.",
    }


def test_validation_422_shape(client, seed_client):
    _, key = seed_client()
    resp = client.get(
        "/v1/images",
        params={"limit": 999},
        headers={"X-Api-Key": key},
    )
    assert resp.status_code == 422
    body = resp.json()
    assert body["code"] == "INVALID_REQUEST"
    assert body["message"] == "요청 값이 올바르지 않습니다."
    assert "query.limit" in body["fields"]


def test_legacy_route_is_404(client, seed_client):
    _, key = seed_client()
    resp = client.post(
        "/v0/analyze",
        headers={"X-Api-Key": key},
        data={"image_id": "abc", "model": "cls-general-v1"},
    )
    assert resp.status_code == 404


def test_next_job_no_format_and_sequence():
    first = next_job_no()
    second = next_job_no()
    assert re.fullmatch(r"AN-\d{8}-\d{6}", first)
    assert first.endswith("-000001")
    assert second.endswith("-000002")


def test_write_audit_truncates_and_swallows_errors(db, monkeypatch):
    write_audit("tester", "test.act", "item", "1", detail="x" * 600)
    row = db.execute(select(AuditLog)).scalar_one()
    assert len(row.detail) == 500

    from sqlalchemy.exc import OperationalError
    from lensdock.core import audit as audit_mod

    class BrokenSession:
        def add(self, obj):
            pass

        def commit(self):
            raise OperationalError("stmt", {}, Exception("db down"))

        def rollback(self):
            pass

        def close(self):
            pass

    monkeypatch.setattr(audit_mod, "SessionLocal", lambda: BrokenSession())
    write_audit("tester", "test.fail", "item", "2")


def test_retry_on_retries_specified_times():
    calls = 0

    @retry_on(ValueError, attempts=3, delay=0)
    def flaky():
        nonlocal calls
        calls += 1
        if calls < 3:
            raise ValueError("nope")
        return "ok"

    assert flaky() == "ok"
    assert calls == 3


def test_compute_phash_real_child():
    digest = compute_phash(b"sample image bytes")
    assert digest is not None
    assert re.fullmatch(r"[0-9a-f]{16}", digest)
