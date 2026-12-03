from datetime import datetime
import json

from pydantic import BaseModel, Field

from lensdock.analyses.models import AnalysisJob, AnalysisResult, ModelCatalog

STATUS_NAMES = {
    "Q": "대기",
    "R": "처리 중",
    "D": "완료",
    "F": "실패",
    "C": "취소",
}


class AnalysisCreate(BaseModel):
    image_id: str = Field(..., min_length=1)
    model_code: str = Field(..., min_length=1)
    priority: int = Field(default=5, ge=1, le=9)
    wait: bool = False


class AnalysisOut(BaseModel):
    job_no: str
    image_id: str
    model_code: str
    status: str
    status_name: str
    priority: int
    attempt: int
    error_code: str | None
    error_message: str | None
    requested_at: datetime
    started_at: datetime | None
    finished_at: datetime | None

    @classmethod
    def from_job(cls, job: AnalysisJob) -> "AnalysisOut":
        return cls(
            job_no=job.job_no,
            image_id=job.image_id,
            model_code=job.model_code,
            status=job.status,
            status_name=STATUS_NAMES.get(job.status, job.status),
            priority=job.priority,
            attempt=job.attempt,
            error_code=job.error_code,
            error_message=job.error_message,
            requested_at=job.requested_at,
            started_at=job.started_at,
            finished_at=job.finished_at,
        )


class AnalysisDetail(AnalysisOut):
    results: list[dict]

    @classmethod
    def from_job_detail(
        cls, job: AnalysisJob, results: list[AnalysisResult]
    ) -> "AnalysisDetail":
        base = AnalysisOut.from_job(job).model_dump()
        base["results"] = [
            {
                "rank": r.rank,
                "label": r.label,
                "score": r.score,
                "bbox": json.loads(r.bbox) if r.bbox else None,
            }
            for r in results
        ]
        return cls(**base)


class AnalysisList(BaseModel):
    items: list[AnalysisOut]
    total: int


class ModelOut(BaseModel):
    code: str
    name: str
    max_pixels: int

    @classmethod
    def from_model(cls, model: ModelCatalog) -> "ModelOut":
        return cls(code=model.code, name=model.name, max_pixels=model.max_pixels)
