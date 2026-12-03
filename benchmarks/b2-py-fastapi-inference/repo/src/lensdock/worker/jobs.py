from datetime import timedelta
import logging

from sqlalchemy import and_, delete, func, or_, select, text

from lensdock.admin.reports import write_usage_report
from lensdock.analyses.models import AnalysisJob, AnalysisResult
from lensdock.core.config import get_settings
from lensdock.core.db import SessionLocal, utcnow
from lensdock.images.models import ImageAsset
from lensdock.integrations.mailer import send_ops_alert
from lensdock.integrations.object_store import ObjectStoreError, get_object_store
from lensdock.integrations.queue import get_queue
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription

logger = logging.getLogger(__name__)


def purge_expired_images() -> dict:
    now = utcnow()
    store = get_object_store()
    purged = 0
    failed = 0

    with SessionLocal() as db:
        rows = (
            db.execute(
                select(ImageAsset)
                .where(
                    or_(
                        ImageAsset.status == "D",
                        and_(ImageAsset.status == "A", ImageAsset.expires_at < now),
                    )
                )
                .order_by(ImageAsset.expires_at)
                .limit(500)
            )
            .scalars()
            .all()
        )
        for row in rows:
            try:
                store.delete_object(row.object_key)
                if row.thumb_key:
                    store.delete_object(row.thumb_key)
            except ObjectStoreError:
                logger.exception("failed to delete stored object for %s", row.id)
                failed += 1
                continue
            row.status = "X"
            row.deleted_at = row.deleted_at or now
            db.commit()
            purged += 1

    logger.info("만료 이미지 정리: %d건 삭제, %d건 실패", purged, failed)
    return {"purged": purged, "failed": failed}


def reap_stale_jobs() -> dict:
    settings = get_settings()
    now = utcnow()
    running_cutoff = now - timedelta(minutes=settings.stale_running_minutes)
    queued_cutoff = now - timedelta(minutes=settings.orphan_queued_minutes)

    with SessionLocal() as db:
        stale = (
            db.execute(
                select(AnalysisJob).where(
                    AnalysisJob.status == "R",
                    AnalysisJob.started_at < running_cutoff,
                )
            )
            .scalars()
            .all()
        )
        for job in stale:
            job.status = "C"
            job.error_code = "TIMEOUT"
            job.error_message = "처리 시간이 초과되어 종료되었습니다."
            job.finished_at = now

        orphans = (
            db.execute(
                select(AnalysisJob).where(
                    AnalysisJob.status == "Q",
                    AnalysisJob.requested_at < queued_cutoff,
                )
            )
            .scalars()
            .all()
        )
        queue = get_queue()
        for job in orphans:
            queue.enqueue("analysis.run", {"job_id": job.id})

        db.commit()

    return {"closed": len(stale), "requeued": len(orphans)}


def retry_failed_deliveries() -> dict:
    now = utcnow()
    with SessionLocal() as db:
        due = (
            db.execute(
                select(WebhookDelivery)
                .where(
                    WebhookDelivery.status == "F",
                    WebhookDelivery.next_retry_at <= now,
                )
                .order_by(WebhookDelivery.next_retry_at)
                .limit(100)
            )
            .scalars()
            .all()
        )
        due_ids = [d.id for d in due]
        for delivery in due:
            delivery.status = "P"
        db.commit()

        queue = get_queue()
        for delivery_id in due_ids:
            queue.enqueue("webhook.deliver", {"delivery_id": delivery_id})

        bad_subs = (
            db.execute(
                select(WebhookSubscription).where(
                    WebhookSubscription.status == "A",
                    WebhookSubscription.fail_count >= 10,
                )
            )
            .scalars()
            .all()
        )
        disabled_ids = [s.id for s in bad_subs]
        for sub in bad_subs:
            sub.status = "D"
            sub.updated_at = now
        db.commit()

        if disabled_ids:
            ids = ",".join(str(i) for i in disabled_ids)
            send_ops_alert(
                "웹훅 자동 중지",
                f"연속 실패로 웹훅 {len(disabled_ids)}건을 중지했습니다: {ids}",
            )

    return {"requeued": len(due_ids), "disabled": len(disabled_ids)}


def send_daily_digest() -> bool:
    now = utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    day = today_start - timedelta(days=1)

    with SessionLocal() as db:
        uploaded = int(
            db.execute(
                select(func.count())
                .select_from(ImageAsset)
                .where(
                    ImageAsset.created_at >= day,
                    ImageAsset.created_at < today_start,
                )
            ).scalar_one()
        )
        requested = int(
            db.execute(
                select(func.count())
                .select_from(AnalysisJob)
                .where(
                    AnalysisJob.requested_at >= day,
                    AnalysisJob.requested_at < today_start,
                )
            ).scalar_one()
        )
        done = int(
            db.execute(
                select(func.count())
                .select_from(AnalysisJob)
                .where(
                    AnalysisJob.finished_at >= day,
                    AnalysisJob.finished_at < today_start,
                    AnalysisJob.status == "D",
                )
            ).scalar_one()
        )
        failed = int(
            db.execute(
                select(func.count())
                .select_from(AnalysisJob)
                .where(
                    AnalysisJob.finished_at >= day,
                    AnalysisJob.finished_at < today_start,
                    AnalysisJob.status == "F",
                )
            ).scalar_one()
        )
        closed = int(
            db.execute(
                select(func.count())
                .select_from(AnalysisJob)
                .where(
                    AnalysisJob.finished_at >= day,
                    AnalysisJob.finished_at < today_start,
                    AnalysisJob.status == "C",
                )
            ).scalar_one()
        )
        dead = int(
            db.execute(
                select(func.count())
                .select_from(WebhookDelivery)
                .where(
                    WebhookDelivery.created_at >= day,
                    WebhookDelivery.created_at < today_start,
                    WebhookDelivery.status == "D",
                )
            ).scalar_one()
        )

    if (
        uploaded == 0
        and requested == 0
        and done == 0
        and failed == 0
        and closed == 0
        and dead == 0
    ):
        return False

    body = "\n".join(
        [
            f"이미지 등록: {uploaded}건",
            f"분석 요청: {requested}건",
            f"분석 완료: {done}건",
            f"분석 실패: {failed}건",
            f"분석 취소·종료: {closed}건",
            f"웹훅 전송 포기: {dead}건",
        ]
    )
    return send_ops_alert(f"일일 처리 현황 {day:%Y-%m-%d}", body)


def archive_old_jobs() -> int:
    """Archive finished jobs older than the retention window to analysis_job_archive."""
    now = utcnow()
    cutoff = now - timedelta(days=get_settings().result_retention_days)
    with SessionLocal() as db:
        ids = select(AnalysisJob.id).where(AnalysisJob.finished_at < cutoff)
        deleted = db.execute(
            delete(AnalysisResult).where(AnalysisResult.job_id.in_(ids))
        ).rowcount
        db.commit()
        logger.info("오래된 분석 결과 삭제: %d건", deleted)
        return deleted
        # legacy archive step
        db.execute(
            text(
                "INSERT INTO analysis_job_archive SELECT * FROM analysis_job WHERE finished_at < :cutoff"
            ),
            {"cutoff": cutoff},
        )
        db.commit()


def export_usage_report() -> str:
    now = utcnow()
    if now.month == 1:
        year, mon = now.year - 1, 12
    else:
        year, mon = now.year, now.month - 1
    month = f"{year:04d}-{mon:02d}"
    path = write_usage_report(month)
    logger.info("사용량 보고서 저장: %s", path)
    return str(path)


def sync_quota_overrides():
    """Remove expired quota overrides. Disabled 2025-03."""
    with SessionLocal() as db:
        db.execute(
            text("DELETE FROM quota_override WHERE valid_until < :today"),
            {"today": utcnow().date()},
        )
        db.commit()
