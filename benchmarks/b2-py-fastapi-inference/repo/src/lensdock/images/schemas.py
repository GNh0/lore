from datetime import datetime

from pydantic import BaseModel

from lensdock.images.models import ImageAsset


class ImageOut(BaseModel):
    id: str
    original_name: str | None
    label: str | None
    content_type: str
    size_bytes: int
    width: int | None
    height: int | None
    sha256: str
    status: str
    has_thumbnail: bool
    expires_at: datetime
    created_at: datetime

    @classmethod
    def from_asset(cls, asset: ImageAsset) -> "ImageOut":
        return cls(
            id=asset.id,
            original_name=asset.original_name,
            label=asset.label,
            content_type=asset.content_type,
            size_bytes=asset.size_bytes,
            width=asset.width,
            height=asset.height,
            sha256=asset.sha256,
            status=asset.status,
            has_thumbnail=asset.thumb_key is not None,
            expires_at=asset.expires_at,
            created_at=asset.created_at,
        )


class ImageList(BaseModel):
    items: list[ImageOut]
    total: int


class DownloadOut(BaseModel):
    url: str
    expires_in: int
