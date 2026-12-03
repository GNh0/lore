from datetime import datetime

from pydantic import BaseModel, Field

from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription


class SubscriptionCreate(BaseModel):
    target_url: str = Field(..., max_length=500)
    events: list[str] = Field(default_factory=lambda: ["analysis.completed"])
    secret: str | None = Field(default=None, min_length=16, max_length=64)


class SubscriptionUpdate(BaseModel):
    target_url: str | None = Field(default=None, max_length=500)
    events: list[str] | None = None
    status: str | None = None


class SubscriptionOut(BaseModel):
    id: int
    target_url: str
    events: list[str]
    status: str
    fail_count: int
    created_at: datetime

    @classmethod
    def from_sub(cls, sub: WebhookSubscription) -> "SubscriptionOut":
        return cls(
            id=sub.id,
            target_url=sub.target_url,
            events=[e for e in sub.events.split(",") if e],
            status=sub.status,
            fail_count=sub.fail_count,
            created_at=sub.created_at,
        )


class DeliveryOut(BaseModel):
    id: int
    subscription_id: int
    job_no: str | None
    event: str
    status: str
    attempt: int
    response_code: int | None
    last_error: str | None
    next_retry_at: datetime | None
    created_at: datetime
    delivered_at: datetime | None

    @classmethod
    def from_delivery(
        cls, delivery: WebhookDelivery, job_no: str | None
    ) -> "DeliveryOut":
        return cls(
            id=delivery.id,
            subscription_id=delivery.subscription_id,
            job_no=job_no,
            event=delivery.event,
            status=delivery.status,
            attempt=delivery.attempt,
            response_code=delivery.response_code,
            last_error=delivery.last_error,
            next_retry_at=delivery.next_retry_at,
            created_at=delivery.created_at,
            delivered_at=delivery.delivered_at,
        )


class TestResult(BaseModel):
    delivered: bool
    status_code: int | None
    error: str | None
