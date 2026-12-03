from sqlalchemy import func, select

from lensdock.analyses.models import AnalysisJob
from lensdock.core.base_repository import BaseRepository
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription


class SubscriptionRepository(BaseRepository[WebhookSubscription]):
    model = WebhookSubscription

    def get_for_client(
        self, sub_id: int, client_id: int
    ) -> WebhookSubscription | None:
        stmt = select(WebhookSubscription).where(
            WebhookSubscription.id == sub_id,
            WebhookSubscription.client_id == client_id,
        )
        return self.db.execute(stmt).scalar_one_or_none()

    def list_for_client(self, client_id: int) -> list[WebhookSubscription]:
        stmt = (
            select(WebhookSubscription)
            .where(WebhookSubscription.client_id == client_id)
            .order_by(WebhookSubscription.id)
        )
        return list(self.db.execute(stmt).scalars().all())

    def count_for_client(self, client_id: int) -> int:
        stmt = (
            select(func.count())
            .select_from(WebhookSubscription)
            .where(WebhookSubscription.client_id == client_id)
        )
        return int(self.db.execute(stmt).scalar_one())

    def exists_target_url(self, client_id: int, target_url: str) -> bool:
        stmt = (
            select(WebhookSubscription.id)
            .where(
                WebhookSubscription.client_id == client_id,
                WebhookSubscription.target_url == target_url,
            )
            .limit(1)
        )
        return self.db.execute(stmt).first() is not None


class DeliveryRepository(BaseRepository[WebhookDelivery]):
    model = WebhookDelivery

    def list_for_subscription(
        self, sub_id: int, status: str | None, limit: int
    ) -> list[tuple[WebhookDelivery, str | None]]:
        stmt = (
            select(WebhookDelivery, AnalysisJob.job_no)
            .outerjoin(AnalysisJob, WebhookDelivery.job_id == AnalysisJob.id)
            .where(WebhookDelivery.subscription_id == sub_id)
        )
        if status is not None:
            stmt = stmt.where(WebhookDelivery.status == status)
        stmt = stmt.order_by(
            WebhookDelivery.created_at.desc(), WebhookDelivery.id.desc()
        ).limit(limit)
        return [(row[0], row[1]) for row in self.db.execute(stmt).all()]

    def get_for_client(
        self, delivery_id: int, client_id: int
    ) -> tuple[WebhookDelivery, WebhookSubscription, str | None] | None:
        stmt = (
            select(WebhookDelivery, WebhookSubscription, AnalysisJob.job_no)
            .join(
                WebhookSubscription,
                WebhookDelivery.subscription_id == WebhookSubscription.id,
            )
            .outerjoin(AnalysisJob, WebhookDelivery.job_id == AnalysisJob.id)
            .where(
                WebhookDelivery.id == delivery_id,
                WebhookSubscription.client_id == client_id,
            )
        )
        row = self.db.execute(stmt).first()
        if row is None:
            return None
        return row[0], row[1], row[2]
