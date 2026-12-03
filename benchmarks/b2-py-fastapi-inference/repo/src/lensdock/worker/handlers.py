from sqlalchemy.orm import Session

from lensdock.analyses.runner import run_analysis
from lensdock.core.config import get_settings
from lensdock.images.models import ImageAsset
from lensdock.integrations.object_store import get_object_store
from lensdock.integrations.thumbnail_client import ThumbnailClient
from lensdock.webhooks.sender import deliver_delivery


def handle_analysis_job(db: Session, msg: dict) -> None:
    run_analysis(db, int(msg["job_id"]))


def handle_webhook_delivery(db: Session, msg: dict) -> None:
    deliver_delivery(db, int(msg["delivery_id"]))


def handle_thumbnail(db: Session, msg: dict) -> None:
    image = db.get(ImageAsset, msg["image_id"])
    if image is None or image.status != "A" or image.thumb_key is not None:
        return
    store = get_object_store()
    data = store.get_object(image.object_key)
    thumb = ThumbnailClient().render(
        data, image.content_type, get_settings().thumbnail_max_edge
    )
    thumb_key = f"thumbs/{image.id}.jpg"
    store.put_object(thumb_key, thumb, "image/jpeg")
    image.thumb_key = thumb_key
    db.commit()
