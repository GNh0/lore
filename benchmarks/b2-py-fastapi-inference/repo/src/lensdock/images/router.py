from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.core.db import get_db
from lensdock.core.security import require_client
from lensdock.images.schemas import DownloadOut, ImageList, ImageOut
from lensdock.images.service import ImageService
from lensdock.integrations.object_store import ObjectStore, get_object_store
from lensdock.integrations.queue import JobQueue, get_queue

router = APIRouter(prefix="/v1/images", tags=["images"])


def get_image_service(
    db: Session = Depends(get_db),
    store: ObjectStore = Depends(get_object_store),
    queue: JobQueue = Depends(get_queue),
) -> ImageService:
    return ImageService(db, store, queue)


@router.post("", status_code=201)
def upload_image(
    file: UploadFile = File(...),
    retention_days: int | None = Form(default=None),
    label: str | None = Form(default=None, max_length=100),
    client: ClientApp = Depends(require_client),
    service: ImageService = Depends(get_image_service),
) -> JSONResponse:
    asset, duplicate = service.upload(client, file, retention_days, label)
    body = ImageOut.from_asset(asset).model_dump(mode="json")
    body["duplicate"] = duplicate
    return JSONResponse(status_code=200 if duplicate else 201, content=body)


@router.get("", response_model=ImageList)
def list_images(
    status: str = Query(default="A", pattern="^[ADX]$"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    client: ClientApp = Depends(require_client),
    service: ImageService = Depends(get_image_service),
) -> ImageList:
    items, total = service.list(client, status, limit, offset)
    return ImageList(items=[ImageOut.from_asset(item) for item in items], total=total)


@router.get("/{image_id}")
def get_image(
    image_id: str,
    client: ClientApp = Depends(require_client),
    service: ImageService = Depends(get_image_service),
) -> dict:
    asset, analysis_count = service.get(client, image_id)
    body = ImageOut.from_asset(asset).model_dump(mode="json")
    body["analysis_count"] = analysis_count
    return body


@router.get("/{image_id}/download", response_model=DownloadOut)
def get_image_download(
    image_id: str,
    variant: str = Query(default="original", pattern="^(original|thumb)$"),
    expires_in: int = Query(default=300, ge=60, le=3600),
    client: ClientApp = Depends(require_client),
    service: ImageService = Depends(get_image_service),
) -> DownloadOut:
    url, ttl = service.download_link(client, image_id, variant, expires_in)
    return DownloadOut(url=url, expires_in=ttl)


@router.delete("/{image_id}", status_code=204)
def delete_image(
    image_id: str,
    client: ClientApp = Depends(require_client),
    service: ImageService = Depends(get_image_service),
) -> Response:
    service.delete(client, image_id)
    return Response(status_code=204)
