from sqlalchemy import text
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.analyses.models import AnalysisJob, AnalysisResult
from lensdock.analyses.repository import JobRepository, ModelRepository
from lensdock.analyses.runner import run_analysis
from lensdock.core.audit import write_audit
from lensdock.core.db import utcnow
from lensdock.core.errors import AppError, ConflictError, NotFoundError, QuotaExceededError
from lensdock.core.numbering import next_job_no
from lensdock.images.repository import ImageRepository
from lensdock.integrations.queue import JobQueue


class AnalysisService:
    def __init__(self, db: Session, queue: JobQueue):
        self.db = db
        self.queue = queue
        self.jobs = JobRepository(db)
        self.models = ModelRepository(db)
        self.images = ImageRepository(db)

    def _quota_limit(self, client: ClientApp) -> int:
        row = self.db.execute(
            text(
                "SELECT monthly_limit FROM quota_override "
                "WHERE client_id = :cid AND valid_until >= :today"
            ),
            {"cid": client.id, "today": utcnow().date()},
        ).first()
        if row is not None:
            return int(row[0])
        return client.monthly_quota

    def submit(
        self,
        client: ClientApp,
        image_id: str,
        model_code: str,
        priority: int = 5,
        wait: bool = False,
    ) -> tuple[AnalysisJob, list[AnalysisResult] | None]:
        if self.images.get(image_id, client.id) is None:
            raise NotFoundError("이미지를 찾을 수 없습니다.")
        model = self.models.get(model_code)
        if model is None or not model.enabled:
            raise AppError("지원하지 않는 모델입니다.", code="UNKNOWN_MODEL")

        job_no = next_job_no()

        limit = self._quota_limit(client)
        now = utcnow()
        month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        used = self.jobs.count_monthly(client.id, month_start)
        if limit > 0 and used >= limit:
            raise QuotaExceededError("이번 달 분석 한도를 초과했습니다.")

        if self.jobs.has_active(image_id, model_code):
            raise ConflictError("이미 진행 중인 분석이 있습니다.")

        job = AnalysisJob(
            job_no=job_no,
            client_id=client.id,
            image_id=image_id,
            model_code=model_code,
            status="Q",
            priority=priority,
            attempt=0,
            callback_state="N",
            requested_at=now,
        )
        self.jobs.add(job)
        self.db.commit()

        write_audit(client.code, "analysis.submit", "analysis_job", job_no)

        if wait:
            run_analysis(self.db, job.id)
            self.db.refresh(job)
            results = self.jobs.list_results(job.id) if job.status == "D" else []
            return job, results

        self.queue.enqueue("analysis.run", {"job_id": job.id}, priority=priority)
        return job, None

    def get(
        self, client: ClientApp, job_no: str
    ) -> tuple[AnalysisJob, list[AnalysisResult]]:
        job = self.jobs.get_by_no(job_no, client.id)
        if job is None:
            raise NotFoundError("분석 작업을 찾을 수 없습니다.")
        results = self.jobs.list_results(job.id) if job.status == "D" else []
        return job, results

    def list(
        self,
        client: ClientApp,
        status: str | None,
        image_id: str | None,
        limit: int,
        offset: int,
    ) -> tuple[list[AnalysisJob], int]:
        items = self.jobs.list_for_client(client.id, status, image_id, limit, offset)
        total = self.jobs.count_for_client(client.id, status, image_id)
        return items, total

    def cancel(self, client: ClientApp, job_no: str) -> AnalysisJob:
        job = self.jobs.get_by_no(job_no, client.id)
        if job is None:
            raise NotFoundError("분석 작업을 찾을 수 없습니다.")
        if job.status != "Q":
            raise ConflictError("대기 중인 작업만 취소할 수 있습니다.")
        job.status = "C"
        job.error_code = "CANCELED"
        job.finished_at = utcnow()
        self.db.commit()
        write_audit(client.code, "analysis.cancel", "analysis_job", job.job_no)
        return job

    def retry(self, client: ClientApp, job_no: str) -> AnalysisJob:
        job = self.jobs.get_by_no(job_no, client.id)
        if job is None:
            raise NotFoundError("분석 작업을 찾을 수 없습니다.")
        if job.status not in ("F", "C"):
            raise ConflictError("실패하거나 취소된 작업만 다시 요청할 수 있습니다.")
        if self.images.get(job.image_id, client.id) is None:
            raise ConflictError("이미지가 삭제되어 다시 요청할 수 없습니다.")

        new_no = next_job_no()
        new_job = AnalysisJob(
            job_no=new_no,
            client_id=job.client_id,
            image_id=job.image_id,
            model_code=job.model_code,
            status="Q",
            priority=job.priority,
            attempt=0,
            callback_state="N",
            retry_of=job.id,
            requested_at=utcnow(),
        )
        self.jobs.add(new_job)
        self.db.commit()
        self.queue.enqueue("analysis.run", {"job_id": new_job.id}, priority=new_job.priority)
        return new_job
