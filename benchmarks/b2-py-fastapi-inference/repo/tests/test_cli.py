from datetime import datetime, timedelta
from pathlib import Path

import httpx
from sqlalchemy import select, text
from typer.testing import CliRunner

from lensdock.admin.cli import app as cli_app
from lensdock.admin.models import ClientApp
from lensdock.admin.reports import write_usage_report
from lensdock.analyses.models import AnalysisJob, ModelCatalog
from lensdock.core.config import get_settings
from lensdock.core.db import meter_engine, utcnow
from lensdock.images.models import ImageAsset
from lensdock.integrations.object_store import get_object_store
from lensdock.integrations.queue import get_queue
from lensdock.webhooks import sender
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription
from tests.fakes import make_jpeg_bytes

runner = CliRunner()


def test_cli_create_rotate_suspend_purge_client(db):
    # create-client validation errors
    r_bad_code = runner.invoke(cli_app, ["create-client", "a!", "Bad"])
    assert r_bad_code.exit_code == 2
    assert "고객 코드는 영문 대문자와 숫자 3~12자여야 합니다." in r_bad_code.output

    r_bad_plan = runner.invoke(cli_app, ["create-client", "ACME01", "Acme", "--plan", "X"])
    assert r_bad_plan.exit_code == 2
    assert "요금제는 F 또는 P 여야 합니다." in r_bad_plan.output

    r_bad_quota = runner.invoke(cli_app, ["create-client", "ACME01", "Acme", "--quota", "-1"])
    assert r_bad_quota.exit_code == 2
    assert "한도는 0 이상이어야 합니다." in r_bad_quota.output

    # create-client success
    r_ok = runner.invoke(cli_app, ["create-client", "acme01", "Acme", "--plan", "P", "--quota", "50"])
    assert r_ok.exit_code == 0
    assert "고객을 등록했습니다: ACME01" in r_ok.output
    assert "API 키(다시 표시되지 않습니다): ld_" in r_ok.output

    # duplicate
    r_dup = runner.invoke(cli_app, ["create-client", "ACME01", "Acme"])
    assert r_dup.exit_code == 1
    assert "이미 등록된 고객 코드입니다: ACME01" in r_dup.output

    # rotate-key
    r_rot_404 = runner.invoke(cli_app, ["rotate-key", "NOPE01"])
    assert r_rot_404.exit_code == 1
    assert "고객을 찾을 수 없습니다: NOPE01" in r_rot_404.output

    r_rot = runner.invoke(cli_app, ["rotate-key", "ACME01"])
    assert r_rot.exit_code == 0
    assert "새 API 키(다시 표시되지 않습니다): ld_" in r_rot.output

    # suspend-client & resume
    r_susp_404 = runner.invoke(cli_app, ["suspend-client", "NOPE01"])
    assert r_susp_404.exit_code == 1

    r_resume_already = runner.invoke(cli_app, ["suspend-client", "ACME01", "--resume"])
    assert r_resume_already.exit_code == 0
    assert "이미 사용 중인 고객입니다." in r_resume_already.output

    # purge active fails with exit 2
    r_purge_active = runner.invoke(cli_app, ["purge-client", "ACME01", "--yes"])
    assert r_purge_active.exit_code == 2
    assert "사용 중인 고객은 삭제할 수 없습니다. 먼저 suspend-client 를 실행하세요." in r_purge_active.output

    r_susp = runner.invoke(cli_app, ["suspend-client", "ACME01"])
    assert r_susp.exit_code == 0
    assert "고객을 중지했습니다: ACME01" in r_susp.output

    r_susp_again = runner.invoke(cli_app, ["suspend-client", "ACME01"])
    assert r_susp_again.exit_code == 0
    assert "이미 중지된 고객입니다." in r_susp_again.output

    # seed data to verify purge-client confirm no, then confirm yes
    client_row = db.execute(select(ClientApp).where(ClientApp.code == "ACME01")).scalar_one()
    now = utcnow()
    store = get_object_store()
    store.put_object("ACME01/obj.jpg", b"keepme", "image/jpeg")
    img = ImageAsset(
        id="imgp1",
        client_id=client_row.id,
        object_key="ACME01/obj.jpg",
        content_type="image/jpeg",
        size_bytes=6,
        sha256="9" * 64,
        status="A",
        expires_at=now + timedelta(days=5),
        created_at=now,
    )
    db.add(img)
    job = AnalysisJob(
        job_no="AN-20261203-500001",
        client_id=client_row.id,
        image_id=img.id,
        model_code="m1",
        status="Q",
        priority=5,
        attempt=0,
        callback_state="N",
        requested_at=now,
    )
    db.add(job)
    sub = WebhookSubscription(
        client_id=client_row.id,
        target_url="https://partner.example/h",
        secret="s" * 20,
        events="analysis.completed",
        status="A",
        fail_count=0,
        created_at=now,
    )
    db.add(sub)
    db.commit()
    db.add(
        WebhookDelivery(
            subscription_id=sub.id,
            job_id=job.id,
            event="analysis.completed",
            payload="{}",
            status="P",
            attempt=0,
            created_at=now,
        )
    )
    db.commit()

    # answer n -> exit 0, 취소했습니다.
    r_no = runner.invoke(cli_app, ["purge-client", "ACME01"], input="n\n")
    assert r_no.exit_code == 0
    assert "취소했습니다." in r_no.output

    # answer y -> purged
    r_yes = runner.invoke(cli_app, ["purge-client", "ACME01"], input="y\n")
    assert r_yes.exit_code == 0
    assert "삭제 처리했습니다: 이미지 1건, 분석 1건, 웹훅 1건" in r_yes.output

    db.expire_all()
    assert db.get(ClientApp, client_row.id).status == "D"
    assert db.get(ImageAsset, "imgp1").status == "X"
    assert store.get_object("ACME01/obj.jpg") == b"keepme"
    assert db.get(AnalysisJob, job.id).status == "C"
    assert db.get(AnalysisJob, job.id).error_code == "CLIENT_PURGED"
    assert db.execute(select(WebhookDelivery)).scalars().all() == []

    # already deleted -> exit 0
    r_purge_again = runner.invoke(cli_app, ["purge-client", "ACME01", "-y"])
    assert r_purge_again.exit_code == 0
    assert "이미 삭제된 고객입니다: ACME01" in r_purge_again.output

    # suspend deleted -> exit 1
    r_susp_del = runner.invoke(cli_app, ["suspend-client", "ACME01"])
    assert r_susp_del.exit_code == 1
    assert "삭제된 고객입니다: ACME01" in r_susp_del.output

    # purge missing -> exit 1
    r_purge_404 = runner.invoke(cli_app, ["purge-client", "NOPE01", "-y"])
    assert r_purge_404.exit_code == 1


def test_cli_requeue_run_redeliver_export_sync(
    db, seed_client, seed_model, clean_state, monkeypatch, tmp_path
):
    app_client, _ = seed_client(code="ACME01", name="Acme")
    seed_model(code="cls-general-v1")
    seed_model(code="old-model", enabled=True)
    now = utcnow()
    store = get_object_store()
    store.put_object("ACME01/img.jpg", make_jpeg_bytes(), "image/jpeg")

    img = ImageAsset(
        id="imgc1",
        client_id=app_client.id,
        object_key="ACME01/img.jpg",
        content_type="image/jpeg",
        size_bytes=20,
        width=64,
        height=48,
        sha256="8" * 64,
        status="A",
        expires_at=now + timedelta(days=5),
        created_at=now,
    )
    db.add(img)
    job_f = AnalysisJob(
        job_no="AN-20261203-600001",
        client_id=app_client.id,
        image_id=img.id,
        model_code="cls-general-v1",
        status="F",
        priority=5,
        attempt=2,
        error_code="MODEL_ERROR",
        error_message="err",
        callback_state="N",
        requested_at=now,
    )
    db.add(job_f)
    db.commit()

    # requeue-jobs validation
    assert runner.invoke(cli_app, ["requeue-jobs", "--status", "D"]).exit_code == 2
    assert runner.invoke(cli_app, ["requeue-jobs", "--since", "bad-date"]).exit_code == 2

    r_dry = runner.invoke(cli_app, ["requeue-jobs", "--status", "F", "--dry-run"])
    assert r_dry.exit_code == 0
    assert "대상 1건 (dry-run)" in r_dry.output

    r_req = runner.invoke(
        cli_app,
        ["requeue-jobs", "--status", "F", "--since", now.strftime("%Y-%m-%d")],
    )
    assert r_req.exit_code == 0
    assert "다시 대기열에 넣었습니다: 1건" in r_req.output
    db.expire_all()
    job_f_db = db.get(AnalysisJob, job_f.id)
    assert job_f_db.status == "Q"
    assert job_f_db.attempt == 2
    assert get_queue().pop(timeout=1)["job_id"] == job_f.id

    # run-job
    r_run_404 = runner.invoke(cli_app, ["run-job", "AN-NONE"])
    assert r_run_404.exit_code == 1
    assert "분석 작업을 찾을 수 없습니다: AN-NONE" in r_run_404.output

    r_run_ok = runner.invoke(cli_app, ["run-job", job_f.job_no])
    assert r_run_ok.exit_code == 0
    assert "결과 상태: D" in r_run_ok.output

    # non-Q job returns unchanged status with exit 3
    job_c = AnalysisJob(
        job_no="AN-20261203-600002",
        client_id=app_client.id,
        image_id=img.id,
        model_code="cls-general-v1",
        status="C",
        priority=5,
        attempt=0,
        callback_state="N",
        requested_at=now,
    )
    db.add(job_c)
    db.commit()
    r_run_c = runner.invoke(cli_app, ["run-job", job_c.job_no])
    assert r_run_c.exit_code == 3
    assert "결과 상태: C" in r_run_c.output

    # redeliver-dead
    r_rd_404 = runner.invoke(cli_app, ["redeliver-dead", "9999"])
    assert r_rd_404.exit_code == 1
    assert "웹훅을 찾을 수 없습니다: 9999" in r_rd_404.output

    sub = WebhookSubscription(
        client_id=app_client.id,
        target_url="https://partner.example/h",
        secret="s" * 20,
        events="analysis.completed",
        status="A",
        fail_count=0,
        created_at=now,
    )
    db.add(sub)
    db.commit()

    r_rd_none = runner.invoke(cli_app, ["redeliver-dead", str(sub.id)])
    assert r_rd_none.exit_code == 0
    assert "재전송할 전송 기록이 없습니다." in r_rd_none.output

    d_dead = WebhookDelivery(
        subscription_id=sub.id,
        job_id=job_f.id,
        event="analysis.completed",
        payload='{"event":"analysis.completed"}',
        status="D",
        attempt=5,
        created_at=now,
    )
    db.add(d_dead)
    db.commit()

    monkeypatch.setattr(sender, "post_signed", lambda *a, **kw: 200)
    r_rd_ok = runner.invoke(cli_app, ["redeliver-dead", str(sub.id)])
    assert r_rd_ok.exit_code == 0
    assert "재전송 결과: 성공 1건, 실패 0건" in r_rd_ok.output

    # export-usage & write_usage_report replace
    r_exp_bad = runner.invoke(cli_app, ["export-usage", "--month", "2026-13"])
    assert r_exp_bad.exit_code == 2
    assert "월 형식은 YYYY-MM 이어야 합니다." in r_exp_bad.output

    with meter_engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO usage_ledger (client_code, job_no, model_code, units, occurred_at) "
                "VALUES ('ACME01', 'AN-9', 'cls-general-v1', 4, :dt)"
            ),
            {"dt": datetime(2026, 11, 10, 12, 0)},
        )

    out_dir = tmp_path / "reports"
    out_dir.mkdir()
    r_exp = runner.invoke(
        cli_app, ["export-usage", "--month", "2026-11", "--out", str(out_dir)]
    )
    assert r_exp.exit_code == 0
    csv_path = out_dir / "usage-202611.csv"
    assert csv_path.exists()
    assert "ACME01,Acme,cls-general-v1,1,4" in csv_path.read_text(encoding="utf-8-sig")

    # overwrite existing file
    csv_path.write_text("stale", encoding="utf-8")
    p2 = write_usage_report("2026-11", out_dir)
    assert p2 == csv_path
    assert "client_code,client_name,model_code,jobs,units" in p2.read_text(encoding="utf-8-sig")

    monkeypatch.setenv("REPORT_SHARE_DIR", "")
    get_settings.cache_clear()
    r_exp_nodir = runner.invoke(cli_app, ["export-usage", "--month", "2026-11"])
    assert r_exp_nodir.exit_code == 2
    assert "REPORT_SHARE_DIR 설정이 없습니다." in r_exp_nodir.output

    # sync-models
    r_sync = runner.invoke(cli_app, ["sync-models", "--disable-missing"])
    assert r_sync.exit_code == 0
    assert "모델 동기화: 추가 1건, 갱신 1건, 중지 1건" in r_sync.output
    db.expire_all()
    assert db.get(ModelCatalog, "old-model").enabled is False
    assert db.get(ModelCatalog, "det-retail-v1").postprocessor == "boxes"

    clean_state["vision"].models_response = httpx.Response(500)
    r_sync_err = runner.invoke(cli_app, ["sync-models"])
    assert r_sync_err.exit_code == 1
    assert "모델 목록을 가져오지 못했습니다:" in r_sync_err.output
