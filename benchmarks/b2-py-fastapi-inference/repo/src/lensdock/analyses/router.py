from fastapi import APIRouter, Depends, Form, Query
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.analyses.models import ModelCatalog
from lensdock.analyses.schemas import (
    AnalysisCreate,
    AnalysisDetail,
    AnalysisList,
    AnalysisOut,
    ModelOut,
)
from lensdock.analyses.service import AnalysisService
from lensdock.core.db import get_db
from lensdock.core.security import require_client
from lensdock.integrations.queue import JobQueue, get_queue

router = APIRouter(tags=["analyses"])
models_router = APIRouter(tags=["models"])
legacy_router = APIRouter(prefix="/v0")


def get_analysis_service(
    db: Session = Depends(get_db),
    queue: JobQueue = Depends(get_queue),
) -> AnalysisService:
    return AnalysisService(db, queue)


@router.post("", status_code=202)
def submit_analysis(
    body: AnalysisCreate,
    client: ClientApp = Depends(require_client),
    service: AnalysisService = Depends(get_analysis_service),
) -> JSONResponse:
    job, results = service.submit(
        client,
        body.image_id,
        body.model_code,
        priority=body.priority,
        wait=body.wait,
    )
    if body.wait:
        detail = AnalysisDetail.from_job_detail(job, results or [])
        return JSONResponse(status_code=200, content=detail.model_dump(mode="json"))
    out = AnalysisOut.from_job(job)
    return JSONResponse(status_code=202, content=out.model_dump(mode="json"))


@router.get("", response_model=AnalysisList)
def list_analyses(
    status: str | None = Query(default=None, pattern="^[QRDFC]$"),
    image_id: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    client: ClientApp = Depends(require_client),
    service: AnalysisService = Depends(get_analysis_service),
) -> AnalysisList:
    items, total = service.list(client, status, image_id, limit, offset)
    return AnalysisList(
        items=[AnalysisOut.from_job(item) for item in items],
        total=total,
    )


@router.get("/{job_no}", response_model=AnalysisDetail)
def get_analysis(
    job_no: str,
    client: ClientApp = Depends(require_client),
    service: AnalysisService = Depends(get_analysis_service),
) -> AnalysisDetail:
    job, results = service.get(client, job_no)
    return AnalysisDetail.from_job_detail(job, results)


@router.post("/{job_no}/cancel", response_model=AnalysisOut)
def cancel_analysis(
    job_no: str,
    client: ClientApp = Depends(require_client),
    service: AnalysisService = Depends(get_analysis_service),
) -> AnalysisOut:
    """Cancel a queued or running job."""
    job = service.cancel(client, job_no)
    return AnalysisOut.from_job(job)


@router.post("/{job_no}/retry", status_code=202, response_model=AnalysisOut)
def retry_analysis(
    job_no: str,
    client: ClientApp = Depends(require_client),
    service: AnalysisService = Depends(get_analysis_service),
) -> AnalysisOut:
    job = service.retry(client, job_no)
    return AnalysisOut.from_job(job)


@models_router.get("", response_model=list[ModelOut])
def list_models(db: Session = Depends(get_db)) -> list[ModelOut]:
    rows = (
        db.execute(
            select(ModelCatalog)
            .where(ModelCatalog.enabled.is_(True))
            .order_by(ModelCatalog.code)
        )
        .scalars()
        .all()
    )
    return [ModelOut.from_model(row) for row in rows]


@legacy_router.post("/analyze")
def submit_analysis_v0(
    image_id: str = Form(...),
    model: str = Form(...),
    client: ClientApp = Depends(require_client),
    service: AnalysisService = Depends(get_analysis_service),
) -> dict:
    job, _ = service.submit(client, image_id, model)
    return {"ok": True, "job": job.job_no}
