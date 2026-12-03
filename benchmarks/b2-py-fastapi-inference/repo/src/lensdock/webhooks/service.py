import secrets

import httpx
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.core.audit import write_audit
from lensdock.core.config import get_settings
from lensdock.core.db import utcnow
from lensdock.core.errors import AppError, ConflictError, NotFoundError
from lensdock.integrations.queue import JobQueue
from lensdock.webhooks import sender
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription
from lensdock.webhooks.repository import DeliveryRepository, SubscriptionRepository
from lensdock.webhooks.schemas import SubscriptionCreate, SubscriptionUpdate, TestResult

ALLOWED_EVENTS = ("analysis.completed", "analysis.failed")
MAX_SUBSCRIPTIONS = 5


class WebhookService:
    def __init__(self, db: Session, queue: JobQueue):
        self.db = db
        self.queue = queue
        self.subs = SubscriptionRepository(db)
        self.delivery_repo = DeliveryRepository(db)

    def _validate_url(self, target_url: str) -> None:
        settings = get_settings()
        if settings.app_env == "local":
            valid = target_url.startswith("http://") or target_url.startswith("https://")
        else:
            valid = target_url.startswith("https://")
        if not valid:
            raise AppError("웹훅 주소는 https여야 합니다.", code="INSECURE_URL")

    def _validate_events(self, events: list[str]) -> None:
        if not events:
            raise AppError("이벤트를 하나 이상 지정해야 합니다.", code="NO_EVENTS")
        for event in events:
            if event not in ALLOWED_EVENTS:
                raise AppError(
                    f"지원하지 않는 이벤트입니다: {event}", code="UNKNOWN_EVENT"
                )

    def create(self, client: ClientApp, body: SubscriptionCreate) -> WebhookSubscription:
        self._validate_url(body.target_url)
        self._validate_events(body.events)

        if self.subs.count_for_client(client.id) >= MAX_SUBSCRIPTIONS:
            raise ConflictError("웹훅은 고객당 5개까지 등록할 수 있습니다.")
        if self.subs.exists_target_url(client.id, body.target_url):
            raise ConflictError("이미 등록된 웹훅 주소입니다.")

        secret = body.secret or secrets.token_hex(16)
        sub = WebhookSubscription(
            client_id=client.id,
            target_url=body.target_url,
            secret=secret,
            events=",".join(body.events),
            status="A",
            fail_count=0,
            created_at=utcnow(),
        )
        self.subs.add(sub)
        self.db.commit()
        write_audit(client.code, "webhook.create", "webhook_subscription", str(sub.id))
        return sub

    def list(self, client: ClientApp) -> list[WebhookSubscription]:
        return self.subs.list_for_client(client.id)

    def update(
        self, client: ClientApp, sub_id: int, body: SubscriptionUpdate
    ) -> WebhookSubscription:
        sub = self.subs.get_for_client(sub_id, client.id)
        if sub is None:
            raise NotFoundError("웹훅을 찾을 수 없습니다.")
        if body.target_url is None and body.events is None and body.status is None:
            raise AppError("변경할 항목이 없습니다.", code="NOTHING_TO_UPDATE")
        if body.status is not None and body.status not in ("A", "P"):
            raise AppError("상태는 A 또는 P만 지정할 수 있습니다.", code="INVALID_STATUS")
        if body.target_url is not None:
            self._validate_url(body.target_url)
        if body.events is not None:
            self._validate_events(body.events)

        if body.target_url is not None:
            sub.target_url = body.target_url
        if body.events is not None:
            sub.events = ",".join(body.events)
        if body.status is not None:
            sub.status = body.status
            if body.status == "A":
                sub.fail_count = 0
        sub.updated_at = utcnow()
        self.db.commit()
        return sub

    def delete(self, client: ClientApp, sub_id: int) -> None:
        sub = self.subs.get_for_client(sub_id, client.id)
        if sub is None:
            raise NotFoundError("웹훅을 찾을 수 없습니다.")
        self.subs.delete(sub)
        self.db.commit()
        write_audit(client.code, "webhook.delete", "webhook_subscription", str(sub_id))

    def deliveries(
        self, client: ClientApp, sub_id: int, status: str | None, limit: int
    ) -> list[tuple[WebhookDelivery, str | None]]:
        sub = self.subs.get_for_client(sub_id, client.id)
        if sub is None:
            raise NotFoundError("웹훅을 찾을 수 없습니다.")
        return self.delivery_repo.list_for_subscription(sub.id, status, limit)

    def redeliver(
        self, client: ClientApp, delivery_id: int
    ) -> tuple[WebhookDelivery, str | None]:
        found = self.delivery_repo.get_for_client(delivery_id, client.id)
        if found is None:
            raise NotFoundError("전송 기록을 찾을 수 없습니다.")
        delivery, sub, job_no = found
        if delivery.status not in ("F", "D"):
            raise ConflictError("실패한 전송만 다시 보낼 수 있습니다.")
        if sub.status != "A":
            raise ConflictError("중지된 웹훅으로는 다시 보낼 수 없습니다.")
        delivery.status = "P"
        delivery.attempt = 0
        delivery.next_retry_at = None
        delivery.last_error = None
        self.db.commit()
        self.queue.enqueue("webhook.deliver", {"delivery_id": delivery.id})
        return delivery, job_no

    def send_test(self, client: ClientApp, sub_id: int) -> TestResult:
        sub = self.subs.get_for_client(sub_id, client.id)
        if sub is None:
            raise NotFoundError("웹훅을 찾을 수 없습니다.")
        payload = {
            "event": "ping",
            "subscription_id": sub.id,
            "sent_at": utcnow().isoformat(),
        }
        try:
            code = sender.post_signed(sub.target_url, sub.secret, "ping", payload)
        except httpx.HTTPError as exc:
            return TestResult(delivered=False, status_code=None, error=str(exc))
        return TestResult(delivered=200 <= code < 300, status_code=code, error=None)
