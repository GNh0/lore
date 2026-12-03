from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from lensdock.worker import jobs


def build_scheduler() -> BackgroundScheduler:
    scheduler = BackgroundScheduler(timezone="Asia/Seoul")
    scheduler.add_job(
        jobs.purge_expired_images, CronTrigger(hour=3, minute=10), id="purge_expired_images"
    )
    scheduler.add_job(
        jobs.reap_stale_jobs, IntervalTrigger(minutes=5), id="reap_stale_jobs"
    )
    scheduler.add_job(
        jobs.retry_failed_deliveries,
        IntervalTrigger(minutes=1),
        id="retry_failed_deliveries",
    )
    scheduler.add_job(
        jobs.send_daily_digest, CronTrigger(hour=8, minute=30), id="send_daily_digest"
    )
    scheduler.add_job(
        jobs.archive_old_jobs,
        CronTrigger(day_of_week="sun", hour=4, minute=0),
        id="archive_old_jobs",
    )
    scheduler.add_job(
        jobs.export_usage_report,
        CronTrigger(day=1, hour=1, minute=0),
        id="export_usage_report",
    )
    # scheduler.add_job(jobs.sync_quota_overrides, IntervalTrigger(hours=1), id="sync_quota_overrides")  # off since 2025-03
    return scheduler
