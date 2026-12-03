from datetime import timedelta
import hashlib
import logging
from uuid import uuid4

from fastapi import UploadFile
import redis
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.analyses.models import AnalysisJob
from lensdock.core.audit import write_audit
from lensdock.core.base_repository import BaseRepository
from lensdock.core.config import get_settings
from lensdock.core.db import utcnow
from lensdock.core.errors import (
    AppError,
    ConflictError,
    GoneError,
    NotFoundError,
    PayloadTooLargeError,
    UnsupportedMediaError,
    UpstreamError,
)
from lensdock.images.models import ImageAsset
from lensdock.images.repository import ImageRepository
from lensdock.integrations.hasher import compute_phash
from lensdock.integrations.imgprobe import ProbeError, probe_image
from lensdock.integrations.object_store import ObjectStore, ObjectStoreError
from lensdock.integrations.queue import JobQueue

logger = logging.getLogger(__name__)

ALLOWED_CONTENT_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


class ImageService:
    def __init__(self, db: Session, store: ObjectStore, queue: JobQueue):
        self.db = db
        self.store = store
        self.queue = queue
        self.repo = ImageRepository(db)

    def upload(
        self,
        client: ClientApp,
        file: UploadFile,
        retention_days: int | None,
        label: str | None,
    ) -> tuple[ImageAsset, bool]:
        settings = get_settings()
        data = file.file.read()
        if not data:
            raise AppError("빈 파일입니다.", code="EMPTY_FILE")
        if len(data) > settings.max_upload_bytes:
            raise PayloadTooLargeError("파일 크기는 10MB를 넘을 수 없습니다.")
        content_type = file.content_type or ""
        ext = ALLOWED_CONTENT_TYPES.get(content_type)
        if ext is None:
            raise UnsupportedMediaError("지원하지 않는 이미지 형식입니다.")

        days = settings.default_retention_days if retention_days is None else retention_days
        if days < 1 or days > settings.max_retention_days:
            raise AppError(
                "보관 기간은 1일에서 365일 사이여야 합니다.",
                code="INVALID_RETENTION",
            )

        try:
            info = probe_image(data)
        except ProbeError as exc:
            raise UnsupportedMediaError("이미지를 읽을 수 없습니다.") from exc

        sha = hashlib.sha256(data).hexdigest()
        existing = self.repo.find_by_sha(client.id, sha)
        if existing is not None:
            return existing, True

        phash = compute_phash(data)
        now = utcnow()
        image_id = uuid4().hex
        object_key = f"{client.code}/{now:%Y}/{now:%m}/{image_id}{ext}"

        try:
            self.store.put_object(object_key, data, content_type)
        except ObjectStoreError as exc:
            raise UpstreamError("이미지 저장소에 저장하지 못했습니다.") from exc

        asset = ImageAsset(
            id=image_id,
            client_id=client.id,
            object_key=object_key,
            original_name=file.filename,
            label=label,
            content_type=content_type,
            size_bytes=len(data),
            width=info.width,
            height=info.height,
            sha256=sha,
            phash=phash,
            status="A",
            expires_at=now + timedelta(days=days),
            created_at=now,
        )
        self.repo.add(asset)
        self.db.commit()

        try:
            self.queue.enqueue("image.thumbnail", {"image_id": image_id})
        except redis.RedisError:
            logger.warning("thumbnail enqueue failed for %s", image_id, exc_info=True)

        return asset, False

    def list(
        self, client: ClientApp, status: str, limit: int, offset: int
    ) -> tuple[list[ImageAsset], int]:
        items = self.repo.list_for_client(client.id, status, limit, offset)
        total = self.repo.count_for_client(client.id, status)
        return items, total

    def get(self, client: ClientApp, image_id: str) -> tuple[ImageAsset, int]:
        asset = self.repo.get(image_id, client.id)
        if asset is None:
            raise NotFoundError("이미지를 찾을 수 없습니다.")
        count = int(
            self.db.execute(
                select(func.count())
                .select_from(AnalysisJob)
                .where(AnalysisJob.image_id == image_id)
            ).scalar_one()
        )
        return asset, count

    def download_link(
        self, client: ClientApp, image_id: str, variant: str, expires_in: int
    ) -> tuple[str, int]:
        asset = self.repo.get(image_id, client.id)
        if asset is None:
            raise NotFoundError("이미지를 찾을 수 없습니다.")
        if asset.expires_at <= utcnow():
            raise GoneError("보관 기간이 지난 이미지입니다.")
        if variant == "thumb":
            if asset.thumb_key is None:
                raise NotFoundError(
                    "썸네일이 아직 준비되지 않았습니다.", code="THUMB_NOT_READY"
                )
            key = asset.thumb_key
        else:
            key = asset.object_key
        url = self.store.presign_get(key, expires_in)
        return url, expires_in

    def delete(self, client: ClientApp, image_id: str) -> None:
        asset = self.repo.get(image_id, client.id)
        if asset is None:
            raise NotFoundError("이미지를 찾을 수 없습니다.")
        write_audit(client.code, "image.delete", "image_asset", asset.id)
        active = self.db.execute(
            select(AnalysisJob.id)
            .where(
                AnalysisJob.image_id == asset.id,
                AnalysisJob.status.in_(("Q", "R")),
            )
            .limit(1)
        ).first()
        if active is not None:
            raise ConflictError("분석이 진행 중인 이미지는 삭제할 수 없습니다.")
        self.repo.delete(asset)
        self.db.commit()

    def hard_delete(self, image: ImageAsset) -> None:
        BaseRepository.delete(self.repo, image)
        self.db.commit()
        self.store.delete_object(image.object_key)
        if image.thumb_key:
            self.store.delete_object(image.thumb_key)
