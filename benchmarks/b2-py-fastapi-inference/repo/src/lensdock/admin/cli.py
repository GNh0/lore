from datetime import datetime
import re

from sqlalchemy import select
import typer

from lensdock.admin.models import ClientApp
from lensdock.admin.reports import write_usage_report
from lensdock.analyses.models import AnalysisJob, ModelCatalog
from lensdock.analyses.runner import run_analysis
from lensdock.core.audit import write_audit
from lensdock.core.db import SessionLocal, utcnow
from lensdock.core.security import hash_api_key, new_api_key
from lensdock.images.models import ImageAsset
from lensdock.integrations.queue import get_queue
from lensdock.integrations.vision_client import VisionError, get_vision_client
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription
from lensdock.webhooks.sender import deliver_delivery

app = typer.Typer(help="LensDock 관리 도구", no_args_is_help=True)


@app.command("create-client")
def create_client(
    code: str = typer.Argument(..., metavar="CODE"),
    name: str = typer.Argument(..., metavar="NAME"),
    plan: str = typer.Option("F", "--plan"),
    quota: int = typer.Option(1000, "--quota"),
) -> None:
    code = code.upper()
    if not re.fullmatch(r"[A-Z0-9]{3,12}", code):
        typer.echo("고객 코드는 영문 대문자와 숫자 3~12자여야 합니다.", err=True)
        raise typer.Exit(code=2)
    if plan not in ("F", "P"):
        typer.echo("요금제는 F 또는 P 여야 합니다.", err=True)
        raise typer.Exit(code=2)
    if quota < 0:
        typer.echo("한도는 0 이상이어야 합니다.", err=True)
        raise typer.Exit(code=2)

    with SessionLocal() as db:
        existing = db.execute(
            select(ClientApp).where(ClientApp.code == code)
        ).scalar_one_or_none()
        if existing is not None:
            typer.echo(f"이미 등록된 고객 코드입니다: {code}", err=True)
            raise typer.Exit(code=1)

        key = new_api_key()
        client = ClientApp(
            code=code,
            name=name,
            api_key_hash=hash_api_key(key),
            status="A",
            plan=plan,
            monthly_quota=quota,
            created_at=utcnow(),
        )
        db.add(client)
        db.commit()

    write_audit("cli", "client.create", "client_app", code)
    typer.echo(f"고객을 등록했습니다: {code}")
    typer.echo(f"API 키(다시 표시되지 않습니다): {key}")


@app.command("rotate-key")
def rotate_key(
    code: str = typer.Argument(..., metavar="CODE"),
) -> None:
    code = code.upper()
    with SessionLocal() as db:
        client = db.execute(
            select(ClientApp).where(ClientApp.code == code)
        ).scalar_one_or_none()
        if client is None:
            typer.echo(f"고객을 찾을 수 없습니다: {code}", err=True)
            raise typer.Exit(code=1)

        key = new_api_key()
        client.api_key_hash = hash_api_key(key)
        client.updated_at = utcnow()
        db.commit()

    write_audit("cli", "client.rotate_key", "client_app", code)
    typer.echo(f"새 API 키(다시 표시되지 않습니다): {key}")


@app.command("suspend-client")
def suspend_client(
    code: str = typer.Argument(..., metavar="CODE"),
    resume: bool = typer.Option(False, "--resume"),
) -> None:
    code = code.upper()
    with SessionLocal() as db:
        client = db.execute(
            select(ClientApp).where(ClientApp.code == code)
        ).scalar_one_or_none()
        if client is None:
            typer.echo(f"고객을 찾을 수 없습니다: {code}", err=True)
            raise typer.Exit(code=1)
        if client.status == "D":
            typer.echo(f"삭제된 고객입니다: {code}", err=True)
            raise typer.Exit(code=1)

        target = "A" if resume else "S"
        if client.status == target:
            typer.echo("이미 사용 중인 고객입니다." if resume else "이미 중지된 고객입니다.")
            raise typer.Exit(code=0)

        client.status = target
        client.updated_at = utcnow()
        db.commit()

    write_audit(
        "cli",
        "client.resume" if resume else "client.suspend",
        "client_app",
        code,
    )
    typer.echo(
        f"고객 사용을 재개했습니다: {code}" if resume else f"고객을 중지했습니다: {code}"
    )


@app.command("purge-client")
def purge_client(
    code: str = typer.Argument(..., metavar="CODE"),
    yes: bool = typer.Option(False, "--yes", "-y"),
) -> None:
    code = code.upper()
    with SessionLocal() as db:
        client = db.execute(
            select(ClientApp).where(ClientApp.code == code)
        ).scalar_one_or_none()
        if client is None:
            typer.echo(f"고객을 찾을 수 없습니다: {code}", err=True)
            raise typer.Exit(code=1)
        if client.status == "A":
            typer.echo(
                "사용 중인 고객은 삭제할 수 없습니다. 먼저 suspend-client 를 실행하세요.",
                err=True,
            )
            raise typer.Exit(code=2)
        if client.status == "D":
            typer.echo(f"이미 삭제된 고객입니다: {code}")
            raise typer.Exit(code=0)

        images = (
            db.execute(
                select(ImageAsset).where(
                    ImageAsset.client_id == client.id, ImageAsset.status == "A"
                )
            )
            .scalars()
            .all()
        )
        jobs = (
            db.execute(
                select(AnalysisJob).where(
                    AnalysisJob.client_id == client.id,
                    AnalysisJob.status.in_(("Q", "R")),
                )
            )
            .scalars()
            .all()
        )
        n = len(images)
        m = len(jobs)

        if not yes:
            confirmed = typer.confirm(
                f"고객 {code}의 이미지 {n}건과 분석 {m}건을 삭제 처리합니다. 계속할까요?"
            )
            if not confirmed:
                typer.echo("취소했습니다.")
                raise typer.Exit(code=0)

        now = utcnow()
        for img in images:
            img.status = "X"
            img.deleted_at = now
        for job in jobs:
            job.status = "C"
            job.error_code = "CLIENT_PURGED"
            job.finished_at = now

        subs = (
            db.execute(
                select(WebhookSubscription).where(
                    WebhookSubscription.client_id == client.id
                )
            )
            .scalars()
            .all()
        )
        k = len(subs)
        for sub in subs:
            db.delete(sub)

        client.status = "D"
        client.api_key_hash = f"purged:{client.id}"
        client.updated_at = now
        db.commit()

    write_audit(
        "cli",
        "client.purge",
        "client_app",
        code,
        detail=f"images={n} jobs={m} webhooks={k}",
    )
    typer.echo(f"삭제 처리했습니다: 이미지 {n}건, 분석 {m}건, 웹훅 {k}건")


@app.command("requeue-jobs")
def requeue_jobs(
    status: str = typer.Option("F", "--status"),
    since: str | None = typer.Option(None, "--since"),
    limit: int = typer.Option(100, "--limit"),
    dry_run: bool = typer.Option(False, "--dry-run"),
) -> None:
    if status not in ("F", "Q"):
        typer.echo("상태는 F 또는 Q만 지정할 수 있습니다.", err=True)
        raise typer.Exit(code=2)

    since_dt: datetime | None = None
    if since is not None:
        try:
            since_dt = datetime.strptime(since, "%Y-%m-%d")
        except ValueError:
            typer.echo("날짜 형식은 YYYY-MM-DD 이어야 합니다.", err=True)
            raise typer.Exit(code=2)

    with SessionLocal() as db:
        stmt = select(AnalysisJob).where(AnalysisJob.status == status)
        if since_dt is not None:
            stmt = stmt.where(AnalysisJob.requested_at >= since_dt)
        stmt = stmt.order_by(AnalysisJob.id).limit(limit)
        jobs = list(db.execute(stmt).scalars().all())
        n = len(jobs)

        if dry_run:
            typer.echo(f"대상 {n}건 (dry-run)")
            raise typer.Exit(code=0)

        if status == "F":
            for job in jobs:
                job.status = "Q"
                job.error_code = None
                job.error_message = None
                job.started_at = None
                job.finished_at = None
        db.commit()
        job_ids = [job.id for job in jobs]

    queue = get_queue()
    for job_id in job_ids:
        queue.enqueue("analysis.run", {"job_id": job_id})

    typer.echo(f"다시 대기열에 넣었습니다: {n}건")


@app.command("run-job")
def run_job(
    job_no: str = typer.Argument(..., metavar="JOB_NO"),
) -> None:
    with SessionLocal() as db:
        job = db.execute(
            select(AnalysisJob).where(AnalysisJob.job_no == job_no)
        ).scalar_one_or_none()
        if job is None:
            typer.echo(f"분석 작업을 찾을 수 없습니다: {job_no}", err=True)
            raise typer.Exit(code=1)
        result_status = run_analysis(db, job.id)

    typer.echo(f"결과 상태: {result_status}")
    if result_status != "D":
        raise typer.Exit(code=3)


@app.command("redeliver-dead")
def redeliver_dead(
    sub_id: int = typer.Argument(..., metavar="SUB_ID"),
    limit: int = typer.Option(20, "--limit"),
) -> None:
    with SessionLocal() as db:
        sub = db.get(WebhookSubscription, sub_id)
        if sub is None:
            typer.echo(f"웹훅을 찾을 수 없습니다: {sub_id}", err=True)
            raise typer.Exit(code=1)

        deliveries = (
            db.execute(
                select(WebhookDelivery)
                .where(
                    WebhookDelivery.subscription_id == sub_id,
                    WebhookDelivery.status == "D",
                )
                .order_by(WebhookDelivery.id)
                .limit(limit)
            )
            .scalars()
            .all()
        )
        if not deliveries:
            typer.echo("재전송할 전송 기록이 없습니다.")
            raise typer.Exit(code=0)

        for delivery in deliveries:
            delivery.status = "P"
            delivery.attempt = 0
        db.commit()

        success = 0
        failed = 0
        for delivery in deliveries:
            res = deliver_delivery(db, delivery.id)
            if res == "S":
                success += 1
            else:
                failed += 1

    typer.echo(f"재전송 결과: 성공 {success}건, 실패 {failed}건")


@app.command("export-usage")
def export_usage(
    month: str = typer.Option(..., "--month"),
    out: str | None = typer.Option(None, "--out"),
) -> None:
    try:
        path = write_usage_report(month, out)
    except (ValueError, RuntimeError) as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(code=2)
    typer.echo(f"보고서를 저장했습니다: {path}")


@app.command("sync-models")
def sync_models(
    disable_missing: bool = typer.Option(False, "--disable-missing"),
) -> None:
    try:
        remote = get_vision_client().list_models()
    except VisionError as exc:
        typer.echo(f"모델 목록을 가져오지 못했습니다: {exc}", err=True)
        raise typer.Exit(code=1)

    added = 0
    updated = 0
    disabled = 0
    remote_ids = {item["id"] for item in remote}
    now = utcnow()

    with SessionLocal() as db:
        for item in remote:
            row = db.get(ModelCatalog, item["id"])
            if row is None:
                db.add(
                    ModelCatalog(
                        code=item["id"],
                        name=item["display_name"],
                        provider_model=item["id"],
                        postprocessor=item["kind"],
                        max_pixels=item["max_pixels"],
                        enabled=True,
                        created_at=now,
                    )
                )
                added += 1
            else:
                row.name = item["display_name"]
                row.postprocessor = item["kind"]
                row.max_pixels = item["max_pixels"]
                updated += 1

        if disable_missing:
            enabled_rows = (
                db.execute(
                    select(ModelCatalog).where(ModelCatalog.enabled.is_(True))
                )
                .scalars()
                .all()
            )
            for row in enabled_rows:
                if row.code not in remote_ids:
                    row.enabled = False
                    disabled += 1

        db.commit()

    write_audit(
        "cli",
        "model.sync",
        "model_catalog",
        "*",
        detail=f"added={added} updated={updated} disabled={disabled}",
    )
    typer.echo(f"모델 동기화: 추가 {added}건, 갱신 {updated}건, 중지 {disabled}건")
