from datetime import datetime

from sqlalchemy import func, select

from lensdock.analyses.models import AnalysisJob, AnalysisResult, ModelCatalog
from lensdock.core.base_repository import BaseRepository


class JobRepository(BaseRepository[AnalysisJob]):
    model = AnalysisJob

    def get_by_no(self, job_no: str, client_id: int | None = None) -> AnalysisJob | None:
        stmt = select(AnalysisJob).where(AnalysisJob.job_no == job_no)
        if client_id is not None:
            stmt = stmt.where(AnalysisJob.client_id == client_id)
        return self.db.execute(stmt).scalar_one_or_none()

    def has_active(self, image_id: str, model_code: str) -> bool:
        stmt = (
            select(AnalysisJob.id)
            .where(
                AnalysisJob.image_id == image_id,
                AnalysisJob.model_code == model_code,
                AnalysisJob.status.in_(("Q", "R")),
            )
            .limit(1)
        )
        return self.db.execute(stmt).first() is not None

    def count_monthly(self, client_id: int, month_start: datetime) -> int:
        stmt = (
            select(func.count())
            .select_from(AnalysisJob)
            .where(
                AnalysisJob.client_id == client_id,
                AnalysisJob.requested_at >= month_start,
                AnalysisJob.status != "C",
            )
        )
        return int(self.db.execute(stmt).scalar_one())

    def list_for_client(
        self,
        client_id: int,
        status: str | None,
        image_id: str | None,
        limit: int,
        offset: int,
    ) -> list[AnalysisJob]:
        stmt = select(AnalysisJob).where(AnalysisJob.client_id == client_id)
        if status is not None:
            stmt = stmt.where(AnalysisJob.status == status)
        if image_id is not None:
            stmt = stmt.where(AnalysisJob.image_id == image_id)
        stmt = (
            stmt.order_by(AnalysisJob.requested_at.desc(), AnalysisJob.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(self.db.execute(stmt).scalars().all())

    def count_for_client(
        self, client_id: int, status: str | None, image_id: str | None
    ) -> int:
        stmt = (
            select(func.count())
            .select_from(AnalysisJob)
            .where(AnalysisJob.client_id == client_id)
        )
        if status is not None:
            stmt = stmt.where(AnalysisJob.status == status)
        if image_id is not None:
            stmt = stmt.where(AnalysisJob.image_id == image_id)
        return int(self.db.execute(stmt).scalar_one())

    def list_results(self, job_id: int) -> list[AnalysisResult]:
        stmt = (
            select(AnalysisResult)
            .where(AnalysisResult.job_id == job_id)
            .order_by(AnalysisResult.rank)
        )
        return list(self.db.execute(stmt).scalars().all())


class ModelRepository(BaseRepository[ModelCatalog]):
    model = ModelCatalog

    def list_enabled(self) -> list[ModelCatalog]:
        stmt = (
            select(ModelCatalog)
            .where(ModelCatalog.enabled.is_(True))
            .order_by(ModelCatalog.code)
        )
        return list(self.db.execute(stmt).scalars().all())
