from datetime import timedelta
import hashlib
import hmac
import json

import httpx
from sqlalchemy.orm import Session

from lensdock.analyses.models import AnalysisJob
from lensdock.core.config import get_settings
from lensdock.core.db import utcnow
from lensdock.core.errors import NotFoundError
from lensdock.webhooks.models import WebhookDelivery, WebhookSubscription


def post_signed(
    target_url: str,
    secret: str | None,
    event: str,
    payload: dict,
    *,
    timeout: float | None = None,
    transport: httpx.BaseTransport | None = None,
) -> int:
    settings = get_settings()
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "X-LensDock-Event": event,
    }
    if secret:
        digest = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
        headers["X-LensDock-Signature"] = f"sha256={digest}"
    with httpx.Client(
        timeout=timeout or settings.webhook_timeout_seconds,
        transport=transport,
        follow_redirects=False,
    ) as client:
        resp = client.post(target_url, content=body, headers=headers)
    return resp.status_code


def deliver_delivery(db: Session, delivery_id: int) -> str:
    d = db.get(WebhookDelivery, delivery_id)
    if d is None:
        raise NotFoundError("전송 기록을 찾을 수 없습니다.")
    if d.status == "S":
        return "S"

    sub = db.get(WebhookSubscription, d.subscription_id)
    if sub is None or sub.status != "A":
        d.status = "D"
        d.last_error = "subscription inactive"
        db.commit()
        return "D"

    d.attempt += 1
    err: str | None = None
    try:
        code: int | None = post_signed(
            sub.target_url, sub.secret, d.event, json.loads(d.payload)
        )
    except httpx.HTTPError as exc:
        code = None
        err = str(exc)[:200]

    now = utcnow()
    job = db.get(AnalysisJob, d.job_id) if d.job_id is not None else None

    if code is not None and 200 <= code < 300:
        d.status = "S"
        d.response_code = code
        d.delivered_at = now
        d.last_error = None
        sub.fail_count = 0
        if job is not None:
            job.callback_state = "S"
    elif code == 410:
        d.status = "D"
        d.response_code = 410
        d.last_error = "HTTP 410"
        sub.status = "D"
        sub.fail_count += 1
        if job is not None:
            job.callback_state = "F"
    else:
        d.response_code = code
        d.last_error = err or f"HTTP {code}"
        if d.attempt >= get_settings().webhook_max_attempts:
            d.status = "D"
            sub.fail_count += 1
            if job is not None:
                job.callback_state = "F"
        else:
            d.status = "F"
            d.next_retry_at = now + timedelta(seconds=30 * (2 ** (d.attempt - 1)))

    db.commit()
    return d.status
