from sqlalchemy import func, select

from lensdock.core.base_repository import BaseRepository
from lensdock.core.db import utcnow
from lensdock.images.models import ImageAsset


class ImageRepository(BaseRepository[ImageAsset]):
    model = ImageAsset

    def get(self, image_id: str, client_id: int | None = None) -> ImageAsset | None:
        stmt = select(ImageAsset).where(
            ImageAsset.id == image_id,
            ImageAsset.status == "A",
        )
        if client_id is not None:
            stmt = stmt.where(ImageAsset.client_id == client_id)
        return self.db.execute(stmt).scalar_one_or_none()

    def delete(self, obj: ImageAsset) -> None:
        obj.status = "D"
        obj.deleted_at = utcnow()
        self.db.flush()

    def find_by_sha(self, client_id: int, sha256: str) -> ImageAsset | None:
        stmt = select(ImageAsset).where(
            ImageAsset.client_id == client_id,
            ImageAsset.sha256 == sha256,
            ImageAsset.status == "A",
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def list_for_client(
        self, client_id: int, status: str, limit: int, offset: int
    ) -> list[ImageAsset]:
        stmt = (
            select(ImageAsset)
            .where(ImageAsset.client_id == client_id, ImageAsset.status == status)
            .order_by(ImageAsset.created_at.desc(), ImageAsset.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(self.db.execute(stmt).scalars().all())

    def count_for_client(self, client_id: int, status: str) -> int:
        stmt = (
            select(func.count())
            .select_from(ImageAsset)
            .where(ImageAsset.client_id == client_id, ImageAsset.status == status)
        )
        return int(self.db.execute(stmt).scalar_one())
