from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.core.db import get_db
from lensdock.core.security import require_client
from lensdock.integrations.queue import JobQueue, get_queue
from lensdock.webhooks.schemas import (
    DeliveryOut,
    SubscriptionCreate,
    SubscriptionOut,
    SubscriptionUpdate,
    TestResult,
)
from lensdock.webhooks.service import WebhookService

router = APIRouter(prefix="/v1/webhooks", tags=["webhooks"])


def get_webhook_service(
    db: Session = Depends(get_db),
    queue: JobQueue = Depends(get_queue),
) -> WebhookService:
    return WebhookService(db, queue)


@router.post("", status_code=201)
def create_subscription(
    body: SubscriptionCreate,
    client: ClientApp = Depends(require_client),
    service: WebhookService = Depends(get_webhook_service),
) -> dict:
    sub = service.create(client, body)
    data = SubscriptionOut.from_sub(sub).model_dump(mode="json")
    data["secret"] = sub.secret
    return data


@router.get("", response_model=list[SubscriptionOut])
def list_subscriptions(
    client: ClientApp = Depends(require_client),
    service: WebhookService = Depends(get_webhook_service),
) -> list[SubscriptionOut]:
    subs = service.list(client)
    return [SubscriptionOut.from_sub(sub) for sub in subs]


@router.patch("/{sub_id}", response_model=SubscriptionOut)
def update_subscription(
    sub_id: int,
    body: SubscriptionUpdate,
    client: ClientApp = Depends(require_client),
    service: WebhookService = Depends(get_webhook_service),
) -> SubscriptionOut:
    sub = service.update(client, sub_id, body)
    return SubscriptionOut.from_sub(sub)


@router.delete("/{sub_id}", status_code=204)
def delete_subscription(
    sub_id: int,
    client: ClientApp = Depends(require_client),
    service: WebhookService = Depends(get_webhook_service),
) -> Response:
    service.delete(client, sub_id)
    return Response(status_code=204)


@router.get("/{sub_id}/deliveries", response_model=list[DeliveryOut])
def list_deliveries(
    sub_id: int,
    status: str | None = Query(default=None, pattern="^[PSFD]$"),
    limit: int = Query(default=50, ge=1, le=200),
    client: ClientApp = Depends(require_client),
    service: WebhookService = Depends(get_webhook_service),
) -> list[DeliveryOut]:
    rows = service.deliveries(client, sub_id, status, limit)
    return [DeliveryOut.from_delivery(d, job_no) for d, job_no in rows]


@router.post("/deliveries/{delivery_id}/redeliver", status_code=202, response_model=DeliveryOut)
def redeliver(
    delivery_id: int,
    client: ClientApp = Depends(require_client),
    service: WebhookService = Depends(get_webhook_service),
) -> DeliveryOut:
    delivery, job_no = service.redeliver(client, delivery_id)
    return DeliveryOut.from_delivery(delivery, job_no)


@router.post("/{sub_id}/test", response_model=TestResult)
def send_test_event(
    sub_id: int,
    client: ClientApp = Depends(require_client),
    service: WebhookService = Depends(get_webhook_service),
) -> TestResult:
    return service.send_test(client, sub_id)
